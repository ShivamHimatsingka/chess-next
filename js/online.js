// Client for the built-in multiplayer server (server/online.mjs): Server-Sent Events
// for pushes, small JSON POSTs for actions.
import { uid } from './util.js';
import { backend } from './backend.js';
import { FirebaseOnline } from './backends/firebase-online.js';
import { FirebaseSocial } from './backends/firebase-social.js';
import { FirebaseClubs } from './backends/firebase-clubs.js';
import { FirebaseForum } from './backends/firebase-forum.js';

// Identity and the active game live in sessionStorage, so two tabs of the same
// browser are two different players (handy for testing) and a reload resumes the game.
const session = {
  get(key) { try { return sessionStorage.getItem(`chess-next-${key}`); } catch { return null; } },
  set(key, value) { try { sessionStorage.setItem(`chess-next-${key}`, value); } catch { /* ignore */ } },
  remove(key) { try { sessionStorage.removeItem(`chess-next-${key}`); } catch { /* ignore */ } },
};

export class OnlineClient extends EventTarget {
  constructor() {
    super();
    this.pid = session.get('player-id') || uid();
    session.set('player-id', this.pid);
    this.source = null;
    this.gameId = session.get('active-online-game');
  }

  #emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  /** Open the event stream; the promise resolves once it is connected (so no push is missed). */
  connect() {
    if (this.opened) return this.opened;
    this.source = new EventSource(`api/online/stream?pid=${encodeURIComponent(this.pid)}`);
    this.opened = new Promise(resolve => {
      this.source.addEventListener('open', () => { this.#emit('connection', { online: true }); resolve(); });
      setTimeout(resolve, 4000); // never block the UI forever
    });
    this.source.addEventListener('error', () => this.#emit('connection', { online: false }));
    for (const type of ['snapshot', 'chat', 'waiting', 'matched', 'challenge-accepted', 'online-count']) {
      this.source.addEventListener(type, event => {
        const data = JSON.parse(event.data);
        if (type === 'matched' || type === 'challenge-accepted') {
          this.gameId = data.gameId;
          session.set('active-online-game', this.gameId);
        }
        this.#emit(type, data);
      });
    }
    return this.opened;
  }

  disconnect() {
    this.source?.close();
    this.source = null;
    this.opened = null;
  }

  /** Take over a game the server says we are in (e.g. after a reload or a missed 'matched'). */
  adopt(gameId) {
    this.gameId = gameId;
    session.set('active-online-game', gameId);
  }

  async #post(path, body = {}) {
    const response = await fetch(`api/online/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pid: this.pid, ...body }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Server error ${response.status}`);
    return data;
  }

  async health() {
    try { return (await fetch('api/online/health')).ok; } catch { return false; }
  }

  async status() {
    return (await this.health()) ? { ok: true } : { ok: false, message: 'Multiplayer server not reachable. Start the app with “node serve.mjs”.' };
  }

  seek(options) { return this.#post('seek', options); }
  cancelSeek() { return this.#post('cancel'); }
  createChallenge(options) { return this.#post('challenge', options); }
  acceptChallenge(options) { return this.#post('accept', options); }
  sync() { return this.gameId ? this.#post('sync', { gameId: this.gameId }) : Promise.resolve(null); }
  move(move) { return this.#post('move', { gameId: this.gameId, ...move }); }
  resign() { return this.#post('resign', { gameId: this.gameId }); }
  abort() { return this.#post('abort', { gameId: this.gameId }); }
  offerDraw() { return this.#post('draw', { gameId: this.gameId, action: 'offer' }); }
  respondDraw(accept) { return this.#post('draw', { gameId: this.gameId, action: accept ? 'accept' : 'decline' }); }
  offerTakeback() { return this.#post('takeback', { gameId: this.gameId, action: 'offer' }); }
  respondTakeback(accept) { return this.#post('takeback', { gameId: this.gameId, action: accept ? 'accept' : 'decline' }); }
  rematch() { return this.#post('rematch', { gameId: this.gameId }); }
  chat(text) { return this.#post('chat', { gameId: this.gameId, text }); }
  forgetGame() { this.gameId = null; session.remove('active-online-game'); }
}

/** Stand-in used when no backend is configured (static site without Firebase). */
class UnavailableOnline extends EventTarget {
  gameId = null;
  connect() { return Promise.resolve(); }
  async status() { return { ok: false, message: 'Online play is not set up on this site. See FIREBASE_SETUP.md to enable it.' }; }
  async health() { return false; }
  adopt() {}
  forgetGame() {}
  async sync() { return null; }
  async cancelSeek() {}
}

let shared = null;
/** The online client for whichever backend is active (call after initBackend()). */
export function onlineClient() {
  if (!shared) shared = backend.kind === 'firebase' ? new FirebaseOnline(backend) : backend.kind === 'node' ? new OnlineClient() : new UnavailableOnline();
  return shared;
}

let forum;
/** Forum client, or null when the active backend has no forum. */
export function forumClient() {
  if (forum === undefined) forum = backend.kind === 'firebase' ? new FirebaseForum(backend) : null;
  return forum;
}

let clubs;
/** Clubs client, or null when the active backend has no clubs. */
export function clubsClient() {
  if (clubs === undefined) clubs = backend.kind === 'firebase' ? new FirebaseClubs(backend) : null;
  return clubs;
}

let social;
/** Friends / messages / invites client, or null when the active backend has no social features. */
export function socialClient() {
  if (social === undefined) social = backend.kind === 'firebase' ? new FirebaseSocial(backend, onlineClient()) : null;
  return social;
}
