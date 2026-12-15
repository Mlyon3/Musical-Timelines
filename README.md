# Musical Flashbacks

> Coding agents: read [AGENTS.md](AGENTS.md) first. It has the project brief, hard rules and workflow.

Listen to anonymous excerpts and arrange them by composition date. Practice includes a six-work Symphonies shortcut. The [set builder](https://musical-flashbacks.netlify.app/build) offers six or ten works and optional historical moments.

- **Live:** https://musical-flashbacks.netlify.app
- **Set builder:** https://musical-flashbacks.netlify.app/build
- **Orchestral mode:** https://musical-flashbacks.netlify.app/?mode=orchestral
- **Preview (try changes before they go live):** https://preview--musical-flashbacks.netlify.app

## Project layout

- `site/` — the whole website (static files with preview URL refresh on Netlify)
  - `index.html`, `styles.css`, `app.js` — page and game interface
  - `logic.js` — puzzle rules, scoring, share-link encoding
  - `catalog.js` — Beethoven & Brahms repertoire (Wikimedia Commons and Apple Music)
  - `catalog-orchestral.js` — orchestral works (Apple Music previews)
  - `catalog-library.js` — 165 active works including 47 symphonies and 26 historical moments for custom sets
- `tools/library_spec.py` defines works and genres. Run `python3 tools/build_library.py` with network access to refresh the catalog from Apple picks and overrides. Review recording changes before publishing.
- `netlify.toml` — tells Netlify to publish the `site/` folder
- `ROADMAP.md` — ideas and plans

## Running locally

```bash
python3 -m http.server 8765 --directory site
```

Then open http://localhost:8765

The basic Python server serves the root page. Use /?mode=build locally for initial navigation. Test direct /build loads and refreshes with the Netlify rewrites enabled.

## Symphony expansion

The builder draws works with distinct years before picking any movements. For 11 symphonies it chooses the least recently drawn movement on this device, breaking ties randomly. Sharing, retrying and reloading use the saved excerpt IDs. A new draw of the same works can sound different.

- `tools/movements.json` supplies alternate movements, either from the original Daily catalog or separately credited open recordings.
- `tools/repertoire.json` holds 16 new work profiles. Only the two with a recording enter the builder. See [the recording shortlist](RECORDINGS.md) for the rest.
- Rebuild with `python3 tools/add_symphonies.py`. Keep every published excerpt ID, version, source and start time intact.


`tools/symphonies.json` and `tools/chamber.json` have pinned Apple track IDs and separate historical sources. Run `python3 tools/add_symphonies.py --refresh` to look up preview links when active recordings change, or omit the flag for an offline catalog merge. Preview audio streams directly from Apple. The first 25 seconds of Apple's chosen preview play in each round. No preview audio is stored in the repo. After changing recordings, run `python3 tools/check_japan.py --record` and commit the verified list with the catalog. Netlify skips Apple requests when the active Apple track assignments match that list. Story and interface changes stay offline.

A separate Codex task on the owner’s device checks the live catalog on the first of each month. Run `python3 tools/check_japan.py --force` for an immediate audit without changing files.

The old Beethoven Ninth Adagio has been replaced by the same work's scherzo in Daily and Practice, including earlier links. The work year, ID, and order stay the same. Composer guesses are optional, local to each attempt and independent of the shared pair score.

Run `node tools/check-symphonies.cjs` from the repo root to test the catalog, builder, saved guesses and share links.

## Replay and custom challenges

Use Build a set → Advanced options → Pick six works for a fixed selection with six distinct years. Send this set to a friend preserves the starting order. No notes, composer guesses or teaching preferences go in the link. Retired works such as Dvořák 6 remain resolvable by ID for old links only.

Hear them again compares a reversed pair, prioritizing small year gaps, or the closest musical pair when all excerpts were in order. Historical moments never enter the comparison. Teaching mode in How to play adds a discussion question locally.

The builder opens in automatic mode even after a manual challenge. Any period is the initial default. A 10, 15 or 30 year limit applies to all cards including historical moments. Eligible works are the union of feasible draws. The reveal shows the actual date range of the round.

## Workflow: preview first, then go live

| Branch    | Who sees it | Address |
|-----------|-------------|---------|
| `preview` | just us, for testing | https://preview--musical-flashbacks.netlify.app |
| `main`    | everyone (the live site) | https://musical-flashbacks.netlify.app |

1. Make changes on the `preview` branch and test them locally.
2. Push `preview`. Netlify builds the preview address within about a minute. Try it on the iPad.
3. Repeat until happy. Batch several fixes together.
4. Go live by merging into `main` (one production deploy, 15 Netlify credits):

```bash
git switch main && git merge --ff-only preview && git push && git switch preview
```

Share links made on the preview site point at the preview address, so send friends links from the live site.

Pull requests aimed at `main` also get a free preview link (`deploy-preview-N--musical-flashbacks.netlify.app`).
