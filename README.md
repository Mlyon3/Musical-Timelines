# Musical Flashbacks

Listen to anonymous excerpts and arrange them by composition date. Practice includes a six-work Symphonies shortcut. The [set builder](https://musical-flashbacks.netlify.app/build) offers six or ten works and optional historical moments.

- **Live:** https://musical-flashbacks.netlify.app
- **Orchestral mode:** https://musical-flashbacks.netlify.app/?mode=orchestral

## Project layout

- `site/` — the whole website (static files, no build step)
  - `index.html`, `styles.css`, `app.js` — page and game interface
  - `logic.js` — puzzle rules, scoring, share-link encoding
  - `catalog.js` — Beethoven & Brahms repertoire (Wikimedia Commons recordings)
  - `catalog-orchestral.js` — orchestral works (Apple Music previews)
  - `catalog-library.js` — 132 works and 26 historical moments for custom sets
- `tools/library_spec.py` defines works and genres. Run `python3 tools/build_library.py` with network access to refresh the catalog from Apple picks and overrides. Review recording changes before publishing.
- `netlify.toml` — tells Netlify to publish the `site/` folder
- `ROADMAP.md` — ideas and plans

## Running locally

```bash
python3 -m http.server 8765 --directory site
```

Then open http://localhost:8765

The basic Python server serves the root page. Use /?mode=build locally for initial navigation. Test direct /build loads and refreshes with the Netlify rewrites enabled.
