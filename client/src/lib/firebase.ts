import { initializeApp, getApps } from "firebase/app";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

// Only initialize if we have a valid config (skip during SSR/prerender)
const hasConfig = !!firebaseConfig.apiKey;
const app = hasConfig
  ? getApps().length === 0
    ? initializeApp(firebaseConfig)
    : getApps()[0]
  : null;

/** Firestore stays here so shop, PDP, and cart price refresh are unchanged. */
export const db = app ? getFirestore(app) : (null as any);

export function isFirebaseConfigured(): boolean {
  return hasConfig && app !== null;
}

export function getFirebaseApp() {
  return app;
}

export default app;
