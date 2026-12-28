/**
 * Reuses validated model answers to impersonal, standalone questions.
 * The key hashes the deployment, model, full instructions and full retrieved context, so any
 * change to research, product data, prompts or models produces a new key. Cached output is
 * validated again on every reuse. Only the answer is stored, never the question.
 */
import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import type { LlmContext } from "../../../shared/peppy/prompt.js";
import type { PeppyMeta } from "../../../shared/peppy/respond.js";

export const ANSWER_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_VERSION = "1";
const MEMORY_MAX = 200;

export function answerCacheKey(parts: { env: string; deployment: string; provider: string; model: string; ctx: LlmContext }): string {
  const hash = createHash("sha256")
    .update(JSON.stringify([CACHE_VERSION, parts.deployment, parts.provider, parts.model, parts.ctx.system, parts.ctx.user]))
    .digest("hex");
  return `${parts.env}_${hash}`;
}

/** Only answers that passed validation untouched are reused. */
export function isVerifiedAnswer(meta: PeppyMeta): boolean {
  const r = meta.report;
  return (
    meta.llm === "ok" &&
    !!r &&
    r.droppedSources.length === 0 &&
    r.droppedProducts.length === 0 &&
    r.rewrittenProductCopy === 0 &&
    r.removedSentences === 0 &&
    !r.removedInterventions
  );
}

export interface AnswerCache {
  get(key: string, now: number): Promise<string | null>;
  set(key: string, raw: string, now: number): Promise<void>;
}

export function createAnswerCache(db: Pick<Firestore, "collection"> | null): AnswerCache {
  const memory = new Map<string, { raw: string; expires: number }>();
  const remember = (key: string, raw: string, expires: number) => {
    if (memory.size >= MEMORY_MAX) memory.delete(memory.keys().next().value as string);
    memory.set(key, { raw, expires });
  };
  return {
    async get(key, now) {
      const hit = memory.get(key);
      if (hit && hit.expires > now) return hit.raw;
      memory.delete(key);
      if (!db) return null;
      const snap = await db.collection("peppy_answer_cache").doc(key).get();
      const raw = snap.get("raw");
      const expires = snap.get("expiresAt")?.toMillis?.();
      if (typeof raw !== "string" || typeof expires !== "number" || expires <= now) return null;
      remember(key, raw, expires);
      return raw;
    },
    async set(key, raw, now) {
      const expires = now + ANSWER_CACHE_TTL_MS;
      remember(key, raw, expires);
      if (db) await db.collection("peppy_answer_cache").doc(key).set({ raw, expiresAt: new Date(expires) });
    },
  };
}
