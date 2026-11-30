// Firebase web config. Fill this in to enable Google sign-in, cloud-synced progress and online play
// on static hosting (GitHub Pages). See FIREBASE_SETUP.md for the 5-minute setup.
//
// These values are NOT secrets: they identify your project in the browser. Access is controlled by the
// Firestore security rules in firestore.rules and by the "authorized domains" list in Firebase Auth.
export const firebaseConfig = {
  apiKey: "AIzaSyDbbR6ZN9iTmfferX6WcTn889a7dCdbCUU",
  authDomain: "chess-next-36b75.firebaseapp.com",
  projectId: "chess-next-36b75",
  storageBucket: "chess-next-36b75.firebasestorage.app",
  messagingSenderId: "720770211636",
  appId: "1:720770211636:web:83fd464ad6b88cf3ff0f61",
};

export const firebaseConfigured = () => Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.authDomain);
