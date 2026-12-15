"""Merge the pinned symphonies and chamber additions without changing the original recordings."""
import json
from pathlib import Path
import sys
from urllib.request import urlopen
from check_japan import inventory, verified

root = Path(__file__).resolve().parents[1]
rows = [r for f in ['symphonies.json', 'chamber.json'] for r in json.loads((root/'tools'/f).read_text())]
target = root/'site/catalog-library.js'
raw = target.read_text()
cat = json.loads(raw[raw.index('{'):raw.rindex('}')+1])
ids = {r['id'] for r in rows}
assert len(ids) == len(rows)
saved = {e['workId']: e for e in cat['excerpts']}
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
    old = saved.get(wid, {})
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
target.write_text('window.CATALOG_LIB='+json.dumps(cat,ensure_ascii=False,separators=(',',':'))+';\n')
