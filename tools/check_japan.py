"""Check changed Apple recording lists, or audit all active tracks with --force."""
import argparse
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


VERIFIED = ROOT / 'tools/japan_verified.json'


def inventory(library=None, paths=None):
    """Only active Apple assignments matter. Story edits and URL refreshes do not."""
    result = {}
    for name in paths or DEFAULT:
        cat = library if library is not None and name == 'site/catalog-library.js' else load(ROOT / name if not paths else name)
        retired = {w['id'] for w in cat['works'] if w.get('retired')}
        for e in cat['excerpts']:
            if e.get('provider') == 'apple' and e['workId'] not in retired:
                result[f"{name}/{e['workId']}/{e['id']}"] = int(e['appleId'])
    return result


def verified(current):
    return VERIFIED.exists() and json.loads(VERIFIED.read_text()) == current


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
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--force', action='store_true', help='audit even if unchanged')
    parser.add_argument('--record', action='store_true', help='save the verified list after a successful check')
    parser.add_argument('paths', nargs='*')
    args = parser.parse_args()
    if args.record and args.paths:
        parser.error('Only the full project catalog can be recorded.')
    current = inventory(paths=args.paths)
    if not args.paths and not args.force and verified(current):
        print('Japan lookup skipped: active recordings unchanged.')
        return 0
    excerpts = {}
    for label, tid in current.items():
        excerpts.setdefault(tid, []).append(label)
    try:
        ok = playable_in('JP', excerpts)
    except (OSError, ValueError) as err:
        print(f'Could not verify Japan availability ({err}). Retry when Apple is reachable.')
        return 1
    missing = {tid: labels for tid, labels in excerpts.items() if tid not in ok}
    if missing:
        print(f'FAIL: {len(missing)} of {len(excerpts)} Apple recordings have no preview in the Japan store:')
        for tid, labels in sorted(missing.items()):
            print(f'  {tid}: {", ".join(labels)}')
        print('Swap in a recording that plays in Japan (see AGENTS.md) before deploying.')
        return 1
    if args.record:
        VERIFIED.write_text(json.dumps(current, indent=2, sort_keys=True) + '\n')
    print(f'Japan check passed: all {len(excerpts)} active Apple recordings play in the Japan store.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
