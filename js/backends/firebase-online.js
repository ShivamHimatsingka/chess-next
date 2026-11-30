// Online play over Firestore: matchmaking, friend challenges, moves, clocks, chat, draws, rematches.
// Exposes the same interface as js/online.js (OnlineClient) so the Play page works with either backend.
//
// Trust model (no Cloud Functions): clients validate every move with chess.js and refuse illegal ones
// (claiming the win), clocks come from move timestamps, and Firestore rules restrict who may write what.
// This is fine for friendly play; it is not cheat-proof. See FIREBASE_SETUP.md.
import { Chess } from '../../vendor/chess.js';
import { snapshotFromGame, clocksFromMoves, firstIllegalMove, resultAfterMoves, timeoutResult, eloUpdate, categoryFor, colorOf } from './firebase-game.js';

const SEEK_TTL_MS = 5 * 60 * 1000;
const other = color => (color === 'w' ? 'b' : 'w');
const sessionGet = key => { try { return sessionStorage.getItem(`chess-next-${key}`); } catch { return null; } };
const sessionSet = (key, value) => { try { sessionStorage.setItem(`chess-next-${key}`, value); } catch { /* ignore */ } };
const sessionRemove = key => { try { sessionStorage.removeItem(`chess-next-${key}`); } catch { /* ignore */ } };
const fail = message => { throw new Error(message); };

export class FirebaseOnline extends EventTarget {
  constructor(backend) {
    super();
    this.backend = backend;
    this.fs = backend.ctx.fs;
    this.db = backend.ctx.db;
    this.auth = backend.ctx.auth;
    this.gameId = sessionGet('active-online-game');
    this.skew = 0;
    this.unsubs = { discovery: null, game: null, chat: null };
    this.opened = null;
    this.flagTimer = null;
    this.ratingApplied = new Set();
    this.lastData = null;
  }

  get uid() { return this.auth.currentUser?.uid || null; }
  now() { return Date.now() + this.skew; }
  #emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  #gameRef(id) { return this.fs.doc(this.db, 'games', id); }
  #seekRef(uid) { return this.fs.doc(this.db, 'seeks', uid); }

  async status() {
    if (!this.uid) return { ok: false, needsSignIn: true, message: 'Sign in with Google to play online.' };
    return { ok: true };
  }
  async health() { return Boolean(this.uid); }

  /** Start listening for games that involve this user (also resumes a game in progress). */
  connect() {
    if (this.opened) return this.opened;
    if (!this.uid) return Promise.resolve(); // not signed in yet: try again after sign-in
    this.opened = (async () => {
      await this.#measureSkew().catch(() => {});
      const q = this.fs.query(this.fs.collection(this.db, 'games'), this.fs.where('activeFor', 'array-contains', this.uid));
      this.unsubs.discovery = this.fs.onSnapshot(q, snap => {
        for (const doc of snap.docs) {
          const data = doc.data();
          if (data.status === 'active' && doc.id !== this.gameId) this.#adopt(doc.id, true);
        }
      }, error => console.warn('Game discovery failed:', error));
      this.#emit('connection', { online: true });
      if (this.gameId) this.#watch(this.gameId);
    })();
    return this.opened;
  }

  disconnect() {
    for (const key of Object.keys(this.unsubs)) { this.unsubs[key]?.(); this.unsubs[key] = null; }
    clearTimeout(this.flagTimer);
    this.opened = null;
  }

  async #measureSkew() {
    const ref = this.fs.doc(this.db, 'users', this.uid, 'private', 'clock');
    const before = Date.now();
    await this.fs.setDoc(ref, { t: this.fs.serverTimestamp() });
    const snap = await this.fs.getDoc(ref);
    const after = Date.now();
    const server = snap.data()?.t?.toMillis?.();
    if (server) this.skew = Math.round(server - (before + after) / 2);
  }

  adopt(gameId) { this.#adopt(gameId, false); }

  #adopt(gameId, announce) {
    this.gameId = gameId;
    sessionSet('active-online-game', gameId);
    this.#watch(gameId);
    if (announce) this.#emit('matched', { gameId });
  }

  forgetGame() {
    this.gameId = null;
    sessionRemove('active-online-game');
    this.unsubs.game?.(); this.unsubs.game = null;
    this.unsubs.chat?.(); this.unsubs.chat = null;
    clearTimeout(this.flagTimer);
    this.lastData = null;
  }

  // ---------- watching one game ----------
  #watch(gameId) {
    this.unsubs.game?.();
    this.unsubs.chat?.();
    const seen = new Set();
    this.unsubs.game = this.fs.onSnapshot(this.#gameRef(gameId), snap => {
      if (gameId !== this.gameId) return;
      if (!snap.exists()) { this.#emit('snapshot', null); return; }
      this.#onGameData(gameId, snap.data());
    }, error => console.warn('Game listener failed:', error));
    const chatQuery = this.fs.query(this.fs.collection(this.db, 'games', gameId, 'chat'), this.fs.orderBy('t'));
    this.unsubs.chat = this.fs.onSnapshot(chatQuery, snap => {
      for (const change of snap.docChanges()) {
        if (change.type !== 'added' || seen.has(change.doc.id)) continue;
        seen.add(change.doc.id);
        const message = change.doc.data();
        this.#emit('chat', { color: message.color, name: message.name, text: message.text, time: message.t });
      }
    }, () => {});
  }

  #onGameData(id, data) {
    this.lastData = data;
    if (data.status === 'waiting') return; // challenge not accepted yet
    if (data.nextGame && data.nextGame !== id) { this.#adopt(data.nextGame, true); return; }
    const moves = data.moves || [], me = colorOf(data, this.uid);
    // An opponent who writes an illegal move forfeits.
    if (!data.result && me) {
      const bad = firstIllegalMove(moves);
      if (bad >= 0) {
        const culprit = bad % 2 === 0 ? 'w' : 'b';
        if (culprit !== me) this.#claim(id, { winner: me, reason: 'illegal move by opponent' }).catch(() => {});
      }
    }
    this.#emit('snapshot', snapshotFromGame(id, data, this.uid, this.now()));
    this.#armFlagTimer(id, data);
    if (data.result) this.#applyRating(id).catch(error => console.warn('Rating update failed:', error));
  }

  /** Whoever notices a flag first records it; the transaction makes the claim idempotent. */
  #armFlagTimer(id, data) {
    clearTimeout(this.flagTimer);
    if (data.result || !data.base || (data.moves || []).length < 2) return;
    const clocks = clocksFromMoves(data.moves, data.base, data.inc || 0, this.now(), false);
    const side = data.moves.length % 2 === 0 ? 'w' : 'b';
    this.flagTimer = setTimeout(() => this.#claimTimeout(id, side).catch(() => {}), Math.max(0, clocks[side]) + 150);
  }

  async #claimTimeout(id, side) {
    await this.fs.runTransaction(this.db, async tx => {
      const ref = this.#gameRef(id), snap = await tx.get(ref), data = snap.data();
      if (!data || data.result || data.status !== 'active') return;
      const clocks = clocksFromMoves(data.moves, data.base, data.inc || 0, this.now(), false);
      if (clocks[side] > 0) return;
      tx.update(ref, { status: 'over', activeFor: [], drawOffer: null, result: timeoutResult(data.moves, side) });
    });
  }

  async #claim(id, result) {
    await this.fs.runTransaction(this.db, async tx => {
      const ref = this.#gameRef(id), snap = await tx.get(ref);
      if (!snap.exists() || snap.data().result) return;
      tx.update(ref, { status: 'over', activeFor: [], drawOffer: null, result });
    });
  }

  /** Each player records their own rating change exactly once. */
  async #applyRating(id) {
    if (this.ratingApplied.has(id)) return;
    this.ratingApplied.add(id);
    try { await this.#applyRatingTransaction(id); } catch (error) { this.ratingApplied.delete(id); throw error; }
  }

  async #applyRatingTransaction(id) {
    await this.fs.runTransaction(this.db, async tx => {
      const gameRef = this.#gameRef(id), snap = await tx.get(gameRef), game = snap.data();
      const me = colorOf(game, this.uid);
      if (!game?.result || game.result.aborted || !game.rated || !me || game.ratingChanges?.[me] || (game.moves || []).length < 2) return;
      const userRef = this.fs.doc(this.db, 'users', this.uid), userSnap = await tx.get(userRef);
      const category = categoryFor(game.base, game.inc || 0);
      const current = userSnap.data()?.ratings?.[category] || { value: 800, games: 0 };
      const opponent = game[other(me) === 'w' ? 'white' : 'black'];
      const score = game.result.winner === me ? 1 : game.result.winner ? 0 : 0.5;
      const after = eloUpdate(current.value, current.games, opponent?.rating || 800, score);
      tx.update(userRef, { [`ratings.${category}`]: { value: after, games: current.games + 1 } });
      tx.update(gameRef, { [`ratingChanges.${me}`]: { before: current.value, after } });
    });
  }

  // ---------- matchmaking ----------
  async #profile() {
    const snap = await this.fs.getDoc(this.fs.doc(this.db, 'users', this.uid));
    const data = snap.data() || {};
    return { uid: this.uid, username: data.username || 'Player', ratings: data.ratings || {} };
  }

  #newGameData(a, b, { base, inc, rated }) {
    // a and b: {uid, username, rating}; a.color forces a colour, otherwise it is random.
    const aWhite = a.color ? a.color === 'w' : Math.random() < 0.5;
    const white = aWhite ? a : b, black = aWhite ? b : a;
    const brief = p => ({ uid: p.uid, username: p.username, rating: p.rating });
    return {
      players: [white.uid, black.uid], activeFor: [white.uid, black.uid],
      white: brief(white), black: brief(black),
      base, inc, rated, moves: [], status: 'active', result: null, drawOffer: null, rematch: null, ratingChanges: null, nextGame: null,
      created: Date.now(),
    };
  }

  async seek({ base, inc, rated }) {
    this.uid || fail('Sign in to play online.');
    await this.connect();
    const profile = await this.#profile(), baseMs = Math.round(base * 1000), incMs = Math.round(inc * 1000);
    const category = categoryFor(baseMs, incMs), rating = profile.ratings[category]?.value ?? 800;
    const mine = this.#seekRef(this.uid);
    await this.fs.setDoc(mine, { uid: this.uid, username: profile.username, rating, base: baseMs, inc: incMs, rated: Boolean(rated), created: Date.now() });
    this.#emit('waiting', { seeking: true });
    // Look for someone already waiting with the same settings.
    const q = this.fs.query(this.fs.collection(this.db, 'seeks'), this.fs.where('base', '==', baseMs), this.fs.where('inc', '==', incMs), this.fs.where('rated', '==', Boolean(rated)), this.fs.limit(20));
    const found = await this.fs.getDocs(q);
    const candidates = found.docs.map(d => d.data()).filter(s => s.uid !== this.uid && Date.now() - s.created < SEEK_TTL_MS && Math.abs(s.rating - rating) <= 600).sort((a, b) => a.created - b.created);
    for (const candidate of candidates) {
      try {
        const gameId = await this.fs.runTransaction(this.db, async tx => {
          const theirRef = this.#seekRef(candidate.uid), [theirs, own] = [await tx.get(theirRef), await tx.get(mine)];
          if (!theirs.exists() || !own.exists()) throw new Error('gone');
          tx.delete(theirRef);
          tx.delete(mine);
          const gameRef = this.fs.doc(this.fs.collection(this.db, 'games'));
          tx.set(gameRef, this.#newGameData({ uid: this.uid, username: profile.username, rating }, { uid: candidate.uid, username: candidate.username, rating: candidate.rating }, { base: baseMs, inc: incMs, rated: Boolean(rated) }));
          return gameRef.id;
        });
        this.#adopt(gameId, true);
        return { status: 'matched' };
      } catch { /* someone else got there first: try the next one */ }
    }
    return { status: 'waiting' };
  }

  async cancelSeek() {
    if (!this.uid) return;
    await this.fs.deleteDoc(this.#seekRef(this.uid)).catch(() => {});
    this.#emit('waiting', { seeking: false });
  }

  async createChallenge({ base, inc, color }) {
    this.uid || fail('Sign in to challenge a friend.');
    await this.connect();
    const profile = await this.#profile(), baseMs = Math.round(base * 1000), incMs = Math.round(inc * 1000);
    const category = categoryFor(baseMs, incMs), rating = profile.ratings[category]?.value ?? 800;
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = Array.from(crypto.getRandomValues(new Uint8Array(3)), n => n.toString(16).padStart(2, '0')).join('').toUpperCase();
      const ref = this.#gameRef(code);
      const created = await this.fs.runTransaction(this.db, async tx => {
        if ((await tx.get(ref)).exists()) return false;
        tx.set(ref, { players: [this.uid], activeFor: [this.uid], host: { uid: this.uid, username: profile.username, rating, color: color || null }, base: baseMs, inc: incMs, rated: false, moves: [], status: 'waiting', result: null, drawOffer: null, rematch: null, ratingChanges: null, nextGame: null, created: Date.now() });
        return true;
      });
      if (created) { this.#adopt(code, false); return { code }; }
    }
    return fail('Could not create a challenge. Try again.');
  }

  async acceptChallenge({ code }) {
    this.uid || fail('Sign in to join a game.');
    await this.connect();
    const id = String(code || '').trim().toUpperCase(), profile = await this.#profile(), ref = this.#gameRef(id);
    await this.fs.runTransaction(this.db, async tx => {
      const snap = await tx.get(ref), data = snap.data();
      if (!data || data.status !== 'waiting') fail('That challenge code was not found or has expired.');
      if (data.host.uid === this.uid) fail('You cannot accept your own challenge.');
      const category = categoryFor(data.base, data.inc), rating = profile.ratings[category]?.value ?? 800;
      const game = this.#newGameData({ ...data.host, color: data.host.color }, { uid: this.uid, username: profile.username, rating }, { base: data.base, inc: data.inc, rated: false });
      tx.update(ref, { ...game, host: this.fs.deleteField() });
    });
    this.#adopt(id, true);
    return { status: 'matched' };
  }

  async sync() {
    if (!this.gameId) return null;
    const snap = await this.fs.getDoc(this.#gameRef(this.gameId));
    if (!snap.exists() || snap.data().status === 'waiting') return null;
    return snapshotFromGame(this.gameId, snap.data(), this.uid, this.now());
  }

  // ---------- in-game actions ----------
  #update(fn) {
    return this.fs.runTransaction(this.db, async tx => {
      const ref = this.#gameRef(this.gameId), snap = await tx.get(ref), data = snap.data();
      if (!data) fail('Game not found');
      const me = colorOf(data, this.uid) || fail('You are not in this game');
      return fn({ tx, ref, data, me });
    });
  }

  async move({ from, to, promotion }) {
    const outcome = await this.#update(({ tx, ref, data, me }) => {
      if (data.result || data.status !== 'active') fail('The game is over');
      const moves = data.moves || [];
      if ((moves.length % 2 === 0 ? 'w' : 'b') !== me) fail('Not your turn');
      const chess = new Chess();
      for (const m of moves) chess.move({ from: m.from, to: m.to, promotion: m.promotion || undefined });
      // Out of time before moving? Then the move does not count.
      const clocks = clocksFromMoves(moves, data.base, data.inc || 0, this.now(), false);
      if (data.base && moves.length >= 2 && clocks[me] <= 0) {
        tx.update(ref, { status: 'over', activeFor: [], drawOffer: null, result: timeoutResult(moves, me) });
        return { timedOut: true }; // commit the result first; the error is raised after the transaction
      }
      let made;
      try { made = chess.move({ from, to, promotion }); } catch { /* illegal */ }
      if (!made) fail('Illegal move');
      const last = moves.length ? moves[moves.length - 1].t : 0;
      const entry = { from: made.from, to: made.to, promotion: made.promotion || null, san: made.san, t: Math.max(this.now(), last + 1) };
      const next = [...moves, entry];
      const update = { moves: next, drawOffer: null };
      const result = resultAfterMoves(next.map(m => ({ ...m, promotion: m.promotion || undefined })));
      if (result) Object.assign(update, { result, status: 'over', activeFor: [] });
      tx.update(ref, update);
      return null;
    });
    if (outcome?.timedOut) fail('You ran out of time');
    return { ok: true };
  }

  async resign() {
    await this.#update(({ tx, ref, data, me }) => {
      if (data.result) return;
      tx.update(ref, { status: 'over', activeFor: [], drawOffer: null, result: { winner: other(me), reason: 'resignation' } });
    });
    return { ok: true };
  }

  async abort() {
    await this.#update(({ tx, ref, data }) => {
      if (data.result) return;
      if ((data.moves || []).length >= 2) fail('The game can no longer be aborted');
      tx.update(ref, { status: 'over', activeFor: [], drawOffer: null, result: { winner: null, reason: 'aborted', aborted: true } });
    });
    return { ok: true };
  }

  async offerDraw() {
    await this.#update(({ tx, ref, data, me }) => { if (!data.result) tx.update(ref, { drawOffer: me }); });
    return { ok: true };
  }

  async respondDraw(accept) {
    await this.#update(({ tx, ref, data, me }) => {
      if (data.result) return;
      if (accept && data.drawOffer && data.drawOffer !== me) tx.update(ref, { status: 'over', activeFor: [], drawOffer: null, result: { winner: null, reason: 'agreement' } });
      else tx.update(ref, { drawOffer: null });
    });
    return { ok: true };
  }

  async rematch() {
    return this.#update(({ tx, ref, data, me }) => {
      if (!data.result) fail('The game is not over');
      if (data.rematch && data.rematch !== me) {
        // The other player already asked: create the new game with colours swapped.
        const newRef = this.fs.doc(this.fs.collection(this.db, 'games'));
        const next = this.#newGameData({ ...data.black, color: 'w' }, { ...data.white }, { base: data.base, inc: data.inc || 0, rated: data.rated });
        tx.set(newRef, next);
        tx.update(ref, { nextGame: newRef.id });
        return { status: 'matched' };
      }
      tx.update(ref, { rematch: me });
      return { status: 'offered' };
    });
  }

  async chat(text) {
    const clean = String(text || '').trim().slice(0, 300);
    if (!clean) fail('Empty message');
    const data = this.lastData || fail('No active game');
    const me = colorOf(data, this.uid) || fail('You are not in this game');
    const name = (me === 'w' ? data.white : data.black)?.username || 'Player';
    await this.fs.addDoc(this.fs.collection(this.db, 'games', this.gameId, 'chat'), { uid: this.uid, name, color: me, text: clean, t: this.now() });
    return { ok: true };
  }
}
