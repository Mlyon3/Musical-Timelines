"""Fail if any Apple Music excerpt in the game can't play in the Japan store.

Run from the repo root:  python3 tools/check_japan.py
Netlify runs it on every build, so a recording that isn't playable in Japan
stops the deploy (the live site stays as it was; failed deploys cost no credits).

Retired works are skipped: they only resolve old links and never appear in new rounds.
If Apple's lookup service can't be reached, the check warns and passes, so an
Apple outage doesn't block unrelated changes. Pass catalog paths to check other files.
"""
import json
import sys
import time
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
DEFAULT = ['site/catalog.js', 'site/catalog-orchestral.js', 'site/catalog-library.js']


def load(path):
    raw = Path(path).read_text()
    return json.loads(raw[raw.index('{'):raw.rindex('}') + 1])


def apple_excerpts(paths):
    """{appleId: [label, ...]} for every active Apple excerpt."""
    found = {}
    for path in paths:
        cat = load(path)
        works = {w['id']: w for w in cat['works']}
        for e in cat['excerpts']:
            w = works.get(e['workId'], {})
            if e.get('provider') != 'apple' or w.get('retired'):
                continue
            found.setdefault(int(e['appleId']), []).append(f"{e['workId']} ({Path(path).name})")
    return found


def playable_in(country, ids):
    ok = set()
    ids = sorted(ids)
    for i in range(0, len(ids), 50):
        url = f'https://itunes.apple.com/lookup?country={country}&id=' + ','.join(map(str, ids[i:i + 50]))
        for attempt in range(3):
            try:
                with urlopen(Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=20) as r:
                    data = json.load(r)
                break
            except (OSError, ValueError):
                if attempt == 2:
                    raise
                time.sleep(3 * (attempt + 1))
        ok |= {t['trackId'] for t in data['results'] if t.get('previewUrl')}
    return ok


def main():
    paths = sys.argv[1:] or [ROOT / p for p in DEFAULT]
    excerpts = apple_excerpts(paths)
    try:
        ok = playable_in('JP', excerpts)
    except (OSError, ValueError) as err:
        print(f'WARNING: could not reach Apple to check Japan availability ({err}); skipping.')
        return 0
    missing = {tid: labels for tid, labels in excerpts.items() if tid not in ok}
    if missing:
        print(f'FAIL: {len(missing)} of {len(excerpts)} Apple recordings have no preview in the Japan store:')
        for tid, labels in sorted(missing.items()):
            print(f'  {tid}: {", ".join(labels)}')
        print('Swap in a recording that plays in Japan (see AGENTS.md) before deploying.')
        return 1
    print(f'Japan check passed: all {len(excerpts)} active Apple recordings play in the Japan store.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
