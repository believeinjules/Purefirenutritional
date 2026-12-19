import { FieldValue, type Firestore } from "firebase-admin/firestore";

/**
 * Decrement product_inventory for a paid order, once.
 *
 * Idempotent: runs in one transaction that first reads orders/{orderId}; it only
 * decrements when that order was created with inventory_pending: true (orders placed
 * after this feature shipped) and has no inventory_decremented_at yet. The flag is
 * written in the same transaction, so Stripe webhook retries never double-decrement.
 * Orders placed before this shipped have no inventory_pending and are never touched.
 *
 * Never throws: inventory problems are logged and must not fail the webhook or the order.
 */

export type OrderInventoryLine = {
  product_id: string | null;
  quantity: number;
  bottles_total?: number | null;
  bundle_contents?: string[] | null;
};

const PRODUCT_ID_RE = /^[a-z0-9][a-z0-9-]{0,99}$/;

/** Bottles sold per product id. Mixed bundles count one bottle of each product inside, per unit. */
export function bottlesByProduct(items: ReadonlyArray<OrderInventoryLine>): Map<string, number> {
  const out = new Map<string, number>();
  const add = (id: string, n: number) => {
    if (!PRODUCT_ID_RE.test(id) || !Number.isFinite(n) || n <= 0) return;
    out.set(id, (out.get(id) ?? 0) + Math.floor(n));
  };
  for (const item of items) {
    const quantity = Number.isInteger(item.quantity) && item.quantity > 0 ? item.quantity : 1;
    if (Array.isArray(item.bundle_contents) && item.bundle_contents.length > 0) {
      for (const id of item.bundle_contents) if (typeof id === "string") add(id, quantity);
      continue;
    }
    if (typeof item.product_id !== "string") continue;
    const bottles =
      typeof item.bottles_total === "number" && Number.isFinite(item.bottles_total) && item.bottles_total > 0
        ? item.bottles_total
        : quantity;
    add(item.product_id, bottles);
  }
  return out;
}

export type DecrementResult =
  | { status: "decremented"; changes: Array<{ productId: string; before: number; after: number }> }
  | { status: "skipped"; reason: "not_pending" | "already_decremented" | "order_missing" }
  | { status: "failed" };

export async function decrementInventoryForOrder(
  db: Firestore,
  orderId: string,
  items: ReadonlyArray<OrderInventoryLine>,
  orderNumber?: string
): Promise<DecrementResult> {
  try {
    const orderRef = db.collection("orders").doc(orderId);
    const inventory = db.collection("product_inventory");
    const history = db.collection("inventory_history");
    const wanted = bottlesByProduct(items);

    return await db.runTransaction(async (tx): Promise<DecrementResult> => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) return { status: "skipped", reason: "order_missing" };
      if (orderSnap.get("inventory_decremented_at")) {
        return { status: "skipped", reason: "already_decremented" };
      }
      if (orderSnap.get("inventory_pending") !== true) {
        return { status: "skipped", reason: "not_pending" };
      }

      // All reads before any writes (Firestore transaction rule).
      const ids = Array.from(wanted.keys());
      const refs = ids.map((id) => inventory.doc(id));
      const snaps = refs.length > 0 ? await Promise.all(refs.map((ref) => tx.get(ref))) : [];

      const changes: Array<{ productId: string; before: number; after: number }> = [];
      snaps.forEach((snap, i) => {
        const productId = ids[i]!;
        if (!snap.exists) {
          console.warn("[inventory] no product_inventory record for " + productId + "; skipped for order " + orderId);
          return;
        }
        const before = snap.get("stockQuantity");
        if (typeof before !== "number" || !Number.isFinite(before)) {
          console.warn("[inventory] product_inventory/" + productId + " has no numeric stockQuantity; skipped for order " + orderId);
          return;
        }
        const after = Math.max(0, before - (wanted.get(productId) ?? 0));
        tx.update(refs[i]!, { stockQuantity: after, lastUpdatedAt: FieldValue.serverTimestamp() });
        tx.set(history.doc(), {
          productId,
          changeType: "sale",
          quantityChange: after - before,
          quantityBefore: before,
          quantityAfter: after,
          notes: "Order " + (orderNumber || orderId),
          adminUser: null,
          createdAt: FieldValue.serverTimestamp(),
        });
        changes.push({ productId, before, after });
      });

      tx.update(orderRef, { inventory_decremented_at: new Date().toISOString() });
      return { status: "decremented", changes };
    });
  } catch (err) {
    console.error(
      "[inventory] decrement failed for order " + orderId + ":",
      err instanceof Error ? err.message : String(err)
    );
    return { status: "failed" };
  }
}
