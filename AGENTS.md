# Musical Flashbacks: brief for coding agents

Read this before changing anything. It records decisions the owner has already made, so please don't re-open them without being asked.

## What this is

A free, friendly web game: listen to short anonymous excerpts of classical music and put them in the order they were composed. Live at https://musical-flashbacks.netlify.app. There are no accounts and no server; progress is saved in the browser.

**Who it's for:** friends and family, not students. The most important player is an older classical-music lover who plays on an **iPad**, often from **Japan**, and has plenty of time but limited energy. Design for him first:

- Warm, calm and simple. It's a pastime, not a course or a test.
- The default path (open the link, then play) must stay obvious. New options go behind "Advanced options", not in front of the player.
- Big touch targets, readable text, and no reliance on hover.
- Being sent a set by a friend should feel like a gift, not a challenge.

## Decisions already made

- **Apple Music previews are fine for this project.** The owner has considered Apple's terms and accepts them for a small, free game. Keep the attribution after the reveal: performer, album and "Listen on Apple Music" links on each card, plus the "courtesy of iTunes" line under the list. The owner chose not to label cards during play. Stream previews from Apple; never download or rehost audio. Don't add gating, "educational editions" or warnings about this.
- **Language:** the interface is in English. Historical moments from Japan also show their Japanese title and one-line summary.
- **No accounts, logins, leaderboards or tracking** for now.

## Hard rules

1. **Every Apple recording must play in the Japan store.** `tools/check_japan.py` enforces this, when active recordings change, and a failure stops the Netlify deploy. When choosing recordings, search the JP store first; the tools already do (`tools/find_apple.py`).
2. **No two cards in a set share a year.** Different works from the same year can both be in the library.
3. **Never break links people have already sent.** Share links encode the catalog version and excerpt ids (`id@version`).
   - Don't rename or remove work or excerpt ids. Retire a work with `retired: true` instead of deleting it.
   - To swap a recording of the same work in place, add `"replaces": <old appleId>` to its row. The build refuses undeclared swaps.
4. **Stories** appear after the reveal. Each has a short headline (`chapter`) and two or three sentences (`story`) of history or anecdote about the work: why it was written, who for, or something surprising. Keep them accurate, with a `source` link.
   - Don't write listening-class tips like "compare this with…" or "notice how…".
   - Don't refer to other works that may not be in the same set.
5. Japanese and European **historical moments** are high-profile events only, with a one-line "what happened".

## Where things live

- `site/`: the whole website (static files, no framework).
  - `app.js` holds the interface, `logic.js` the rules, scoring and share links, and `index.html` and `styles.css` the page.
  - `catalog.js` (repertoire-1) and `catalog-orchestral.js` (orchestral-1) are the original catalogs; don't change their recordings.
  - `catalog-library.js` (library-1) is the set-builder library. It is **generated, so don't edit it by hand**.
- `tools/library_spec.py` defines the core library works and historical moments. `tools/build_library.py` regenerates the library from it, using Apple lookups and `tools/apple_overrides.json`.
- `tools/symphonies.json` and `tools/chamber.json` hold later additions. `tools/add_symphonies.py` merges them into the library on every build.
- `netlify.toml` holds the build command (refresh, then checks), the `/build` address for the set builder, and the publish folder.
- `ROADMAP.md` lists ideas and `WORKLIST.md` the agreed repertoire.

## Checks (run before saying something is done)

```bash
python3 tools/add_symphonies.py --refresh   # merge additions, refresh only for changed recordings
node tools/check-symphonies.cjs             # catalog, builder, share links, saved games
python3 tools/check_japan.py --record       # verify changed recordings and save the verified list
```

UI, scoring, styling, story and history edits require no Apple requests. Both lookup steps compare active Apple recording assignments with `tools/japan_verified.json`. For new repertoire, swaps, retirements or reactivations, run the commands in order and commit the generated list with the catalog after verification. Never edit the list by hand. If Apple cannot be reached, retry before claiming verification.

Netlify runs the same commands without `--record`. An unverified recording change triggers the full check. A separate monthly Codex task on the owner’s device checks the live catalog with `python3 tools/check_japan.py --force`, without a deployment.

To try the site locally, run `python3 -m http.server 8765 --directory site` and open http://localhost:8765. Use `/?mode=build` locally, because `/build` needs Netlify's rewrite.

## Workflow and Netlify credits

- **`main` is the live site.** Every merge or push to `main` is a production deploy that costs the owner 15 Netlify credits from a limited monthly allowance.
- **Never push or merge to `main` without the owner's explicit go-ahead.** Batch changes into one release.
- Previews are free:
  - The `preview` branch is always at https://preview--musical-flashbacks.netlify.app.
  - Any pull request aimed at `main` gets `https://deploy-preview-<number>--musical-flashbacks.netlify.app`.
- Work on a branch, run the checks, share the preview link, and wait for the owner to try it (often on an iPad) before going live.
- Don't change Netlify settings, and don't use `netlify.toml` deploy contexts to make previews behave differently from production.
- Share links made on a preview site point at the preview address; send friends links from the live site.
