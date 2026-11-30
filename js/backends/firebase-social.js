// Friends, friend requests, direct messages, game invites and presence over Firestore.
// Emits 'update' whenever the friends list, pending requests or invites change.
const PRESENCE_MS = 2 * 60 * 1000;

export class FirebaseSocial extends EventTarget {
  constructor(backend, online) {
    super();
    this.fs = backend.ctx.fs;
    this.db = backend.ctx.db;
    this.auth = backend.ctx.auth;
    this.online = online;
    this.state = { friends: [], requests: [], invites: [], presence: {} };
    this.unsubs = [];
    this.heartbeat = null;
    this.started = false;
  }

  get uid() { return this.auth.currentUser?.uid || null; }
  get notifications() { return this.state.requests.length + this.state.invites.length; }
  #emit() { this.dispatchEvent(new Event('update')); }
  #fail(message) { throw new Error(message); }

  async #myName() {
    const snap = await this.fs.getDoc(this.fs.doc(this.db, 'users', this.uid));
    return snap.data()?.username || 'Player';
  }

  start() {
    if (this.started || !this.uid) return;
    this.started = true;
    const { fs, db, uid } = this;
    this.unsubs.push(fs.onSnapshot(fs.collection(db, 'users', uid, 'friends'), snap => {
      this.state.friends = snap.docs.map(doc => ({ uid: doc.id, ...doc.data() })).sort((a, b) => a.username.localeCompare(b.username));
      this.refreshPresence();
      this.#emit();
    }, () => {}));
    this.unsubs.push(fs.onSnapshot(fs.query(fs.collection(db, 'friendRequests'), fs.where('to', '==', uid)), snap => {
      this.state.requests = snap.docs.map(doc => ({ id: doc.id, ...doc.data() })).filter(request => request.status === 'pending');
      this.#emit();
    }, () => {}));
    this.unsubs.push(fs.onSnapshot(fs.query(fs.collection(db, 'invites'), fs.where('to', '==', uid)), snap => {
      this.state.invites = snap.docs.map(doc => ({ id: doc.id, ...doc.data() })).filter(invite => Date.now() - invite.created < 24 * 3600 * 1000);
      this.#emit();
    }, () => {}));
    // Presence: other users see "online" if lastSeen is recent.
    const beat = () => { if (document.visibilityState !== 'hidden') fs.updateDoc(fs.doc(db, 'users', uid), { lastSeen: Date.now() }).catch(() => {}); };
    beat();
    this.heartbeat = setInterval(beat, PRESENCE_MS);
  }

  stop() {
    this.unsubs.forEach(fn => fn());
    this.unsubs = [];
    clearInterval(this.heartbeat);
    this.started = false;
  }

  async refreshPresence() {
    const { fs, db } = this, presence = {};
    await Promise.all(this.state.friends.slice(0, 60).map(async friend => {
      try { presence[friend.uid] = (await fs.getDoc(fs.doc(db, 'users', friend.uid))).data()?.lastSeen || 0; } catch { /* ignore */ }
    }));
    this.state.presence = presence;
    this.#emit();
  }

  isOnline(friendUid) { return Date.now() - (this.state.presence[friendUid] || 0) < PRESENCE_MS * 1.6; }

  // ---------- friends ----------
  async sendRequest(username) {
    const { fs, db, uid } = this, name = String(username || '').trim();
    if (!name) this.#fail('Enter a username');
    const found = await fs.getDocs(fs.query(fs.collection(db, 'users'), fs.where('username', '==', name), fs.limit(1)));
    if (found.empty) this.#fail(`No player called “${name}”.`);
    const other = found.docs[0], otherUid = other.id;
    if (otherUid === uid) this.#fail('That is you!');
    if (this.state.friends.some(friend => friend.uid === otherUid)) this.#fail(`You are already friends with ${other.data().username}.`);
    // If they already asked us, just accept.
    const incoming = this.state.requests.find(request => request.from.uid === otherUid);
    if (incoming) { await this.acceptRequest(incoming); return { status: 'accepted', username: other.data().username }; }
    await fs.setDoc(fs.doc(db, 'friendRequests', `${uid}_${otherUid}`), { from: { uid, username: await this.#myName() }, to: otherUid, status: 'pending', created: Date.now() });
    return { status: 'sent', username: other.data().username };
  }

  async acceptRequest(request) {
    const { fs, db, uid } = this, myName = await this.#myName();
    const batch = fs.writeBatch(db);
    batch.update(fs.doc(db, 'friendRequests', request.id), { status: 'accepted' });
    batch.set(fs.doc(db, 'users', uid, 'friends', request.from.uid), { username: request.from.username, since: Date.now() });
    batch.set(fs.doc(db, 'users', request.from.uid, 'friends', uid), { username: myName, since: Date.now() });
    await batch.commit();
  }

  async declineRequest(request) { await this.fs.deleteDoc(this.fs.doc(this.db, 'friendRequests', request.id)); }

  async removeFriend(friendUid) {
    const { fs, db, uid } = this;
    await fs.deleteDoc(fs.doc(db, 'users', uid, 'friends', friendUid));
    await fs.deleteDoc(fs.doc(db, 'users', friendUid, 'friends', uid)).catch(() => {});
    await fs.deleteDoc(fs.doc(db, 'friendRequests', `${uid}_${friendUid}`)).catch(() => {});
    await fs.deleteDoc(fs.doc(db, 'friendRequests', `${friendUid}_${uid}`)).catch(() => {});
  }

  // ---------- direct messages ----------
  #pairId(friendUid) { return [this.uid, friendUid].sort().join('_'); }

  /** Listen to a conversation; cb receives the message list. Returns an unsubscribe function. */
  openChat(friendUid, cb) {
    const { fs, db } = this;
    const q = fs.query(fs.collection(db, 'dm', this.#pairId(friendUid), 'messages'), fs.orderBy('t'), fs.limit(200));
    return fs.onSnapshot(q, snap => cb(snap.docs.map(doc => ({ id: doc.id, ...doc.data() }))), () => cb([]));
  }

  async sendMessage(friendUid, text) {
    const clean = String(text || '').trim().slice(0, 500);
    if (!clean) this.#fail('Empty message');
    await this.fs.addDoc(this.fs.collection(this.db, 'dm', this.#pairId(friendUid), 'messages'), { uid: this.uid, text: clean, t: Date.now() });
  }

  // ---------- game invites ----------
  /** Create a challenge game and invite a friend to it. Live: {base, inc} seconds. Daily: {daily: days}. */
  async challengeFriend(friend, options) {
    const { fs, db, uid } = this;
    const { code } = await this.online.createChallenge({ base: options.base || 0, inc: options.inc || 0, color: options.color || null, daily: options.daily || null });
    await fs.setDoc(fs.doc(db, 'invites', `${friend.uid}_${code}`), {
      from: { uid, username: await this.#myName() }, to: friend.uid, code, base: options.base || 0, inc: options.inc || 0, daily: options.daily || null, created: Date.now(),
    });
    return { code };
  }

  async acceptInvite(invite) {
    await this.online.acceptChallenge({ code: invite.code });
    await this.fs.deleteDoc(this.fs.doc(this.db, 'invites', invite.id)).catch(() => {});
  }

  async declineInvite(invite) { await this.fs.deleteDoc(this.fs.doc(this.db, 'invites', invite.id)); }
}
