"""Merge the pinned symphonies and chamber additions without changing the original recordings."""
import json
from pathlib import Path
import sys
from urllib.request import urlopen
from check_japan import inventory, verified, load

root = Path(__file__).resolve().parents[1]
rows = [r for f in ['symphonies.json', 'chamber.json'] for r in json.loads((root/'tools'/f).read_text())]
target = root/'site/catalog-library.js'
raw = target.read_text()
cat = json.loads(raw[raw.index('{'):raw.rindex('}')+1])
ids = {r['id'] for r in rows}
assert len(ids) == len(rows)
saved = {e['id']: e for e in cat['excerpts']}
cat['excerpts'] = [e for e in cat['excerpts'] if not e.get('alternate')]
cat['works'] = [w for w in cat['works'] if w['id'] not in ids]
cat['excerpts'] = [e for e in cat['excerpts'] if e['workId'] not in ids]
for r in rows:
    ensemble = r.get('ensemble', 'orchestral')
    cid, wid, tid = r['composer'], r['id'], r['appleId']
    if not any(c['id'] == cid for c in cat['composers']):
        cat['composers'].append(dict(id=cid, name=r.get('name', r['fullName'].split()[-1]), fullName=r['fullName']))
    work = {k:r[k] for k in ['id','title','catalogue','year','story','chapter','source']}
    if r.get('retired'):
        work['retired'] = True  # Resolve older links, but exclude from new draws.
    if ensemble == 'orchestral':
        work['genre'] = 'symphony'
    cat['works'].append(dict(**work, composerId=cid, ensemble=ensemble))
    old = saved.get(wid+'-a', {})
    # A recording may be swapped in place (same work and year) only when declared with 'replaces'.
    if old and old.get('appleId') not in (tid, r.get('replaces')):
        raise ValueError('Version the new recording before changing '+wid)
    url = old.get('audioPath') if old.get('appleId') == tid else None
    link = 'https://music.apple.com/us/song/'+str(tid)
    cat['excerpts'].append(dict(id=wid+'-a', workId=wid, version=1, family=ensemble,
        subtitle=r.get('subtitle', 'Symphony'), performer=r['performer'], provider='apple', appleId=tid,
        trackViewUrl=link, audioPath=url, audioSource=url, sourcePage=link,
        license='Preview courtesy of iTunes', licenseUrl=link, clipLicense='Apple Music preview',
        modifications='First 25 seconds of the streamed preview.', excerptStart=0, excerptDuration=25))
tracks = {}
if '--refresh' in sys.argv and not verified(inventory(cat)):
    track_ids = ','.join(str(r['appleId']) for r in rows)
    for country in ['US', 'JP']:
        try:
            with urlopen(f'https://itunes.apple.com/lookup?country={country}&id={track_ids}', timeout=12) as response:
                available = {t['trackId']:t for t in json.load(response)['results'] if t.get('previewUrl')}
            print(country, 'missing', [r['id'] for r in rows if r['appleId'] not in available])
            for tid, t in available.items():
                tracks.setdefault(tid, t)
        except (OSError, ValueError) as err:
            print('Keeping runtime lookup for', country, err)
    for e in cat['excerpts']:
        if e['workId'] in ids and e['appleId'] in tracks:
            e['audioPath'] = e['audioSource'] = tracks[e['appleId']]['previewUrl']
# With Clara Schumann in the library, name Robert in full.
if any(c['id'] == 'clara-schumann' for c in cat['composers']):
    next(c for c in cat['composers'] if c['id'] == 'schumann')['name'] = 'Robert Schumann'


def open_clip(recording, wid, clip_id, subtitle):
    for key in ('audioPath', 'performer', 'sourcePage', 'license', 'licenseUrl'):
        if not recording.get(key):
            raise ValueError(f'{clip_id} missing {key}')
    return dict(recording, id=clip_id, version=1, workId=wid, subtitle=subtitle,
                family='orchestral', audioSource=recording['audioPath'],
                clipLicense=recording['license'], excerptStart=0, excerptDuration=25,
                modifications='First 25 seconds of the linked recording.')


# A story without a recording is editorial material only. Do not offer
# silent cards or introduce empty composers into the player-facing catalog.
repertoire = json.loads((root/'tools/repertoire.json').read_text())
new_ids = {w['id'] for w in repertoire}
if len(new_ids) != len(repertoire) or new_ids & ids:
    raise ValueError('Duplicate repertoire IDs')
cat['works'] = [w for w in cat['works'] if not w.get('openRecording')]
cat['excerpts'] = [e for e in cat['excerpts'] if not e.get('openRecording')]
for row in repertoire:
    if 'recording' not in row:
        continue
    wid, cid = row['id'], row['composer']
    if any(w['id'] == wid for w in cat['works']):
        raise ValueError('Work already exists: '+wid)
    if not any(c['id'] == cid for c in cat['composers']):
        cat['composers'].append(dict(id=cid, name=row['name'], fullName=row['fullName']))
    work = {k: row[k] for k in ['id','title','catalogue','year','story','chapter','source']}
    cat['works'].append(dict(**work, composerId=cid, genre='symphony', ensemble='orchestral', openRecording=True))
    clip = open_clip(row['recording'], wid, wid+'-a', 'Symphony')
    cat['excerpts'].append(dict(clip, openRecording=True))


# Keep the original recording IDs and start times stable across rebuilds.
daily = load(root/'site/catalog.js')
sources = {e['id']: e for e in daily['excerpts']}
histories = {w['id']: w for w in daily['works']}
works = {w['id']: w for w in cat['works']}
for variant in json.loads((root/'tools/movements.json').read_text()):
    wid = variant['workId']
    work = works[wid]
    if work.get('genre') != 'symphony':
        raise ValueError('Not a symphony: '+wid)
    primary = next(e for e in cat['excerpts'] if e['workId'] == wid)
    primary.setdefault('catalogue', work['catalogue'])
    work['catalogue'] = work['catalogue'].split(' · ')[0]
    if 'dailyId' in variant:
        source = sources[variant['dailyId']]
        if source['workId'] != wid:
            raise ValueError('Movement does not match '+wid)
        clip = dict(source, id=wid+'-daily', dailyId=source['id'], subtitle=variant['subtitle'])
    else:
        clip = open_clip(variant['recording'], wid, variant['id'], variant['subtitle'])
    clip['alternate'] = True
    clip['catalogue'] = work['catalogue']+' · '+variant['movement']
    history = {**histories.get(wid, {}), **variant}
    clip['history'] = {k: history[k] for k in ('chapter','story','source')}
    cat['excerpts'].append(clip)
if len({e['id'] for e in cat['excerpts']}) != len(cat['excerpts']):
    raise ValueError('Duplicate library excerpt IDs')
current = {e['id']: e for e in cat['excerpts']}
for key, old in saved.items():
    if old.get('alternate') or old.get('openRecording'):
        new = current.get(key)
        if not new or any(new[field] != old[field] for field in ('version', 'workId', 'audioPath', 'excerptStart')):
            raise ValueError('Preserve shared excerpts, including '+key)
target.write_text('window.CATALOG_LIB='+json.dumps(cat,ensure_ascii=False,separators=(',',':'))+';\n')
