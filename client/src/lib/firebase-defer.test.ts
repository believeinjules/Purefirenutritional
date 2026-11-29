/** @vitest-environment jsdom */
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  hasLocalStorageAuthUser,
  pathNeedsAuth,
} from "./firebaseAuth";

const root = path.resolve(__dirname, "../../..");

function read(rel: string) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

describe("firebase module split", () => {
  it("does not import Auth or Storage in the global firebase module", () => {
    const src = read("client/src/lib/firebase.ts");
    expect(src).not.toMatch(/from ["']firebase\/auth["']/);
    expect(src).not.toMatch(/from ["']firebase\/storage["']/);
    expect(src).not.toContain("getAuth");
    expect(src).not.toContain("getStorage");
    expect(src).toContain("getFirestore");
    expect(src).toContain("export const db");
  });

  it("loads Storage only in the admin product manager", () => {
    const manager = read("client/src/pages/admin/ProductManager.tsx");
    expect(manager).toContain('from "firebase/storage"');
    expect(manager).toContain("getStorage");
    expect(manager).not.toMatch(/import \{[^}]*storage[^}]*\} from ["']@\/lib\/firebase["']/);
  });

  it("defers getAuth behind initFirebaseAuth (dynamic import)", () => {
    const auth = read("client/src/lib/firebaseAuth.ts");
    expect(auth).toContain('import("firebase/auth")');
    expect(auth).not.toMatch(/^import \{[^}]*getAuth/m);
    const ctx = read("client/src/contexts/AuthContext.tsx");
    expect(ctx).toContain("initFirebaseAuth");
    expect(ctx).toContain("pathNeedsAuth");
    expect(ctx).toContain("hasIndexedDBAuthUser");
    expect(ctx).not.toMatch(/import \{ auth[, ]/);
  });
});

describe("pathNeedsAuth", () => {
  it("is true for login, account, checkout, and admin, false for marketing pages", () => {
    for (const p of ["/login", "/signup", "/dashboard", "/orders", "/checkout", "/checkout/success", "/auth/action", "/admin", "/admin/products"]) {
      expect(pathNeedsAuth(p), p).toBe(true);
    }
    for (const p of ["/", "/products", "/products/cerluten", "/about", "/faq", "/learn", "/cart"]) {
      expect(pathNeedsAuth(p), p).toBe(false);
    }
  });
});

describe("hasLocalStorageAuthUser", () => {
  afterEach(() => {
    localStorage.clear();
  });

  it("is false when nothing is stored, true for a firebase authUser record", () => {
    expect(hasLocalStorageAuthUser()).toBe(false);
    localStorage.setItem("unrelated", '{"uid":"x"}');
    expect(hasLocalStorageAuthUser()).toBe(false);
    localStorage.setItem("firebase:authUser:testkey:[DEFAULT]", JSON.stringify({ uid: "abc", email: "a@b.c" }));
    expect(hasLocalStorageAuthUser()).toBe(true);
  });
});
