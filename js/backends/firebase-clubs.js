// Clubs over Firestore: public clubs anyone can join, a member list and a club chat.
// clubs/{id}                {name, description, owner, ownerName, memberCount, created}
// clubs/{id}/members/{uid}  {username, role, joined}
// clubs/{id}/messages/{id}  {uid, name, text, t}
// users/{uid}/clubs/{id}    {name, joined}   (index of my clubs)
export class FirebaseClubs {
  constructor(backend) {
    this.fs = backend.ctx.fs;
    this.db = backend.ctx.db;
    this.auth = backend.ctx.auth;
  }

  get uid() { return this.auth.currentUser?.uid || null; }
  #fail(message) { throw new Error(message); }

  async #myName() {
    const snap = await this.fs.getDoc(this.fs.doc(this.db, 'users', this.uid));
    return snap.data()?.username || 'Player';
  }

  async create(name, description = '') {
    this.uid || this.#fail('Sign in first');
    const clean = String(name || '').trim();
    if (clean.length < 3 || clean.length > 40) this.#fail('A club name needs 3–40 characters.');
    const { fs, db, uid } = this, myName = await this.#myName();
    const ref = fs.doc(fs.collection(db, 'clubs'));
    const batch = fs.writeBatch(db);
    batch.set(ref, { name: clean, description: String(description).trim().slice(0, 300), owner: uid, ownerName: myName, memberCount: 1, created: Date.now() });
    batch.set(fs.doc(db, 'clubs', ref.id, 'members', uid), { username: myName, role: 'owner', joined: Date.now() });
    batch.set(fs.doc(db, 'users', uid, 'clubs', ref.id), { name: clean, joined: Date.now() });
    await batch.commit();
    return ref.id;
  }

  /** Biggest clubs first. */
  async list() {
    const { fs, db } = this;
    const snap = await fs.getDocs(fs.query(fs.collection(db, 'clubs'), fs.orderBy('memberCount', 'desc'), fs.limit(40)));
    return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  }

  async mine() {
    const { fs, db, uid } = this;
    if (!uid) return [];
    const snap = await fs.getDocs(fs.collection(db, 'users', uid, 'clubs'));
    return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  }

  async get(clubId) {
    const snap = await this.fs.getDoc(this.fs.doc(this.db, 'clubs', clubId));
    return snap.exists() ? { id: clubId, ...snap.data() } : null;
  }

  async members(clubId) {
    const { fs, db } = this;
    const snap = await fs.getDocs(fs.collection(db, 'clubs', clubId, 'members'));
    return snap.docs.map(doc => ({ uid: doc.id, ...doc.data() })).sort((a, b) => (a.role === 'owner' ? -1 : b.role === 'owner' ? 1 : a.username.localeCompare(b.username)));
  }

  async isMember(clubId) {
    if (!this.uid) return false;
    return (await this.fs.getDoc(this.fs.doc(this.db, 'clubs', clubId, 'members', this.uid))).exists();
  }

  async join(clubId) {
    this.uid || this.#fail('Sign in first');
    const { fs, db, uid } = this, myName = await this.#myName();
    await fs.runTransaction(db, async tx => {
      const clubRef = fs.doc(db, 'clubs', clubId), memberRef = fs.doc(db, 'clubs', clubId, 'members', uid);
      const club = await tx.get(clubRef), member = await tx.get(memberRef);
      if (!club.exists()) this.#fail('That club no longer exists.');
      if (member.exists()) return;
      tx.set(memberRef, { username: myName, role: 'member', joined: Date.now() });
      tx.set(fs.doc(db, 'users', uid, 'clubs', clubId), { name: club.data().name, joined: Date.now() });
      tx.update(clubRef, { memberCount: (club.data().memberCount || 0) + 1 });
    });
  }

  async leave(clubId) {
    const { fs, db, uid } = this;
    await fs.runTransaction(db, async tx => {
      const clubRef = fs.doc(db, 'clubs', clubId), memberRef = fs.doc(db, 'clubs', clubId, 'members', uid);
      const club = await tx.get(clubRef), member = await tx.get(memberRef);
      if (!club.exists() || !member.exists()) return;
      if (club.data().owner === uid) this.#fail('The owner cannot leave. Delete the club instead.');
      tx.delete(memberRef);
      tx.delete(fs.doc(db, 'users', uid, 'clubs', clubId));
      tx.update(clubRef, { memberCount: Math.max(0, (club.data().memberCount || 1) - 1) });
    });
  }

  async remove(clubId) {
    const { fs, db, uid } = this, club = await this.get(clubId);
    if (!club || club.owner !== uid) this.#fail('Only the owner can delete a club.');
    await fs.deleteDoc(fs.doc(db, 'clubs', clubId));
    await fs.deleteDoc(fs.doc(db, 'users', uid, 'clubs', clubId)).catch(() => {});
  }

  /** Live club chat. cb receives the list of messages. Returns an unsubscribe function. */
  openChat(clubId, cb) {
    const { fs, db } = this;
    const q = fs.query(fs.collection(db, 'clubs', clubId, 'messages'), fs.orderBy('t'), fs.limit(200));
    return fs.onSnapshot(q, snap => cb(snap.docs.map(doc => ({ id: doc.id, ...doc.data() }))), () => cb([]));
  }

  async sendMessage(clubId, text) {
    const clean = String(text || '').trim().slice(0, 300);
    if (!clean) this.#fail('Empty message');
    await this.fs.addDoc(this.fs.collection(this.db, 'clubs', clubId, 'messages'), { uid: this.uid, name: await this.#myName(), text: clean, t: Date.now() });
  }
}
