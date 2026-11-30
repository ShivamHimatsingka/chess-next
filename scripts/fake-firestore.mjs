// In-memory fake of the Firestore API subset used by the app (documents, queries, listeners,
// transactions with optimistic-concurrency retries, write batches). For tests only.
export const store = new Map();      // path -> data
const versions = new Map();   // path -> number
const listeners = new Set();
const clone = value => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const DELETE = Symbol('deleteField');
let autoId = 0;

export const fake = {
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
  async getDocs(q) { const docs = runQuery(q.type === 'collection' ? { coll: q, constraints: [] } : q); return { docs, empty: !docs.length }; },
  onSnapshot(target, cb) {
    const listener = { target, cb, last: new Map() };
    listeners.add(listener);
    queueMicrotask(() => fire(listener));
    return () => listeners.delete(listener);
  },
  writeBatch() {
    const ops = [];
    return {
      set(ref, data) { ops.push(['set', ref, data]); return this; },
      update(ref, patch) { ops.push(['update', ref, patch]); return this; },
      delete(ref) { ops.push(['delete', ref]); return this; },
      async commit() { for (const [kind, ref, data] of ops) { if (kind === 'set') write(ref.path, clone(data)); else if (kind === 'update') applyUpdate(ref.path, data); else write(ref.path, undefined); } },
    };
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
export function applyUpdate(path, patch) {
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

