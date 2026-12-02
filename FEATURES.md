# Feature comparison with big commercial chess sites

You asked for every feature of chess.com. That is not achievable by one developer in one project (it is a company of hundreds with a large content library, native apps, moderation, anti-cheat and millions of players), and some parts can't legally or technically be copied. This page says exactly where things stand so nothing is hidden.

✅ built · 🟡 partial · ❌ not built (reason given)

## Playing
| Feature | Status | Notes |
|---|---|---|
| Live online games (bullet / blitz / rapid) | ✅ | Needs the Firebase setup (or the Node server locally) |
| Custom time controls | ✅ | Any 1–180 min + 0–60 s increment |
| Rated games, ratings per category, leaderboard | 🟡 | Real for signed-in players, but not cheat-proof (no server referee on free hosting) |
| Play a friend by link / code | ✅ | |
| Rematch, draw offers, resign, abort, chat | ✅ | |
| Premoves | ✅ | Click a piece on the opponent's turn |
| Play computer bots | ✅ | 23 named personalities, 250–2800, each with a blurb; up to 3 hints per game (a hinted game is unrated) |
| Takebacks | ✅ | Instant vs bots; online by request the opponent accepts or declines |
| Insights (stats from your games) | ✅ | Profile → Insights: form, results by colour and mode, how you win and lose, your openings |
| Written commentary in Game Review | ✅ | Plain-language sentence per move (mate allowed, missed captures, brilliant/great moves) — template-based, not an AI coach |
| Pass-and-play | ✅ | |
| Daily / correspondence chess | ✅ | 1–14 days per move, vs friends (Firebase); you see "Your move" and time left under Friends. No push/email notifications (a static site can't send them) |
| Variants | 🟡 | King of the Hill, Three-check and Chess960 (castling disabled — the rules library cannot castle from those positions) vs bots or pass-and-play, unrated. Bots are standard engines with a one-move variant safety net. Crazyhouse, Atomic, Horde etc. ❌ |
| Online tournaments (arena / Swiss), team matches | ❌ | Needs a server referee; a local tournament manager ✅ is included |
| Spectating live games | ✅ | Live page lists games in progress and lets you watch (Firebase). No featured "TV" channel or broadcasts |
| Clubs | ✅ | Create or join clubs, member list, club chat (Firebase). No club matches or club leaderboards yet |
| Fair-play / anti-cheat, title verification | ❌ | Impossible without a trusted server and staff |

## Board and interface
| Feature | Status | Notes |
|---|---|---|
| Drag and click moves, legal-move dots, last-move highlight | ✅ | Touch supported |
| Move animation, sounds, arrows and square marks | ✅ | |
| Piece sets | 🟡 | 9 original sets (SVG); chess.com has 30+ with licensed artwork, which can't be reused |
| Board themes | 🟡 | 6 colour themes; no textured/3D boards |
| Light/dark mode, coordinates, auto-queen, confirm resign | ✅ | |
| Keyboard shortcuts (arrows, F to flip, / to search) | ✅ | |
| Mobile web, installable to home screen | ✅ | Responsive with bottom navigation |
| Native iOS/Android apps | ❌ | |
| Offline mode | ✅ | A service worker caches the whole app, so bots, lessons, analysis and review work with no connection (online games, puzzles from Lichess and the explorer need a connection). Tested in logic; the embedded preview browser can't run service workers |

## Learning and analysis
| Feature | Status | Notes |
|---|---|---|
| Game review (Brilliant…Blunder, accuracy, eval graph, key moments) | ✅ | Plus accuracy per phase (opening / middlegame / endgame) and "Retry mistakes". No written coach commentary |
| Analysis board with live Stockfish lines | ✅ | |
| Analysis with move variations (a tree) | ✅ | Branch at any move, promote or delete lines, PGN export keeps variations |
| Opening explorer (master games) | ✅ | Live from the Lichess database |
| Endgame tablebase | ✅ | ≤ 7 pieces, live from Lichess |
| Position editor, PGN / FEN import and export | ✅ | |
| Lessons | 🟡 | 32 interactive lessons (113 steps) verified against Stockfish; chess.com has hundreds plus videos |
| Puzzles: daily, practice, Rush, rating | ✅ | From the Lichess database, with a theme filter (mate in N, fork, pin, skewer, endgame…). Rush in 3-minute, 5-minute and Survival modes. Puzzle Battle (head-to-head) ❌ |
| Opening trainer, vision trainer, gambits | ✅ | |
| **Openings Academy** | ✅ | 18 openings and 101 gambits (King’s Gambit lines, Evans, Stafford, Traxler, Marshall, Botvinnik, Blumenfeld, From’s and many more), each with ideas, plans for both sides, an annotated main line, variations, traps, a drill and a quiz. All 433 lines are checked for legality and against Stockfish; traps are verified to really win |
| Video library, articles, AI coach | ❌ | Content and licensing |

## Accounts and social
| Feature | Status | Notes |
|---|---|---|
| Google sign-in | ✅ | Via Firebase (see FIREBASE_SETUP.md) |
| Email + password sign-in | ✅ | Via Firebase, with password reset email |
| Apple / Facebook sign-in | ❌ | Needs an Apple Developer / Facebook developer account; Firebase supports both |
| Progress sync across devices | ✅ | |
| Public profiles, badges | 🟡 | Basic |
| Friends, requests, direct messages, invites, online status | ✅ | Firebase only. In-app notification badge; no push or email notifications |
| Forum and blogs | ✅ | Posts by category with replies (Firebase). Needs the updated `firestore.rules` published |
| Memberships | ❌ | Nothing to sell |

What is still ❌ falls into three groups: needs a trusted server or staff (anti-cheat, titles, online tournaments with fair pairing, club matches, forums); needs paid developer accounts or licensed content (Apple/Facebook sign-in, videos, lessons at chess.com's scale, native apps); or needs a different rules engine (Chess960 and other variants).
