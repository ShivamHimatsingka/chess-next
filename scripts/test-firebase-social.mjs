// Friends, messages, invites, daily games, live list and spectating against the fake Firestore.
//   node scripts/test-firebase-social.mjs
import { fake, store, applyUpdate } from './fake-firestore.mjs';
import { FirebaseOnline } from '../js/backends/firebase-online.js';
import { FirebaseSocial } from '../js/backends/firebase-social.js';

globalThis.document = { visibilityState: 'visible' };
let failed = 0;
const ok = (cond, message) => { console.log(cond ? 'PASS' : 'FAIL', message); if (!cond) failed++; };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const rejects = async (fn, pattern, message) => { try { await fn(); ok(false, message + ' (did not throw)'); } catch (error) { ok(pattern.test(error.message), `${message}: ${error.message}`); } };

function user(uid, username) {
  store.set(`users/${uid}`, { username, ratings: {}, created: 1 });
  const backend = { ctx: { fs: fake, db: {}, auth: { currentUser: { uid } } } };
  const online = new FirebaseOnline(backend), social = new FirebaseSocial(backend, online);
  return { uid, username, online, social };
}
const A = user('uA', 'Ann'), B = user('uB', 'Bob'), C = user('uC', 'Cy');
for (const u of [A, B, C]) { await u.online.connect(); u.social.start(); }
await wait(30);
ok(store.get('users/uA').lastSeen > 0, 'presence heartbeat written on start');

// ----- friend requests -----
await rejects(() => A.social.sendRequest('Nobody'), /No player/, 'unknown username rejected');
await rejects(() => A.social.sendRequest('Ann'), /That is you/, 'cannot befriend yourself');
let r = await A.social.sendRequest('Bob'); ok(r.status === 'sent', 'request sent');
await wait(30);
ok(B.social.state.requests.length === 1 && B.social.state.requests[0].from.username === 'Ann' && B.social.notifications === 1, 'recipient sees the request (notification count 1)');
ok(A.social.state.requests.length === 0, 'sender has no incoming request');
await B.social.acceptRequest(B.social.state.requests[0]); await wait(40);
ok(A.social.state.friends.some(f => f.uid === 'uB') && B.social.state.friends.some(f => f.uid === 'uA'), 'accepting creates both friend entries');
ok(B.social.notifications === 0, 'request cleared after accepting');
await rejects(() => A.social.sendRequest('Bob'), /already friends/, 'duplicate friendship rejected');
// mutual request auto-accepts
await C.social.sendRequest('Ann'); await wait(30);
r = await A.social.sendRequest('Cy'); ok(r.status === 'accepted', 'answering an incoming request by sending one accepts it'); await wait(40);
ok(C.social.state.friends.some(f => f.uid === 'uA'), 'mutual friendship created');
await C.social.declineRequest({ id: 'x_y' }).catch(() => {}); // no-op on missing doc

// ----- messages -----
let got = []; const stop = B.social.openChat('uA', list => { got = list; });
await A.social.sendMessage('uB', 'hello Bob'); await wait(5); await B.social.sendMessage('uA', 'hi Ann'); await wait(30);
ok(got.length === 2 && got[0].text === 'hello Bob' && got[1].uid === 'uB', 'messages delivered in order to a live listener');
ok([...store.keys()].some(k => k.startsWith('dm/uA_uB/messages/')), 'conversation id is the sorted uid pair');
await rejects(() => A.social.sendMessage('uB', '   '), /Empty/, 'blank messages rejected'); stop();

// ----- live invite -----
const live = await A.social.challengeFriend({ uid: 'uB', username: 'Bob' }, { base: 300, inc: 0, color: 'w' }); await wait(30);
ok(B.social.state.invites.length === 1 && B.social.state.invites[0].code === live.code, 'friend receives a game invite (notification)');
ok(A.online.gameId === live.code, 'host is waiting inside the challenge game');
await B.social.acceptInvite(B.social.state.invites[0]); await wait(50);
ok(B.online.gameId === live.code && store.get(`games/${live.code}`).status === 'active', 'accepting starts the live game');
ok(!store.has(`invites/uB_${live.code}`), 'invite removed after accepting');
await A.online.resign(); await wait(30);

// ----- daily game -----
const before = B.online.gameId;
const daily = await A.social.challengeFriend({ uid: 'uB', username: 'Bob' }, { daily: 3, color: 'w' }); await wait(30);
ok(A.online.gameId !== daily.code, 'creating a daily challenge does not replace the game on this tab');
await B.social.acceptInvite(B.social.state.invites.find(i => i.code === daily.code)); await wait(50);
const g = store.get(`games/${daily.code}`);
ok(g.status === 'active' && g.daily === 3 && g.base === 0 && g.rated === false, 'daily game: 3 days per move, no clock, casual');
ok(B.online.gameId === before, 'accepting a daily invite leaves the current game alone');
const list = await B.online.myGames(); const entry = list.find(x => x.id === daily.code);
ok(entry && entry.daily === 3 && entry.yourTurn === false && entry.deadline > Date.now(), 'daily game listed with deadline; not Bob\'s turn (Ann is white)');
ok((await A.online.myGames()).find(x => x.id === daily.code)?.yourTurn === true, 'it is Ann\'s turn');
A.online.adopt(daily.code); await wait(30);
let snaps = []; A.online.addEventListener('snapshot', e => snaps.push(e.detail));
await A.online.move({ from: 'e2', to: 'e4' }); await wait(30);
const snap = snaps.at(-1);
ok(snap.daily === 3 && snap.base === 0 && snap.deadline > Date.now() + 2.9 * 86400000, 'snapshot carries daily and a ~3 day deadline');
ok(snap.clocks.w === 0 && snap.clocks.b === 0, 'no clocks in daily games');
// Bob lets the deadline pass: Ann (white) wins on time
B.online.adopt(daily.code); await wait(20);
applyUpdate(`games/${daily.code}`, { moves: [{ ...store.get(`games/${daily.code}`).moves[0], t: Date.now() - 4 * 86400000 }] });
await wait(800);
ok(store.get(`games/${daily.code}`).result?.winner === 'w' && /timeout/.test(store.get(`games/${daily.code}`).result.reason), 'player who exceeds the days-per-move limit loses on time: ' + JSON.stringify(store.get(`games/${daily.code}`).result));

// ----- live list and spectating -----
const D = user('uD', 'Di'), E = user('uE', 'Eve');
for (const u of [D, E]) await u.online.connect();
const ch = await D.online.createChallenge({ base: 180, inc: 0, color: 'w' }); await E.online.acceptChallenge({ code: ch.code }); await wait(40);
await D.online.move({ from: 'd2', to: 'd4' }); await wait(20);
const liveList = await C.online.liveGames();
ok(liveList.some(x => x.id === ch.code && x.white === 'Di' && x.black === 'Eve') && !liveList.some(x => x.id === daily.code), 'live list shows the blitz game but not daily or finished games');
let seen = null; const unsub = C.online.spectate(ch.code, s => { seen = s; }); await wait(30);
ok(seen && seen.moves.length === 1 && seen.you === null && seen.players.w.name === 'Di', 'spectator receives the game without a colour');
await E.online.move({ from: 'd7', to: 'd5' }); await wait(30);
ok(seen.moves.length === 2, 'spectator sees new moves live'); unsub();
await rejects(() => C.online.move({ from: 'a2', to: 'a3' }), /./, 'a non-player cannot move (no game selected)');

// ----- removing a friend -----
await A.social.removeFriend('uB'); await wait(40);
ok(!A.social.state.friends.some(f => f.uid === 'uB') && !B.social.state.friends.some(f => f.uid === 'uA'), 'removing a friend removes both entries');

for (const u of [A, B, C]) u.social.stop();
console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED'); process.exit(failed ? 1 : 0);
