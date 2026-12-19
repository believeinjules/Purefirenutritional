import { beforeEach, describe, expect, it, vi } from "vitest";

type Doc = Record<string, unknown>;
const store = new Map<string, Doc>();
let failTransactions = false;

function applyPatch(existing: Doc, patch: Doc): Doc {
  const out = { ...existing };
  for (const [k, v] of Object.entries(patch)) {
    out[k] = v && typeof v === "object" && "__inc" in (v as object) ? ((out[k] as number) || 0) + (v as { __inc: number }).__inc : v;
  }
  return out;
}
let autoId = 0;
const fakeDb = {
  collection: (c: string) => ({
    doc: (id?: string) => ({ path: c + "/" + (id ?? "auto_" + ++autoId) }),
  }),
  runTransaction: async (fn: (tx: unknown) => Promise<unknown>) => {
    if (failTransactions) throw new Error("firestore unavailable");
    const writes: Array<() => void> = [];
    const tx = {
      get: async (ref: { path: string }) => {
        const data = store.get(ref.path);
        return { exists: !!data, data: () => data, get: (k: string) => data?.[k] };
      },
      set: (ref: { path: string }, data: Doc) => writes.push(() => store.set(ref.path, data)),
      update: (ref: { path: string }, data: Doc) =>
        writes.push(() => {
          const cur = store.get(ref.path);
          if (!cur) throw new Error("no doc " + ref.path);
          store.set(ref.path, applyPatch(cur, data));
        }),
    };
    const result = await fn(tx);
    writes.forEach((w) => w());
    return result;
  },
};

vi.mock("firebase-admin/firestore", () => ({
  FieldValue: { increment: (n: number) => ({ __inc: n }), serverTimestamp: () => "ts" },
}));

import { bottlesByProduct, decrementInventoryForOrder } from "./order-inventory.js";
import type { Firestore } from "firebase-admin/firestore";

const db = fakeDb as unknown as Firestore;
const history = () => [...store.entries()].filter(([p]) => p.startsWith("inventory_history/")).map(([, d]) => d);
const stock = (id: string) => store.get("product_inventory/" + id)?.stockQuantity;

beforeEach(() => {
  store.clear();
  failTransactions = false;
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("bottlesByProduct", () => {
  it("counts bottles_total for bundle lines and quantity for singles", () => {
    const m = bottlesByProduct([
      { product_id: "cerluten", quantity: 2, bottles_total: 2 },
      { product_id: "prime-peptide-brain", quantity: 2, bottles_total: 6 },
    ]);
    expect(m.get("cerluten")).toBe(2);
    expect(m.get("prime-peptide-brain")).toBe(6);
  });
  it("counts each product inside a mixed bundle", () => {
    const m = bottlesByProduct([
      { product_id: "bundle:joints-protect", quantity: 2, bottles_total: 4, bundle_contents: ["prime-peptide-joints", "prime-peptide-protect"] },
    ]);
    expect(m.get("prime-peptide-joints")).toBe(2);
    expect(m.get("prime-peptide-protect")).toBe(2);
    expect(m.has("bundle:joints-protect")).toBe(false);
  });
});

describe("decrementInventoryForOrder", () => {
  it("decrements stock by bottles sold and writes a sale history entry", async () => {
    store.set("orders/cs_1", { inventory_pending: true });
    store.set("product_inventory/cerluten", { stockQuantity: 10 });
    const r = await decrementInventoryForOrder(db, "cs_1", [{ product_id: "cerluten", quantity: 3, bottles_total: 3 }], "ORD-1");
    expect(r.status).toBe("decremented");
    expect(stock("cerluten")).toBe(7);
    expect(history()).toHaveLength(1);
    expect(history()[0]).toMatchObject({ productId: "cerluten", changeType: "sale", quantityChange: -3, quantityBefore: 10, quantityAfter: 7 });
    expect(store.get("orders/cs_1")!.inventory_decremented_at).toBeTruthy();
  });

  it("decrements a multi-bottle bundle by the bottle count, not the line quantity", async () => {
    store.set("orders/cs_2", { inventory_pending: true });
    store.set("product_inventory/prime-peptide-brain", { stockQuantity: 20 });
    await decrementInventoryForOrder(db, "cs_2", [{ product_id: "prime-peptide-brain", quantity: 1, bottles_total: 3 }]);
    expect(stock("prime-peptide-brain")).toBe(17);
  });

  it("webhook retry: a second delivery does not decrement again", async () => {
    store.set("orders/cs_3", { inventory_pending: true });
    store.set("product_inventory/cerluten", { stockQuantity: 10 });
    const items = [{ product_id: "cerluten", quantity: 2, bottles_total: 2 }];
    await decrementInventoryForOrder(db, "cs_3", items);
    const again = await decrementInventoryForOrder(db, "cs_3", items);
    expect(again).toEqual({ status: "skipped", reason: "already_decremented" });
    expect(stock("cerluten")).toBe(8);
    expect(history()).toHaveLength(1);
  });

  it("clamps stock at 0", async () => {
    store.set("orders/cs_4", { inventory_pending: true });
    store.set("product_inventory/cerluten", { stockQuantity: 1 });
    await decrementInventoryForOrder(db, "cs_4", [{ product_id: "cerluten", quantity: 5, bottles_total: 5 }]);
    expect(stock("cerluten")).toBe(0);
  });

  it("missing or uninitialized inventory records are skipped without failing", async () => {
    store.set("orders/cs_5", { inventory_pending: true });
    store.set("product_inventory/vladonix", { stockQuantity: "lots" });
    store.set("product_inventory/endoluten", { stockQuantity: 4 });
    const r = await decrementInventoryForOrder(db, "cs_5", [
      { product_id: "cerluten", quantity: 1, bottles_total: 1 },
      { product_id: "vladonix", quantity: 1, bottles_total: 1 },
      { product_id: "endoluten", quantity: 1, bottles_total: 1 },
    ]);
    expect(r.status).toBe("decremented");
    expect(store.has("product_inventory/cerluten")).toBe(false);
    expect(stock("vladonix")).toBe("lots");
    expect(stock("endoluten")).toBe(3);
  });

  it("orders placed before this feature (no inventory_pending) are never decremented", async () => {
    store.set("orders/cs_old", {});
    store.set("product_inventory/cerluten", { stockQuantity: 10 });
    const r = await decrementInventoryForOrder(db, "cs_old", [{ product_id: "cerluten", quantity: 1 }]);
    expect(r).toEqual({ status: "skipped", reason: "not_pending" });
    expect(stock("cerluten")).toBe(10);
  });

  it("never throws when Firestore fails", async () => {
    failTransactions = true;
    const r = await decrementInventoryForOrder(db, "cs_6", [{ product_id: "cerluten", quantity: 1 }]);
    expect(r).toEqual({ status: "failed" });
  });
});
