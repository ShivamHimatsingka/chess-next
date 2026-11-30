// Firebase backend: Google sign-in, per-user cloud data, ratings, leaderboard.
// Loads the Firebase web SDK straight from Google's CDN (no build step). See FIREBASE_SETUP.md.
const SDK = 'https://www.gstatic.com/firebasejs/10.14.1';

const AUTH_ERRORS = {
  'auth/invalid-credential': 'Wrong email or password.', 'auth/wrong-password': 'Wrong email or password.', 'auth/user-not-found': 'Wrong email or password.',
  'auth/email-already-in-use': 'An account with that email already exists. Try signing in.', 'auth/weak-password': 'Password must be at least 6 characters.',
  'auth/invalid-email': 'That email address does not look right.', 'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/operation-not-allowed': 'Email sign-in is not enabled for this site yet (Firebase → Authentication → Sign-in method → Email/Password).',
  'auth/network-request-failed': 'Network problem. Check your connection.',
};
const friendlyAuthError = error => AUTH_ERRORS[error.code] || error.message || 'Sign-in failed.';

const sanitizeUsername = (raw, fallback) => {
  const base = String(raw || '').normalize('NFKD').replace(/[^\w ]/g, '').trim().replace(/\s+/g, '_').slice(0, 20);
  return base.length >= 3 ? base : `${fallback}`;
};

export async function createFirebaseBackend(config) {
  const [appMod, authMod, fs] = await Promise.all([
    import(`${SDK}/firebase-app.js`),
    import(`${SDK}/firebase-auth.js`),
    import(`${SDK}/firebase-firestore.js`),
  ]);
  const app = appMod.initializeApp(config);
  const auth = authMod.getAuth(app);
  const db = fs.getFirestore(app);
  await auth.authStateReady();

  const userRef = uid => fs.doc(db, 'users', uid);
  const dataRef = uid => fs.doc(db, 'users', uid, 'private', 'data');

  /** Create the public profile on first sign-in; return it as the app's user object. */
  async function ensureProfile(user) {
    const ref = userRef(user.uid), snap = await fs.getDoc(ref);
    if (!snap.exists()) {
      const username = sanitizeUsername(user.displayName, `Player${user.uid.slice(0, 4)}`);
      await fs.setDoc(ref, { username, photoURL: user.photoURL || null, created: Date.now(), ratings: {} });
      return toUser(user.uid, { username, photoURL: user.photoURL, created: Date.now(), ratings: {} });
    }
    return toUser(user.uid, snap.data());
  }

  const toUser = (id, data) => ({ id, username: data.username, photo: data.photoURL || null, joined: data.created, ratings: data.ratings || {} });

  const backend = {
    kind: 'firebase',
    features: { password: false, google: true, email: true, online: true, username: true, social: true },
    ctx: { app, auth, db, fs },

    async me() {
      const user = auth.currentUser;
      return user ? ensureProfile(user) : null;
    },

    async signInGoogle() {
      try {
        const result = await authMod.signInWithPopup(auth, new authMod.GoogleAuthProvider());
        return ensureProfile(result.user);
      } catch (error) {
        if (error.code === 'auth/popup-blocked') throw new Error('Your browser blocked the sign-in window. Allow pop-ups for this site and try again.');
        if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request') throw new Error('Sign-in was cancelled.');
        if (error.code === 'auth/unauthorized-domain') throw new Error('This website address is not authorized in Firebase. Add it under Authentication → Settings → Authorized domains.');
        throw new Error(error.message || 'Sign-in failed.');
      }
    },

    /** Email + password accounts (enable the Email/Password provider in Firebase Authentication). */
    async registerEmail(email, password, username) {
      const clean = String(username || '').trim();
      if (!/^[A-Za-z0-9_]{3,20}$/.test(clean)) throw new Error('Username must be 3–20 letters, numbers or underscores.');
      try {
        const result = await authMod.createUserWithEmailAndPassword(auth, email, password);
        await fs.setDoc(userRef(result.user.uid), { username: clean, photoURL: null, created: Date.now(), ratings: {} });
        return toUser(result.user.uid, { username: clean, created: Date.now(), ratings: {} });
      } catch (error) { throw new Error(friendlyAuthError(error)); }
    },

    async signInEmail(email, password) {
      try {
        const result = await authMod.signInWithEmailAndPassword(auth, email, password);
        return ensureProfile(result.user);
      } catch (error) { throw new Error(friendlyAuthError(error)); }
    },

    async resetPassword(email) {
      try { await authMod.sendPasswordResetEmail(auth, email); } catch (error) { throw new Error(friendlyAuthError(error)); }
    },

    /** How the current user signed in: 'google' | 'password'. */
    authMethod() { return auth.currentUser?.providerData?.[0]?.providerId === 'password' ? 'password' : 'google'; },
    userEmail() { return auth.currentUser?.email || null; },

    async logout() { await authMod.signOut(auth); },

    async loadBlob() {
      const user = auth.currentUser;
      if (!user) return null;
      const snap = await fs.getDoc(dataRef(user.uid));
      if (!snap.exists()) return null;
      try { return JSON.parse(snap.data().json); } catch { return null; }
    },

    async saveBlob(blob) {
      const user = auth.currentUser;
      if (!user) return;
      let json = JSON.stringify(blob);
      // Firestore documents are limited to 1 MiB: drop the oldest games if we ever get close.
      while (json.length > 900_000 && blob.games?.length) { blob = { ...blob, games: blob.games.slice(0, Math.floor(blob.games.length * 0.8)) }; json = JSON.stringify(blob); }
      await fs.setDoc(dataRef(user.uid), { json, updated: Date.now() });
    },

    async setUsername(name) {
      const user = auth.currentUser;
      const clean = String(name || '').trim();
      if (!/^[A-Za-z0-9_]{3,20}$/.test(clean)) throw new Error('Username must be 3–20 letters, numbers or underscores.');
      await fs.updateDoc(userRef(user.uid), { username: clean });
      return { username: clean };
    },

    async deleteAccount(password) {
      const user = auth.currentUser;
      try {
        if (backend.authMethod() === 'password') await authMod.reauthenticateWithCredential(user, authMod.EmailAuthProvider.credential(user.email, password || ''));
        else await authMod.reauthenticateWithPopup(user, new authMod.GoogleAuthProvider());
      } catch { throw new Error(backend.authMethod() === 'password' ? 'That password is not correct.' : 'Please confirm with Google to delete your account.'); }
      await fs.deleteDoc(dataRef(user.uid)).catch(() => {});
      await fs.deleteDoc(userRef(user.uid)).catch(() => {});
      await authMod.deleteUser(user);
    },

    async profile(id) {
      const snap = await fs.getDoc(userRef(id));
      if (!snap.exists()) throw new Error('No such player');
      const data = snap.data();
      const ratings = { bullet: { value: 800, games: 0 }, blitz: { value: 800, games: 0 }, rapid: { value: 800, games: 0 }, ...(data.ratings || {}) };
      return { user: { username: data.username, joined: data.created, ratings }, games: null };
    },

    async leaderboard(category) {
      const snap = await fs.getDocs(fs.query(fs.collection(db, 'users'), fs.orderBy(`ratings.${category}.value`, 'desc'), fs.limit(25)));
      return snap.docs.map(doc => ({ id: doc.id, username: doc.data().username, rating: doc.data().ratings?.[category]?.value, games: doc.data().ratings?.[category]?.games || 0 })).filter(row => row.games > 0);
    },
  };

  return backend;
}
