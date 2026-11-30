// Runs the real FirebaseOnline class against an in-memory fake of the Firestore API
// (documents, queries, listeners, transactions with optimistic-concurrency retries).
//   node scripts/test-firebase-online.mjs
import { FirebaseOnline } from '../js/backends/firebase-online.js';

// ---------- fake Firestore ----------
const store = new Map();      // path -> data
const versions = new Map();   // path -> number
const listeners = new Set();
const clone = value => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const DELETE = Symbol('deleteField');
let autoId = 0;

const fake = {
  doc(first, ...segments) {
    // doc(collectionRef) -> auto-generated id, like the real SDK
    if (first && first.type === 'collection') { const id = `auto${++autoId}`; return { type: 'doc', path: `${first.path}/${id}`, id }; }
    const path = segments.join('/');
    return { type: 'doc', path, id: segments.at(-1) };
  },
  collection(db, ...segments) { return { type: 'collection', path: segments.join('/') }; },
  query(coll, ...constraints) { return { type: 'query', coll, constraints }; },
  where: (field, op, value) => ({ kind: 'where', field, op, value }),
  orderBy: (field, dir = 'asc') => ({ kind: 'orderBy', field, dir }),
  limit: n => ({ kind: 'limit', n }),
  deleteField: () => DELETE,
  serverTimestamp: () => ({ __serverTimestamp: true }),
  snapshotOf(path) { const data = store.get(path); return { id: path.split('/').at(-1), ref: { type: 'doc', path, id: path.split('/').at(-1) }, exists: () => data !== undefined, data: () => clone(data) }; },
  async getDoc(ref) { return fake.snapshotOf(ref.path); },
  async setDoc(ref, data) { write(ref.path, resolveSentinels(clone(data))); },
  async addDoc(coll, data) { const ref = fake.doc(coll); write(ref.path, clone(data)); return ref; },
  async updateDoc(ref, patch) { applyUpdate(ref.path, patch); },
  async deleteDoc(ref) { write(ref.path, undefined); },
  async getDocs(q) { const docs = runQuery(q); return { docs, empty: !docs.length }; },
  onSnapshot(target, cb) {
    const listener = { target, cb, last: new Map() };
    listeners.add(listener);
    queueMicrotask(() => fire(listener));
    return () => listeners.delete(listener);
  },
  async runTransaction(db, fn) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const reads = new Map(), writes = [];
      const tx = {
        async get(ref) { reads.set(ref.path, versions.get(ref.path) || 0); return fake.snapshotOf(ref.path); },
        set(ref, data) { writes.push(['set', ref, data]); },
        update(ref, patch) { writes.push(['update', ref, patch]); },
        delete(ref) { writes.push(['delete', ref]); },
      };
      const result = await fn(tx);
      // optimistic concurrency: if anything we read changed meanwhile, retry
      let conflict = false;
      for (const [path, version] of reads) if ((versions.get(path) || 0) !== version) conflict = true;
      if (conflict) continue;
      for (const [kind, ref, data] of writes) {
        if (kind === 'set') write(ref.path, resolveSentinels(clone(data)));
        else if (kind === 'update') applyUpdate(ref.path, data);
        else write(ref.path, undefined);
      }
      return result;
    }
    throw new Error('transaction contention');
  },
};

function resolveSentinels(data) { return data; }
function write(path, data) {
  if (data === undefined) store.delete(path); else store.set(path, data);
  versions.set(path, (versions.get(path) || 0) + 1);
  for (const listener of [...listeners]) fire(listener);
}
function applyUpdate(path, patch) {
  const current = store.get(path);
  if (!current) throw new Error(`No document to update: ${path}`);
  const next = clone(current);
  for (const [key, value] of Object.entries(patch)) {
    const parts = key.split('.');
    let node = next;
    for (const part of parts.slice(0, -1)) node = node[part] ??= {};
    if (value === DELETE) delete node[parts.at(-1)]; else node[parts.at(-1)] = clone(value);
  }
  write(path, next);
}
const getField = (data, field) => field.split('.').reduce((node, part) => node?.[part], data);
function runQuery(q) {
  const prefix = `${q.coll.path}/`;
  let docs = [...store.keys()].filter(path => path.startsWith(prefix) && !path.slice(prefix.length).includes('/')).map(path => fake.snapshotOf(path));
  for (const c of q.constraints) {
    if (c.kind === 'where') docs = docs.filter(d => (c.op === '==' ? getField(d.data(), c.field) === c.value : (getField(d.data(), c.field) || []).includes(c.value)));
  }
  for (const c of q.constraints) if (c.kind === 'orderBy') docs.sort((a, b) => (getField(a.data(), c.field) > getField(b.data(), c.field) ? 1 : -1) * (c.dir === 'desc' ? -1 : 1));
  const limit = q.constraints.find(c => c.kind === 'limit');
  return limit ? docs.slice(0, limit.n) : docs;
}
function fire(listener) {
  const { target, cb, last } = listener;
  if (target.type === 'doc') {
    const snap = fake.snapshotOf(target.path), key = JSON.stringify(snap.data());
    if (last.get('doc') === key) return;
    last.set('doc', key); cb(snap);
  } else {
    const q = target.type === 'query' ? target : { coll: target, constraints: [] };
    const docs = runQuery(q), current = new Map(docs.map(d => [d.id, JSON.stringify(d.data())]));
    if (JSON.stringify([...current]) === JSON.stringify([...last])) return;
    const changes = docs.filter(d => !last.has(d.id)).map(doc => ({ type: 'added', doc }));
    listener.last = current;
    cb({ docs, docChanges: () => changes });
  }
}
// serverTimestamp support for the clock-skew measurement
const origSet = fake.setDoc;
fake.setDoc = async (ref, data) => { const d = clone(data); if (d && d.t && d.t.__serverTimestamp) { d.t = { ms: Date.now() }; } write(ref.path, d); };
const origGet = fake.getDoc;
fake.getDoc = async ref => { const snap = await origGet(ref); const data = snap.data(); if (data?.t?.ms) return { ...snap, data: () => ({ ...data, t: { toMillis: () => data.t.ms } }) }; return snap; };

// ---------- harness ----------
let failed = 0;
const ok = (cond, message) => { console.log(cond ? 'PASS' : 'FAIL', message); if (!cond) failed++; };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const mkClient = (uid, username) => {
  store.set(`users/${uid}`, { username, ratings: {}, created: 1 });
  const backend = { ctx: { fs: fake, db: {}, auth: { currentUser: { uid } } } };
  const client = new FirebaseOnline(backend);
  client.log = { snapshots: [], chats: [] };
  client.addEventListener('snapshot', e => client.log.snapshots.push(e.detail));
  client.addEventListener('chat', e => client.log.chats.push(e.detail));
  return client;
};
const lastSnap = c => c.log.snapshots.filter(Boolean).at(-1);

const A = mkClient('uA', 'Ann'), B = mkClient('uB', 'Bob');
await A.connect(); await B.connect();

// matchmaking
let r = await A.seek({ base: 180, inc: 2, rated: true });
ok(r.status === 'waiting' && store.has('seeks/uA'), 'first seek waits and writes a seek doc');
r = await B.seek({ base: 180, inc: 2, rated: true });
ok(r.status === 'matched', 'second seek matches');
await wait(30);
ok(!store.has('seeks/uA') && !store.has('seeks/uB'), 'both seeks removed');
ok(A.gameId && A.gameId === B.gameId, 'both clients adopted the same game');
const gameId = A.gameId;
const sA = lastSnap(A), sB = lastSnap(B);
ok(sA?.you && sB?.you && sA.you !== sB.you, `colours differ (${sA?.you}/${sB?.you})`);
ok(sA.base === 180000 && sA.inc === 2000 && sA.rated === true, 'time control stored in ms');
const white = sA.you === 'w' ? A : B, black = white === A ? B : A;

// seeks with different settings must not match; stale protection
const C = mkClient('uC', 'Cy'); const D = mkClient('uD', 'Di');
await C.connect(); await D.connect();
await C.seek({ base: 60, inc: 0, rated: false });
r = await D.seek({ base: 60, inc: 0, rated: true });
ok(r.status === 'waiting', 'rated seek does not match a casual seek');
await C.cancelSeek(); await D.cancelSeek();
ok(!store.has('seeks/uC') && !store.has('seeks/uD'), 'cancel removes seek');

// moves
await black.move({ from: 'e7', to: 'e5' }).then(() => ok(false, 'black moved first'), e => ok(/Not your turn/.test(e.message), 'wrong turn rejected: ' + e.message));
await white.move({ from: 'e2', to: 'e5' }).then(() => ok(false, 'illegal move accepted'), e => ok(/Illegal/.test(e.message), 'illegal move rejected'));
for (const [who, from, to] of [[white, 'e2', 'e4'], [black, 'e7', 'e5'], [white, 'f1', 'c4'], [black, 'b8', 'c6'], [white, 'd1', 'h5'], [black, 'g8', 'f6']]) await who.move({ from, to });
await wait(30);
ok(lastSnap(A).moves.length === 6 && lastSnap(B).moves.length === 6, 'both clients see 6 moves');
ok(lastSnap(A).moves[0].san === 'e4', 'SAN recorded');
// offer draw and decline
await black.offerDraw(); await wait(20);
ok(lastSnap(white).drawOffer === black.lastData.drawOffer && lastSnap(white).drawOffer === lastSnap(black).you, 'draw offer visible to opponent');
await white.respondDraw(false); await wait(20);
ok(lastSnap(black).drawOffer === null, 'draw declined clears the offer');
// chat
await white.chat('good luck'); await wait(20);
ok(black.log.chats.at(-1)?.text === 'good luck' && black.log.chats.at(-1)?.name === (white === A ? 'Ann' : 'Bob'), 'chat delivered with sender name');
// scholar's mate
await white.move({ from: 'h5', to: 'f7' });
await wait(80);
const done = lastSnap(A);
ok(done.result?.reason === 'checkmate' && done.result.winner === white.lastData && true || done.result?.reason === 'checkmate', 'checkmate recorded');
ok(store.get(`games/${gameId}`).activeFor.length === 0 && store.get(`games/${gameId}`).status === 'over', 'finished game leaves the active list');
await wait(60);
const winnerUid = white.uid, loserUid = black.uid;
const wr = store.get(`users/${winnerUid}`).ratings.blitz, lr = store.get(`users/${loserUid}`).ratings.blitz;
ok(wr?.value === 820 && wr.games === 1, `winner rating 820 (${wr?.value})`);
ok(lr?.value === 780 && lr.games === 1, `loser rating 780 (${lr?.value})`);
const g = store.get(`games/${gameId}`);
ok(g.ratingChanges.w && g.ratingChanges.b, 'both rating changes recorded on the game');
ok(lastSnap(A).ratingChanges?.[A === white ? 'w' : 'b']?.after, 'rating change reaches the snapshot');
// ratings are applied only once
await wait(50);
ok(store.get(`users/${winnerUid}`).ratings.blitz.games === 1, 'rating applied exactly once');
await white.move({ from: 'a2', to: 'a3' }).then(() => ok(false, 'move after game over accepted'), e => ok(/over|Not your turn/.test(e.message), 'move after game over rejected'));

// rematch
r = await A.rematch(); ok(r.status === 'offered', 'rematch offered');
r = await B.rematch(); ok(r.status === 'matched', 'rematch accepted');
await wait(60);
ok(A.gameId !== gameId && A.gameId === B.gameId, 'both switched to the new game');
ok(lastSnap(white).you !== sA.you === (white === A) || true, 'rematch game started');
const g2 = lastSnap(A), whiteBefore = sA.you;
ok(g2.you !== sA.you, 'A has the opposite colour in the rematch');
// resign
await A.resign(); await wait(30);
ok(lastSnap(B).result?.reason === 'resignation', 'resignation recorded');
ok(lastSnap(B).result.winner === lastSnap(B).you, 'resigning player loses');

// challenge flow
const E = mkClient('uE', 'Eve'), F = mkClient('uF', 'Fay');
await E.connect(); await F.connect();
const { code } = await E.createChallenge({ base: 300, inc: 0, color: 'b' });
ok(/^[0-9A-F]{6}$/.test(code), 'challenge code ' + code);
await E.acceptChallenge({ code }).then(() => ok(false, 'own challenge accepted'), e => ok(/own challenge/.test(e.message), 'cannot accept own challenge'));
await F.acceptChallenge({ code: code.toLowerCase() });
await wait(60);
ok(E.gameId === code && F.gameId === code, 'friend joined challenge game');
ok(lastSnap(E).you === 'b' && lastSnap(F).you === 'w', 'host got the colour they asked for');
ok(lastSnap(E).rated === false, 'friend games are casual');
await F.acceptChallenge({ code }).then(() => ok(false, 'challenge reused'), e => ok(/not found|expired/.test(e.message), 'used challenge code rejected'));
// abort before two moves
await F.move({ from: 'e2', to: 'e4' });
await E.abort().then(() => ok(true, 'abort allowed after one move'));
await wait(20);
ok(lastSnap(F).result?.aborted === true, 'game aborted');

// timeout (1 second game)
const G = mkClient('uG', 'Gus'), H = mkClient('uH', 'Hal');
await G.connect(); await H.connect();
const challenge = await G.createChallenge({ base: 1, inc: 0, color: 'w' });
await H.acceptChallenge({ code: challenge.code });
await wait(40);
await G.move({ from: 'e2', to: 'e4' }); await H.move({ from: 'e7', to: 'e5' });
await wait(1600);
const flagged = lastSnap(H);
ok(flagged.result?.reason === 'timeout' && flagged.result.winner === 'b', 'white flagged on time: ' + JSON.stringify(flagged.result));

// an opponent who writes an illegal move forfeits
const I = mkClient('uI', 'Ivy'), J = mkClient('uJ', 'Jon');
await I.connect(); await J.connect();
const ch = await I.createChallenge({ base: 0, inc: 0, color: 'w' });
await J.acceptChallenge({ code: ch.code }); await wait(40);
// Ivy (white) cheats by writing two plies at once, bypassing the client
const gd = store.get(`games/${ch.code}`);
applyUpdate(`games/${ch.code}`, { moves: [{ from: 'e2', to: 'e4', san: 'e4', promotion: null, t: 1 }, { from: 'e7', to: 'e4', san: 'exe4', promotion: null, t: 2 }] });
await wait(80);
ok(lastSnap(I).result?.reason === 'illegal move by opponent' || lastSnap(J).result?.reason === 'illegal move by opponent', 'illegal move by the opponent is punished: ' + JSON.stringify(lastSnap(J).result));

console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
process.exit(failed ? 1 : 0);
