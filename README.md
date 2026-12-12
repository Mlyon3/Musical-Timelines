# Musical Flashbacks

Listen to anonymous excerpts and arrange them by composition date. Practice includes a six-work Symphonies shortcut. The [set builder](https://musical-flashbacks.netlify.app/build) offers six or ten works and optional historical moments.

- **Live:** https://musical-flashbacks.netlify.app
- **Orchestral mode:** https://musical-flashbacks.netlify.app/?mode=orchestral

## Project layout

- `site/` — the whole website (static files with preview URL refresh on Netlify)
  - `index.html`, `styles.css`, `app.js` — page and game interface
  - `logic.js` — puzzle rules, scoring, share-link encoding
  - `catalog.js` — Beethoven & Brahms repertoire (Wikimedia Commons and Apple Music)
  - `catalog-orchestral.js` — orchestral works (Apple Music previews)
  - `catalog-library.js` — 150 works including 44 symphonies and 26 historical moments for custom sets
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

The 18 additions in `tools/symphonies.json` have pinned Apple track IDs and separate historical sources. Run `python3 tools/add_symphonies.py --refresh` for US and Japanese lookup, or omit the flag for an offline catalog merge. Preview audio streams directly from Apple. The first 25 seconds of Apple's chosen preview play in each round. No preview audio is stored in the repo. Review [Apple's promotional use terms](https://performance-partners.apple.com/search-api) before publishing.

The old Beethoven Ninth Adagio has been replaced by the same work's scherzo in Daily and Practice, including earlier links. The work year, ID, and order stay the same. Composer guesses are optional, local to each attempt and independent of the shared pair score.

Run `node tools/check-symphonies.cjs` from the repo root to test the catalog, builder, saved guesses and share links.
