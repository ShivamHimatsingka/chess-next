// Forum and blogs over Firestore.
// forum/{id}               {title, body, category, uid, name, created, lastAt, replyCount}
// forum/{id}/replies/{id}  {uid, name, text, t}
export const FORUM_CATEGORIES = ['General', 'Blog', 'Openings', 'Endgames', 'Help & feedback'];

export class FirebaseForum {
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

  async create({ title, body, category }) {
    this.uid || this.#fail('Sign in first');
    const t = String(title || '').trim(), b = String(body || '').trim();
    if (t.length < 3 || t.length > 100) this.#fail('A title needs 3–100 characters.');
    if (b.length < 1 || b.length > 5000) this.#fail('Write something (up to 5000 characters).');
    const cat = FORUM_CATEGORIES.includes(category) ? category : 'General';
    const now = Date.now();
    const ref = await this.fs.addDoc(this.fs.collection(this.db, 'forum'), { title: t, body: b, category: cat, uid: this.uid, name: await this.#myName(), created: now, lastAt: now, replyCount: 0 });
    return ref.id;
  }

  /** Most recently active first; optionally one category. */
  async list(category = null) {
    const { fs, db } = this;
    const snap = await fs.getDocs(fs.query(fs.collection(db, 'forum'), fs.orderBy('lastAt', 'desc'), fs.limit(60)));
    const all = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    return category ? all.filter(topic => topic.category === category) : all;
  }

  async get(id) {
    const snap = await this.fs.getDoc(this.fs.doc(this.db, 'forum', id));
    return snap.exists() ? { id, ...snap.data() } : null;
  }

  async replies(id) {
    const { fs, db } = this;
    const snap = await fs.getDocs(fs.query(fs.collection(db, 'forum', id, 'replies'), fs.orderBy('t'), fs.limit(300)));
    return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  }

  async reply(id, text) {
    this.uid || this.#fail('Sign in first');
    const clean = String(text || '').trim().slice(0, 2000);
    if (!clean) this.#fail('Empty reply');
    const { fs, db, uid } = this, name = await this.#myName();
    await fs.runTransaction(db, async tx => {
      const topicRef = fs.doc(db, 'forum', id), topic = await tx.get(topicRef);
      if (!topic.exists()) this.#fail('That topic no longer exists.');
      const now = Date.now();
      tx.set(fs.doc(fs.collection(db, 'forum', id, 'replies')), { uid, name, text: clean, t: now });
      tx.update(topicRef, { replyCount: (topic.data().replyCount || 0) + 1, lastAt: now });
    });
  }

  async remove(id) {
    const topic = await this.get(id);
    if (!topic || topic.uid !== this.uid) this.#fail('You can only delete your own topics.');
    await this.fs.deleteDoc(this.fs.doc(this.db, 'forum', id));
  }
}
