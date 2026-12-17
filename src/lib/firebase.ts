// Firebase app + Realtime Database singleton.
// The config is not a secret — Firebase web configs identify the project;
// access control lives in the RTDB security rules (and our own invite-code
// encryption on top). See database-rules.json for the recommended rules.

import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getDatabase, type Database } from 'firebase/database';

const firebaseConfig = {
  apiKey: 'AIzaSyAoW4dwQDF8f46uo4JNcgoq2WtnOasfomw',
  authDomain: 'ipa-scrabble.firebaseapp.com',
  databaseURL: 'https://ipa-scrabble-default-rtdb.firebaseio.com',
  projectId: 'ipa-scrabble',
  storageBucket: 'ipa-scrabble.firebasestorage.app',
  messagingSenderId: '703528287691',
  appId: '1:703528287691:web:35b32865fa149eaad9ca4e',
};

let app: FirebaseApp | null = null;
let db: Database | null = null;

/** Lazily initialize (client-side only) and return the RTDB handle. */
export function getDb(): Database {
  if (!db) {
    app = getApps().length ? getApp() : initializeApp(firebaseConfig);
    db = getDatabase(app);
  }
  return db;
}
