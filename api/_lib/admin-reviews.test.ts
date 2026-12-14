import { describe, expect, it } from "vitest";
import {
  assertApprovable,
  validateReviewId,
  validateReviewInput,
  validateReviewPatch,
} from "./admin-reviews";

const base = {
  productId: "bonomarlot",
  firstName: "Jane",
  lastInitial: "d",
  date: "2026-09-30",
  text: "Easy to take and arrived quickly.",
  rating: 5,
};

describe("admin review validation", () => {
  it("creates unapproved reviews by default and normalises fields", () => {
    expect(validateReviewInput(base)).toEqual({
      ...base,
      lastInitial: "D",
      verified: false,
      approved: false,
      permission: false,
      status: "pending",
      source: "admin",
    });
  });

  it("rejects bad fields", () => {
    expect(() => validateReviewInput({ ...base, rating: 6 })).toThrow(/1–5/);
    expect(() => validateReviewInput({ ...base, lastInitial: "Doe" })).toThrow(/one letter/);
    expect(() => validateReviewInput({ ...base, date: "2026-02-30" })).toThrow(/real date/);
    expect(() => validateReviewInput({ ...base, date: "30/09/2026" })).toThrow(/YYYY-MM-DD/);
    expect(() => validateReviewInput({ ...base, productId: "Bad Id" })).toThrow(/product id/);
    expect(() => validateReviewInput({ ...base, approved: "yes" })).toThrow(/true or false/);
    expect(() => validateReviewId("../x")).toThrow();
  });

  it("refuses approval without permission", () => {
    expect(() => validateReviewInput({ ...base, approved: true })).toThrow(/permission/);
    expect(validateReviewInput({ ...base, approved: true, permission: true }).approved).toBe(true);
  });

  it("refuses approval of health claims (cured / treated / fixed)", () => {
    for (const text of ["It cured my insomnia", "This treated my joints", "Fixed my thyroid", "I'm off my meds now"]) {
      expect(() => validateReviewInput({ ...base, text, approved: true, permission: true })).toThrow(/health claim/);
      // can still be stored unapproved for follow-up
      expect(validateReviewInput({ ...base, text }).approved).toBe(false);
    }
  });

  it("patch validates only provided fields; approval checked on the merged doc", () => {
    expect(validateReviewPatch({ approved: true })).toEqual({ approved: true, status: "approved" });
    expect(validateReviewPatch({ status: "rejected" })).toEqual({ status: "rejected", approved: false });
    expect(validateReviewPatch({ status: "approved" })).toEqual({ status: "approved", approved: true });
    expect(() => validateReviewPatch({ status: "live" })).toThrow(/status/);
    expect(validateReviewInput({ ...base, lastInitial: "" }).lastInitial).toBe("");
    expect(() => validateReviewPatch({})).toThrow(/Nothing/);
    const stored = { ...validateReviewInput({ ...base, permission: true }) };
    expect(() => assertApprovable({ ...stored, approved: true })).not.toThrow();
    expect(() => assertApprovable({ ...stored, approved: true, text: "It cured me" })).toThrow(/health claim/);
  });
});

import { itemMatchesProduct, orderConfirmsPurchase } from "./admin-reviews";
describe("verified buyer order match", () => {
  const order = { customer_email: "Jane@Example.com", payment_status: "paid", status: "processing", items: [{ product_id: "endoluten-n20" }] };
  it("matches paid order with the product (incl. size variant) by email", () => {
    expect(orderConfirmsPurchase(order, "jane@example.com", "endoluten")).toBe(true);
    expect(itemMatchesProduct("endoluten", "endoluten")).toBe(true);
  });
  it("rejects other emails, products, unpaid or refunded orders", () => {
    expect(orderConfirmsPurchase(order, "x@example.com", "endoluten")).toBe(false);
    expect(orderConfirmsPurchase(order, "jane@example.com", "cartalax")).toBe(false);
    expect(orderConfirmsPurchase({ ...order, payment_status: "unpaid" }, "jane@example.com", "endoluten")).toBe(false);
    expect(orderConfirmsPurchase({ ...order, status: "refunded" }, "jane@example.com", "endoluten")).toBe(false);
    expect(orderConfirmsPurchase(order, "", "endoluten")).toBe(false);
    expect(itemMatchesProduct("endoluten-forte", "endoluten")).toBe(false);
  });
});

describe("admin review tag", async () => {
  const { validateReviewPatch } = await import("./admin-reviews.js");
  it("accepts the two tags and clearing, rejects anything else", () => {
    expect(validateReviewPatch({ tag: "purchased-through-julia" })).toEqual({ tag: "purchased-through-julia" });
    expect(validateReviewPatch({ tag: "verified-buyer" })).toEqual({ tag: "verified-buyer" });
    expect(validateReviewPatch({ tag: null })).toEqual({ tag: null });
    expect(() => validateReviewPatch({ tag: "best-ever" })).toThrow();
  });
});

describe("admin review: stars-only and bulk import", async () => {
  const { prepareReviewImport, importReviewId, validateReviewInput: validate } = await import("./admin-reviews.js");
  const known = (id: string) => ["cerluten", "endoluten"].includes(id);
  const row = { productId: "endoluten", firstName: "Jane", lastInitial: "D", date: "2026-12-14", rating: 5, text: "Easy to take." };

  it("allows a review with no text (stars only)", () => {
    expect(validate({ ...row, text: "" }).text).toBe("");
    expect(validate({ ...row, text: undefined }).text).toBe("");
    expect(() => validate({ ...row, rating: 0, text: "" })).toThrow(/1–5/);
  });

  it("stores the text as sent (trimmed only) and publishes only with permission", () => {
    const text = "  It's amazing what a difference it makes.  ";
    const out = prepareReviewImport({ reviews: [{ ...row, text }], permission: true, publish: true, verified: false }, known);
    expect(out.rejected).toEqual([]);
    expect(out.accepted[0]!.doc).toMatchObject({
      text: "It's amazing what a difference it makes.",
      approved: true,
      status: "approved",
      permission: true,
      verified: false,
      source: "admin-import",
    });
    expect(() => prepareReviewImport({ reviews: [row], publish: true }, known)).toThrow(/permission/);
    const saved = prepareReviewImport({ reviews: [row] }, known).accepted[0]!.doc;
    expect(saved).toMatchObject({ approved: false, status: "pending", permission: false });
  });

  it("does not block a review Julia chooses to publish when no health-claim word is in it", () => {
    const text = "14 days helped with my skin issues and I loved it.";
    const out = prepareReviewImport({ reviews: [{ ...row, text }], permission: true, publish: true }, known);
    expect(out.rejected).toEqual([]);
    expect(out.accepted[0]!.doc.approved).toBe(true);
  });

  it("leaves out health-claim wording, unknown products, bad rows and repeated rows", () => {
    const out = prepareReviewImport(
      {
        reviews: [
          { ...row, text: "It cured my insomnia" },
          { ...row, productId: "nope" },
          { ...row, rating: 9 },
          row,
          row,
        ],
        permission: true,
        publish: true,
      },
      known,
    );
    expect(out.accepted).toHaveLength(1);
    expect(out.rejected.map((r) => r.index)).toEqual([0, 1, 2, 4]);
    expect(out.rejected[0]!.error).toMatch(/health-claim/);
    expect(out.rejected[1]!.error).toMatch(/Unknown product/);
  });

  it("gives the same id to the same review so a re-paste is a duplicate", () => {
    expect(importReviewId({ ...row, lastInitial: "D" })).toBe(importReviewId({ ...row }));
    expect(importReviewId(row)).not.toBe(importReviewId({ ...row, text: "Different" }));
    expect(importReviewId(row)).toMatch(/^imp-[0-9a-f]{32}$/);
  });

  it("rejects an empty or oversized batch", () => {
    expect(() => prepareReviewImport({ reviews: [] }, known)).toThrow();
    expect(() => prepareReviewImport({ reviews: Array(101).fill(row) }, known)).toThrow(/at most/);
  });
});

