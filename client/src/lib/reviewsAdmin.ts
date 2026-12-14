/**
 * Admin review management through /api/admin/reviews (Firebase Admin SDK).
 * The browser never writes Firestore `reviews` directly.
 */
import { adminFetch } from "./adminApi";
import type { ReviewDoc, ReviewStatus } from "@shared/reviews";

export type AdminReview = ReviewDoc & {
  id: string;
  healthClaim: boolean;
  status: ReviewStatus;
  created_at?: string | null;
};
export type ReviewInput = ReviewDoc;

export async function listAdminReviews(): Promise<AdminReview[]> {
  const { reviews } = await adminFetch<{ reviews: AdminReview[] }>("/api/admin/reviews");
  return reviews;
}

export async function createReview(input: ReviewInput): Promise<void> {
  await adminFetch("/api/admin/reviews", { method: "POST", body: JSON.stringify(input) });
}

export async function updateReview(id: string, patch: Partial<ReviewInput>): Promise<void> {
  await adminFetch(`/api/admin/reviews?id=${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export async function deleteReview(id: string): Promise<void> {
  await adminFetch(`/api/admin/reviews?id=${encodeURIComponent(id)}`, { method: "DELETE" });
}

/** Re-check unverified reviews against paid orders; returns how many became verified. */
export async function checkReviewOrders(): Promise<number> {
  const { verified } = await adminFetch<{ verified: number }>("/api/admin/reviews?action=check-orders", { method: "POST" });
  return verified;
}

/** What the moderation UI needs; swapped for an in-memory mock in the DEV preview. */
export type ReviewAdminApi = {
  list: () => Promise<AdminReview[]>;
  update: (id: string, patch: Partial<ReviewInput>) => Promise<void>;
  remove: (id: string) => Promise<void>;
  checkOrders?: () => Promise<number>;
};

export const reviewAdminApi: ReviewAdminApi = {
  list: listAdminReviews,
  update: updateReview,
  remove: deleteReview,
  checkOrders: checkReviewOrders,
};

export type ImportReviewRow = {
  productId: string;
  firstName: string;
  lastInitial: string;
  date: string;
  rating: number;
  text: string;
};
export type ImportRequest = { reviews: ImportReviewRow[]; permission: boolean; verified: boolean; publish: boolean };
export type ImportResult = { created: number; duplicates: number; rejected: { index: number; error: string }[] };

/** Bulk add from a pasted sheet. Server validates again, skips duplicates and health-claim rows. */
export async function importReviews(req: ImportRequest): Promise<ImportResult> {
  return adminFetch<ImportResult>("/api/admin/reviews?action=import", { method: "POST", body: JSON.stringify(req) });
}

/** What the add / import forms need; swapped for an in-memory mock in the DEV preview. */
export type ReviewWriteApi = {
  create: (input: ReviewInput) => Promise<void>;
  importRows: (req: ImportRequest) => Promise<ImportResult>;
};

export const reviewWriteApi: ReviewWriteApi = { create: createReview, importRows: importReviews };
