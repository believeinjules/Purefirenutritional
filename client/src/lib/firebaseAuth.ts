import type { Auth } from "firebase/auth";
import app, { isFirebaseConfigured } from "./firebase";

let auth: Auth | null = null;
let pending: Promise<Auth | null> | null = null;

const AUTH_USER_KEY = /^firebase:authUser:/;

export function getAuthInstance(): Auth | null {
  return auth;
}

/**
 * Paths that must have Auth initialized immediately (login, account,
 * checkout, admin). Marketing pages skip this when no session is stored.
 */
export function pathNeedsAuth(pathname: string): boolean {
  const path = (pathname || "/").split("?")[0].split("#")[0].replace(/\/+$/, "") || "/";
  return (
    path === "/login" ||
    path === "/signup" ||
    path === "/dashboard" ||
    path === "/orders" ||
    path === "/checkout" ||
    path === "/checkout/success" ||
    path === "/auth/action" ||
    path === "/admin" ||
    path.startsWith("/admin/")
  );
}

/** Sync, cheap check (legacy localStorage persistence). */
export function hasLocalStorageAuthUser(): boolean {
  if (typeof localStorage === "undefined") return false;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !AUTH_USER_KEY.test(key)) continue;
      const raw = localStorage.getItem(key);
      if (!raw || raw === "null") continue;
      const parsed = JSON.parse(raw);
      if (parsed && (parsed.uid || parsed.id)) return true;
    }
  } catch {
    // Ignore quota / private-mode errors.
  }
  return false;
}

/**
 * Firebase Auth's current persistence is IndexedDB (`firebaseLocalStorageDb`).
 * Times out quickly so marketing pages are never blocked on it.
 */
export function hasIndexedDBAuthUser(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") {
      resolve(false);
      return;
    }
    let settled = false;
    const done = (value: boolean) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const timer = window.setTimeout(() => done(false), 400);
    try {
      const req = indexedDB.open("firebaseLocalStorageDb");
      req.onerror = () => {
        window.clearTimeout(timer);
        done(false);
      };
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("firebaseLocalStorage")) {
          db.close();
          window.clearTimeout(timer);
          done(false);
          return;
        }
        const tx = db.transaction("firebaseLocalStorage", "readonly");
        const store = tx.objectStore("firebaseLocalStorage");
        const all = store.getAll();
        all.onsuccess = () => {
          window.clearTimeout(timer);
          const rows = all.result ?? [];
          const found = rows.some((row: { fbase_key?: string; key?: string; value?: { uid?: string; id?: string } }) => {
            const id = row?.fbase_key || row?.key || "";
            const value = row?.value;
            return AUTH_USER_KEY.test(id) && !!(value && (value.uid || value.id));
          });
          db.close();
          done(found);
        };
        all.onerror = () => {
          window.clearTimeout(timer);
          db.close();
          done(false);
        };
      };
    } catch {
      window.clearTimeout(timer);
      done(false);
    }
  });
}

/**
 * Load firebase/auth and call getAuth only when needed. Does nothing on
 * logged-out marketing pages, so the Auth iframe is not created there.
 */
export async function initFirebaseAuth(): Promise<Auth | null> {
  if (auth) return auth;
  if (!isFirebaseConfigured() || !app) return null;
  const firebaseApp = app;
  if (!pending) {
    pending = import("firebase/auth").then(({ getAuth }) => {
      auth = getAuth(firebaseApp);
      return auth;
    });
  }
  return pending;
}
