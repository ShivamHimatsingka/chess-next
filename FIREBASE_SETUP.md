# Turn on Google sign-in and online play (Firebase)

GitHub Pages only serves static files, so accounts and online games run on **Firebase** (Google's free "Spark" plan is enough). Until you do this the site works as a guest app: everything except online games and cloud sync.

This takes about 10 minutes and costs nothing.

## 1. Create a Firebase project
1. Go to <https://console.firebase.google.com> and sign in with your Google account.
2. **Add project** → name it (e.g. `chess-next`) → you can turn Google Analytics **off** → **Create project**.

## 2. Enable Google sign-in
1. **Build → Authentication → Get started**.
2. **Sign-in method → Google → Enable**, pick a support email, **Save**.
   Optional: also enable **Email/Password** here if you want people to sign up with an email address.
3. **Settings → Authorized domains → Add domain**: add your site's host, e.g. `shivamhimatsingka.github.io`. (`localhost` is already there for local testing.)

## 3. Create the database
1. **Build → Firestore Database → Create database**.
2. Choose **production mode** and a region near you.
3. Open the **Rules** tab, delete what's there, paste the whole contents of [`firestore.rules`](firestore.rules), and press **Publish**.

## 4. Get your web config
1. **Project settings (gear icon) → General → Your apps → Web (`</>`)**.
2. Register an app (nickname `chess-next`; no hosting needed).
3. Copy the `firebaseConfig` values and paste them into [`js/firebase-config.js`](js/firebase-config.js).
4. Commit and push. GitHub Actions redeploys the site in about a minute.

These values are **not secrets**; they only identify your project. Security comes from the Firestore rules and the authorized-domains list.

## 5. Recommended hardening (2 minutes)
In <https://console.cloud.google.com/apis/credentials> open the **Browser key** for your project → **Application restrictions: Websites** → add `https://YOUR-NAME.github.io/*` and `http://localhost:*/*`.

## What you get
- **Sign in with Google** (name and photo only); progress, settings, piece set, lessons and games sync across devices and merge on first sign-in.
- **Online play:** matchmaking by time control, friend links and codes, rematch, chat, draws, takeback requests, resign, premoves, clocks.
- **Friends and clubs:** requests, direct messages, online status, live or daily (days-per-move) challenges, clubs with chat, a **Live** page to spectate games in progress.
- **Ratings and a leaderboard** (bullet, blitz, rapid) for rated games between signed-in players.

## Be aware of (honest limits)
- **No server-side referee.** Without Cloud Functions (a paid Blaze-plan feature) nothing on the server checks chess rules or computes Elo. Instead:
  - each client validates every move and automatically claims the win if the opponent writes an illegal move;
  - clocks come from move timestamps, and either player's browser records a flag;
  - each player writes their own rating change, bounded to ±80 per write by the rules.
  A determined cheater could tamper with their own rating or stall games, so treat ratings as friendly, not official.
- Games are visible to any signed-in user (needed for matchmaking). Chat is visible only to the two players.
- A game whose both players close their tabs stays "active" until someone returns; the clock then decides it.
- Daily games have no push or email notifications (a static site can't send them): players see "Your move" when they open Friends.
- Free-plan quotas (Spark): 50k reads and 20k writes per day. Each move is one write, so this comfortably covers hundreds of games a day.
- Firestore security rules and indexes could not be exercised against a live project while building this (no emulator available). The client logic is covered by tests (`node scripts/test-firebase-online.mjs`, `node scripts/test-firebase-game.mjs`) running against an in-memory fake of Firestore. If a Firebase rule rejects something in practice, the browser console shows `Missing or insufficient permissions`: send me that line and I'll adjust the rules.

## Troubleshooting
| Symptom | Fix |
|---|---|
| "This website address is not authorized" | Add the host under Authentication → Settings → Authorized domains |
| Sign-in window never opens | Allow pop-ups for the site |
| Button says accounts aren't set up | `js/firebase-config.js` is still empty, or the deploy hasn't finished |
| `Missing or insufficient permissions` | Publish `firestore.rules` exactly as provided |
