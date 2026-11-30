// Clubs against the fake Firestore.   node scripts/test-firebase-clubs.mjs
import { fake, store } from './fake-firestore.mjs';
import { FirebaseClubs } from '../js/backends/firebase-clubs.js';
let failed = 0;
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) failed++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const rejects = async (fn, re, m) => { try { await fn(); ok(false, m + ' (no error)'); } catch (e) { ok(re.test(e.message), `${m}: ${e.message}`); } };
const user = (uid, name) => { store.set(`users/${uid}`, { username: name, ratings: {} }); return new FirebaseClubs({ ctx: { fs: fake, db: {}, auth: { currentUser: { uid } } } }); };
const A = user('uA', 'Ann'), B = user('uB', 'Bob');

await rejects(() => A.create('ab'), /3–40/, 'short club name rejected');
const id = await A.create('Night Owls', 'We play after midnight');
let club = await A.get(id);
ok(club.name === 'Night Owls' && club.owner === 'uA' && club.memberCount === 1, 'club created with the owner as first member');
ok((await A.members(id)).length === 1 && (await A.members(id))[0].role === 'owner', 'owner is listed as a member');
ok((await A.mine()).some(c => c.id === id), 'club appears in the creator\'s list');
ok(await A.isMember(id) && !(await B.isMember(id)), 'membership check');

await B.join(id); await B.join(id); // joining twice must not double count
club = await A.get(id);
ok(club.memberCount === 2 && (await A.members(id)).length === 2, 'joining adds one member exactly once');
ok((await B.mine()).some(c => c.id === id), 'club appears in the joiner\'s list');
await rejects(() => B.join('nope'), /no longer exists/, 'joining a missing club fails');

// chat
let seen = []; const stop = B.openChat(id, list => { seen = list; });
await A.sendMessage(id, 'welcome!'); await wait(5); await B.sendMessage(id, 'thanks'); await wait(30);
ok(seen.length === 2 && seen[0].text === 'welcome!' && seen[0].name === 'Ann' && seen[1].name === 'Bob', 'club chat delivered with names, in order');
await rejects(() => A.sendMessage(id, '  '), /Empty/, 'blank messages rejected'); stop();

// listing order
const id2 = await B.create('Tiny Club'); await A.join(id2);
const list = await A.list();
ok(list[0].memberCount >= list[1].memberCount && list.length === 2, 'clubs sorted by size');

// leaving and deleting
await rejects(() => A.leave(id), /owner cannot leave/, 'owner cannot leave');
await B.leave(id); club = await A.get(id);
ok(club.memberCount === 1 && !(await B.isMember(id)) && !(await B.mine()).some(c => c.id === id), 'leaving removes membership and decrements the count');
await rejects(() => B.remove(id), /Only the owner/, 'non-owner cannot delete');
await A.remove(id);
ok((await A.get(id)) === null, 'owner deleted the club');
console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED'); process.exit(failed ? 1 : 0);
