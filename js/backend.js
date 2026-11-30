// Chooses where accounts and online games live:
//   firebase – Google sign-in + Firestore (static hosting such as GitHub Pages); needs js/firebase-config.js filled in
//   node     – the bundled Node server (`node serve.mjs`)
//   none     – no backend: guest mode only (everything else still works)
import { firebaseConfig, firebaseConfigured } from './firebase-config.js';
import { nodeBackend, nodeServerAvailable } from './backends/node.js';

const NONE = {
  kind: 'none',
  features: { password: false, google: false, online: false, username: false },
  async me() { return null; },
  async loadBlob() { return null; },
  async saveBlob() {},
  async logout() {},
  async profile() { throw new Error('Accounts are not configured on this site.'); },
  async leaderboard() { return []; },
};

export const backend = { ...NONE };

/** Resolve the backend once at startup. */
export async function initBackend() {
  let chosen = NONE;
  if (firebaseConfigured()) {
    try {
      const { createFirebaseBackend } = await import('./backends/firebase.js');
      chosen = await createFirebaseBackend(firebaseConfig);
    } catch (error) {
      console.warn('Firebase unavailable, falling back to guest mode:', error);
    }
  }
  if (chosen === NONE && (await nodeServerAvailable())) chosen = nodeBackend;
  Object.assign(backend, NONE, chosen);
  return backend;
}
