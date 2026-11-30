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
| Play computer bots | 🟡 | 12 bots, 250–2800; chess.com has dozens of named personalities and bot coaching |
| Takebacks | 🟡 | Against bots and pass-and-play; online takeback requests ❌ |
| Pass-and-play | ✅ | |
| Daily / correspondence chess | ❌ | Needs notifications and long-lived games; would be next on the list |
| Variants (Chess960, 3-check, crazyhouse…) | ❌ | The rules library used doesn't support them |
| Online tournaments (arena / Swiss), team matches | ❌ | Needs a server referee; a local tournament manager ✅ is included |
| Spectating live games / TV | ❌ | |
| Clubs, teams | ❌ | |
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
| Offline mode | 🟡 | Bots, lessons and analysis work once loaded; no service worker caching yet |

## Learning and analysis
| Feature | Status | Notes |
|---|---|---|
| Game review (Brilliant…Blunder, accuracy, eval graph, key moments) | ✅ | Engine depth 14; no spoken/written coach commentary or "retry the mistake" |
| Analysis board with live Stockfish lines | ✅ | |
| Analysis with move variations (a tree) | ❌ | Currently a single line; replacing a move truncates it |
| Opening explorer (master games) | ✅ | Live from the Lichess database |
| Endgame tablebase | ✅ | ≤ 7 pieces, live from Lichess |
| Position editor, PGN / FEN import and export | ✅ | |
| Lessons | 🟡 | 32 interactive lessons (113 steps) verified against Stockfish; chess.com has hundreds plus videos |
| Puzzles: daily, practice, Rush, rating | ✅ | From the Lichess database; puzzle themes filter ❌, Puzzle Battle ❌ |
| Opening trainer, vision trainer, gambits | ✅ | |
| Video library, articles, AI coach | ❌ | Content and licensing |

## Accounts and social
| Feature | Status | Notes |
|---|---|---|
| Google sign-in | ✅ | Via Firebase (see FIREBASE_SETUP.md) |
| Other sign-in (Apple, Facebook, email) | ❌ | Firebase supports them; not wired up |
| Progress sync across devices | ✅ | |
| Public profiles, badges | 🟡 | Basic |
| Friends list, direct messages, notifications | ❌ | |
| Forums, blogs, clubs, memberships | ❌ | |

The "❌ not built" items that are technically feasible on this stack (daily games, online takebacks, a move-variation tree, friends, tournaments) are the realistic next steps; the rest depend on content, staff or paid infrastructure.
