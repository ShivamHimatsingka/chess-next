# CHESS NEXT

A chess site that runs in your browser: play people or the computer, learn with interactive lessons, solve puzzles, study openings, and review every game with Stockfish. Plain ES modules, no build step, no npm packages.

**Live site:** https://shivamhimatsingka.github.io/chess-next/ (guest mode works immediately; Google sign-in and online play need the one-time Firebase setup below)

## Two ways to run it

### A. Static site (GitHub Pages) — Google sign-in + online play via Firebase
The repo deploys itself to GitHub Pages on every push to `main` (`.github/workflows/pages.yml`: tests first, then deploy).
To switch on **Google sign-in, cloud-synced progress and online games**, follow [FIREBASE_SETUP.md](FIREBASE_SETUP.md) (about 10 minutes, free plan). Until then the site runs in guest mode.

### B. Locally with the bundled Node server
Requires Node.js 18+. Gives username/password accounts and online play with no cloud services:

```sh
node serve.mjs
```

Open <http://127.0.0.1:4173>. `HOST=0.0.0.0 node serve.mjs` lets other devices on your network join; `PORT` and `DATA_DIR` (accounts file, default `./data`) are configurable. Put it behind HTTPS before exposing it to the internet.

The app picks its backend automatically: Firebase if `js/firebase-config.js` is filled in, else the Node server if present, else guest-only.

## Features
See [FEATURES.md](FEATURES.md) for an honest comparison with large commercial chess sites (what is built, partial, or not possible here).

- **Play:** online matchmaking, friend links, custom time controls, premoves, rematch, chat, draw/resign/abort/takeback requests; **daily (correspondence) games**; 12 computer opponents; pass-and-play
- **Social (Firebase):** friends, requests, direct messages, invites, clubs with chat, spectate live games
- **Learn:** 32 interactive lessons in 5 courses, each position checked against Stockfish (`node scripts/verify-lessons.mjs`)
- **Openings Academy:** 18 openings + 101 gambits with plans, annotated lines, variations, traps, drills and quizzes, all engine-verified (`node scripts/verify-academy.mjs`)
- **Improve:** game review (Brilliant…Blunder, accuracy per phase, eval graph, retry your mistakes), analysis board with **move variations**, analysis board with live engine lines, **master-games opening explorer and endgame tablebase** (live from Lichess), puzzles (daily / practice by theme / Rush), opening trainer, vision trainer
- **Make it yours:** 9 original SVG piece sets, 6 board themes, light/dark, sounds
- **Track:** ratings per category, game history with import/export, badges, leaderboard, local tournament manager
- **Mobile and offline:** responsive layout with bottom navigation, touch drag-and-drop, installable to the home screen, works offline via a service worker

## Layout

| Path | Purpose |
|---|---|
| `index.html`, `styles.css`, `js/` | The app (static files) |
| `js/backend.js`, `js/backends/` | Backend selection; Firebase (Google, Firestore) and Node implementations; pure game helpers |
| `js/pages/*.js` | One module per page |
| `js/board.js`, `js/pieces.js`, `js/game.js`, `js/engine.js`, … | Board, SVG piece sets, game logic, Stockfish client |
| `firestore.rules`, `FIREBASE_SETUP.md` | Firebase security rules and setup guide |
| `serve.mjs`, `server/` | Optional Node server (accounts, online play) for local use |
| `scripts/` | Lesson verifier and tests (including online play against a fake Firestore) |
| `vendor/` | `chess.js` (BSD-2) and Stockfish 19 lite WASM (GPL-3), see `vendor/NOTICE.md` |

## Tests
```sh
node scripts/verify-lessons.mjs          # lesson positions and answers vs Stockfish
node scripts/test-firebase-game.mjs      # clocks, results, Elo helpers
node scripts/test-firebase-online.mjs    # matchmaking, moves, takebacks, ratings, flags… on a fake Firestore
node scripts/test-firebase-social.mjs    # friends, messages, invites, daily games, spectating
node scripts/test-firebase-clubs.mjs     # clubs and club chat
node scripts/verify-academy.mjs          # Openings Academy lines and traps
node scripts/test-movetree.mjs           # analysis variation tree
node scripts/test-sw.mjs                 # service worker caching logic
```

## Honest limits
- Inspired by popular chess sites; not a copy, and uses none of their names, art or data.
- On free static hosting there is no server referee: online ratings and rules are enforced by clients plus Firestore rules, so they are friendly rather than cheat-proof (details in FIREBASE_SETUP.md).
- Firestore security rules could not be run against a live project during development; the client logic is tested against an in-memory fake.
- Licensing: the repo bundles Stockfish (GPL-3.0) and chess.js (BSD-2-Clause). Their licenses are in `vendor/`. The app's own code has no license file yet, so by default all rights are reserved; add one if you want others to reuse it.
- `legacy/` (ignored by git) holds the first version of the app and can be deleted.
