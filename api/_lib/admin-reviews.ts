/**
 * Validation for admin review writes (/api/admin/reviews).
 * Pure — no Firebase imports — so it is unit-testable.
 *
 * Approval guard: a review cannot be saved as approved when the customer has
 * not given permission, or when its text makes a health claim
 * (cured / treated / fixed … — see shared/reviews.ts hasHealthClaim).
 */
import { createHash } from "node:crypto";
import { REVIEW_TAGS, hasHealthClaim, type ReviewDoc, type ReviewStatus, type ReviewTag } from "../../shared/reviews.js";

export class ReviewValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReviewValidationError";
  }
}

function fail(message: string): never {
  throw new ReviewValidationError(message);
}

const PRODUCT_ID_RE = /^[a-z0-9][a-z0-9-]{0,99}$/;
const REVIEW_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export const REVIEW_TEXT_MAX = 2000;

export function validateReviewId(id: unknown): string {
  if (typeof id !== "string" || !REVIEW_ID_RE.test(id)) fail("Invalid review id");
  return id;
}

function productId(v: unknown): string {
  if (typeof v !== "string" || !PRODUCT_ID_RE.test(v)) fail("productId must be a product id");
  return v;
}

function firstName(v: unknown): string {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s || s.length > 40) fail("First name is required (max 40 characters)");
  if (/\s/.test(s) && s.split(/\s+/).length > 2) fail("Use the first name only");
  return s;
}

function lastInitial(v: unknown): string {
  const s = typeof v === "string" ? v.trim().replace(/\.$/, "") : "";
  // Customer-form submissions may give a first name only.
  if (s === "") return "";
  if (!/^[A-Za-z\u00C0-\u024F]$/.test(s)) fail("Last initial must be one letter");
  return s.toUpperCase();
}

function date(v: unknown): string {
  const s = typeof v === "string" ? v.trim() : "";
  const m = DATE_RE.exec(s);
  if (!m) fail("Date must be YYYY-MM-DD");
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) fail("Date must be a real date");
  return s;
}

/** Optional: an empty string is a star-only review (rating, name and date, no words). */
function text(v: unknown): string {
  const s = typeof v === "string" ? v.trim() : "";
  if (s.length > REVIEW_TEXT_MAX) fail(`Review text is too long (max ${REVIEW_TEXT_MAX})`);
  return s;
}

function rating(v: unknown): number {
  const n = typeof v === "string" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > 5) fail("Rating must be 1–5");
  return n;
}

const STATUSES = ["pending", "approved", "rejected"] as const;

function status(v: unknown): ReviewStatus {
  if (typeof v !== "string" || !(STATUSES as readonly string[]).includes(v)) fail("status must be pending, approved or rejected");
  return v as ReviewStatus;
}

/** Optional public tag: null/"" clears it. */
function tag(v: unknown): ReviewTag | null {
  if (v === null || v === "") return null;
  if (typeof v !== "string" || !(REVIEW_TAGS as readonly string[]).includes(v)) fail("tag must be purchased-through-julia, verified-buyer or empty");
  return v as ReviewTag;
}

function bool(v: unknown, field: string): boolean {
  if (typeof v !== "boolean") fail(`${field} must be true or false`);
  return v;
}

/** Throws when the (merged) review may not be approved. */
export function assertApprovable(r: Pick<ReviewDoc, "approved" | "permission" | "text">): void {
  if (!r.approved) return;
  if (r.permission !== true) fail("Cannot approve: the customer has not given permission to publish");
  if (hasHealthClaim(r.text)) {
    fail("Cannot approve: the review makes a health claim (e.g. cured, treated, fixed). Ask the customer to rephrase.");
  }
}

/** Full review for POST. approved/verified/permission default to false. */
export function validateReviewInput(body: unknown): ReviewDoc {
  if (!body || typeof body !== "object") fail("Body must be an object");
  const b = body as Record<string, unknown>;
  const doc: ReviewDoc = {
    productId: productId(b.productId),
    firstName: firstName(b.firstName),
    lastInitial: lastInitial(b.lastInitial),
    date: date(b.date),
    text: text(b.text),
    rating: rating(b.rating),
    verified: b.verified === undefined ? false : bool(b.verified, "verified"),
    approved: b.approved === undefined ? false : bool(b.approved, "approved"),
    permission: b.permission === undefined ? false : bool(b.permission, "permission"),
  };
  doc.status = doc.approved ? "approved" : "pending";
  doc.source = "admin";
  assertApprovable(doc);
  return doc;
}

/** Partial update for PATCH. Call assertApprovable on the merged doc afterwards. */
export function validateReviewPatch(body: unknown): Partial<ReviewDoc> {
  if (!body || typeof body !== "object") fail("Body must be an object");
  const b = body as Record<string, unknown>;
  const out: Partial<ReviewDoc> = {};
  if ("productId" in b) out.productId = productId(b.productId);
  if ("firstName" in b) out.firstName = firstName(b.firstName);
  if ("lastInitial" in b) out.lastInitial = lastInitial(b.lastInitial);
  if ("date" in b) out.date = date(b.date);
  if ("text" in b) out.text = text(b.text);
  if ("rating" in b) out.rating = rating(b.rating);
  if ("verified" in b) out.verified = bool(b.verified, "verified");
  if ("approved" in b) out.approved = bool(b.approved, "approved");
  if ("permission" in b) out.permission = bool(b.permission, "permission");
  if ("tag" in b) out.tag = tag(b.tag);
  if ("status" in b) {
    out.status = status(b.status);
    // Keep the public `approved` flag in step with the moderation state.
    if (!("approved" in b)) out.approved = out.status === "approved";
  } else if ("approved" in b) {
    out.status = out.approved ? "approved" : "pending";
  }
  if (Object.keys(out).length === 0) fail("Nothing to update");
  return out;
}

// ─── Verified buyer: match review email → paid order containing the product ──

export type OrderLike = {
  customer_email?: unknown;
  payment_status?: unknown;
  status?: unknown;
  items?: unknown;
};

/** Order item product_id matches the review product ("endoluten" or a size variant "endoluten-n20"). */
export function itemMatchesProduct(itemProductId: unknown, productId: string): boolean {
  if (typeof itemProductId !== "string" || !productId) return false;
  const id = itemProductId.trim().toLowerCase();
  return id === productId || /^-n\d+$/.test(id.slice(productId.length)) && id.startsWith(productId);
}

/** True when the order is paid (not refunded/cancelled) and contains the product. */
export function orderConfirmsPurchase(order: OrderLike, email: string, productId: string): boolean {
  const e = (email || "").trim().toLowerCase();
  if (!e || String(order.customer_email ?? "").trim().toLowerCase() !== e) return false;
  if (order.payment_status !== "paid") return false;
  if (["refunded", "cancelled", "canceled"].includes(String(order.status ?? "").toLowerCase())) return false;
  if (!Array.isArray(order.items)) return false;
  return order.items.some((it) => itemMatchesProduct((it as { product_id?: unknown })?.product_id, productId));
}

// ─── Bulk import (Admin → Reviews → Import) ──────────────────────────────────

export const IMPORT_MAX_ROWS = 100;

export type ImportRejection = { index: number; error: string };
export type PreparedImport = {
  accepted: Array<{ index: number; id: string; doc: ReviewDoc }>;
  rejected: ImportRejection[];
};

/**
 * Stable id from the review's own content, so importing the same row twice
 * (a re-pasted spreadsheet) is detected as a duplicate instead of doubling the stars.
 */
export function importReviewId(doc: Pick<ReviewDoc, "productId" | "firstName" | "lastInitial" | "date" | "rating" | "text">): string {
  const key = [doc.productId, doc.firstName, doc.lastInitial, doc.date, doc.rating, doc.text].join("\u0001");
  return "imp-" + createHash("sha256").update(key).digest("hex").slice(0, 32);
}

/**
 * Validate a pasted batch. The text is stored exactly as given (trimmed only).
 * Rows with health-claim wording are left out entirely (never stored), and
 * unknown products are rejected. Nothing is published unless publish === true
 * AND permission === true.
 */
export function prepareReviewImport(body: unknown, isKnownProduct: (id: string) => boolean): PreparedImport {
  if (!body || typeof body !== "object") fail("Body must be an object");
  const b = body as Record<string, unknown>;
  if (!Array.isArray(b.reviews) || b.reviews.length === 0) fail("reviews must be a non-empty list");
  if (b.reviews.length > IMPORT_MAX_ROWS) fail("Import at most " + IMPORT_MAX_ROWS + " reviews at a time");
  const flag = (v: unknown, name: string) => (v === undefined ? false : bool(v, name));
  const permission = flag(b.permission, "permission");
  const verified = flag(b.verified, "verified");
  const publish = flag(b.publish, "publish");
  if (publish && !permission) fail("Cannot publish: confirm the customers gave permission to publish");

  const out: PreparedImport = { accepted: [], rejected: [] };
  const seen = new Set<string>();
  b.reviews.forEach((row, index) => {
    try {
      if (!row || typeof row !== "object") fail("Row must be an object");
      const r = row as Record<string, unknown>;
      const doc = validateReviewInput({
        productId: r.productId,
        firstName: r.firstName,
        lastInitial: r.lastInitial,
        date: r.date,
        text: r.text,
        rating: r.rating,
        verified,
        permission,
        approved: false,
      });
      if (!isKnownProduct(doc.productId)) fail('Unknown product "' + doc.productId + '"');
      if (hasHealthClaim(doc.text)) fail("Left out: the text has health-claim wording");
      if (publish) {
        doc.approved = true;
        doc.status = "approved";
      }
      doc.source = "admin-import";
      const id = importReviewId(doc);
      if (seen.has(id)) fail("Duplicate of another row in this paste");
      seen.add(id);
      out.accepted.push({ index, id, doc });
    } catch (err) {
      if (!(err instanceof ReviewValidationError)) throw err;
      out.rejected.push({ index, error: err.message });
    }
  });
  return out;
}

