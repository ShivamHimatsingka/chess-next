// Firebase web config. Fill this in to enable Google sign-in, cloud-synced progress and online play
// on static hosting (GitHub Pages). See FIREBASE_SETUP.md for the 5-minute setup.
//
// These values are NOT secrets: they identify your project in the browser. Access is controlled by the
// Firestore security rules in firestore.rules and by the "authorized domains" list in Firebase Auth.
export const firebaseConfig = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: '',
};

export const firebaseConfigured = () => Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.authDomain);
