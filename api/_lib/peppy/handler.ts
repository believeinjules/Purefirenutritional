/**
 * POST /api/peppy — Pepita chat endpoint.
 * Body: { message: string, history?: {role, content}[], productId?: string }
 * Returns PeppyResponse (shared/peppy/types.ts). Never returns a 5xx for answer problems:
 * PubMed/LLM/Firestore failures all degrade to the deterministic curated answer.
 * Logs only outcome/model/topics/latency — never the user's text or IP (see monitoring.ts).
 */
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { answerPeppy, sanitizeProfile, type PeppyDeps } from "../../../shared/peppy/respond.js";
import { sanitizeCompareIds } from "../../../shared/compare.js";
import {
  PEPPY_LIMITS,
  type PeppyHistoryTurn,
  type PeppyProfile,
} from "../../../shared/peppy/types.js";
import { getAdminDb } from "../firebase.js";
import { createAnswerCache, type AnswerCache } from "./answer-cache.js";
import { budgetConfig, firestoreBudgetStore, memoryBudgetStore, type BudgetStore } from "./budget.js";
import { checkModels, guardedLlm, type GuardDeps } from "./guarded-llm.js";
import { resolveLlmConfig } from "./llm.js";
import { logPeppyEvent, peppyEvent, recordPeppyMetrics, type PeppyEvent } from "./monitoring.js";
import { loadPeppyCatalog } from "./products.js";
import { searchPubmed } from "./pubmed.js";
import { checkRateLimit, clientKey } from "./rate-limit.js";

export interface ParsedPeppyRequest {
  message: string;
  history: PeppyHistoryTurn[];
  productId?: string;
  compareProductIds?: string[];
  profile?: PeppyProfile;
  /** Random per-chat id used only to total AI cost per conversation. */
  conversationId?: string;
}

let sharedCache: AnswerCache | null = null;
let localBudget: BudgetStore | null = null;

export function parsePeppyBody(
  body: unknown
): ParsedPeppyRequest | { error: string } {
  let data = body;
  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      return { error: "Invalid JSON" };
    }
  }
  if (!data || typeof data !== "object") return { error: "Invalid body" };
  const rec = data as Record<string, unknown>;
  const message =
    typeof rec.message === "string"
      ? rec.message.replace(/\s+/g, " ").trim()
      : "";
  if (!message) return { error: "Message is required" };
  if (message.length > PEPPY_LIMITS.maxMessageChars)
    return {
      error: `Message is too long (max ${PEPPY_LIMITS.maxMessageChars} characters)`,
    };
  const history: PeppyHistoryTurn[] = Array.isArray(rec.history)
    ? (rec.history as unknown[])
        .filter(
          (h): h is PeppyHistoryTurn =>
            !!h &&
            typeof h === "object" &&
            ((h as PeppyHistoryTurn).role === "user" ||
              (h as PeppyHistoryTurn).role === "assistant") &&
            typeof (h as PeppyHistoryTurn).content === "string"
        )
        .slice(-PEPPY_LIMITS.maxHistoryTurns)
        .map(h => ({
          role: h.role,
          content: h.content.slice(0, PEPPY_LIMITS.maxHistoryChars),
        }))
    : [];
  const productId =
    typeof rec.productId === "string" && /^[a-z0-9-]{1,80}$/.test(rec.productId)
      ? rec.productId
      : undefined;
  const compareIds = sanitizeCompareIds(rec.compareProductIds);
  return {
    message,
    history,
    productId,
    compareProductIds: compareIds.length >= 2 ? compareIds : undefined,
    profile: sanitizeProfile(rec.profile),
    conversationId:
      typeof rec.conversationId === "string" && /^[a-z0-9-]{16,40}$/.test(rec.conversationId) ? rec.conversationId : undefined,
  };
}

export async function handlePeppy(
  req: VercelRequest,
  res: VercelResponse,
  overrides: Partial<PeppyDeps> & {
    env?: Record<string, string | undefined>;
    recordMetrics?: (event: PeppyEvent) => Promise<void>;
    guard?: Partial<GuardDeps>;
  } = {}
) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const client = clientKey(
    req.headers as Record<string, string | string[] | undefined>,
    req.socket?.remoteAddress
  );
  const limit = checkRateLimit(client);
  if (!limit.ok) {
    res.setHeader("Retry-After", String(limit.retryAfterSec));
    return res
      .status(429)
      .json({ error: "rate_limited", retryAfterSec: limit.retryAfterSec });
  }

  const parsed = parsePeppyBody(req.body);
  if ("error" in parsed) return res.status(400).json({ error: parsed.error });

  const started = Date.now();
  const catalog = overrides.catalog ?? (await loadPeppyCatalog()).catalog;
  const env = overrides.env ?? process.env;
  const llmConfig = resolveLlmConfig(env);
  const db = env.VERCEL_ENV ? adminDb() : null;
  const budget = budgetConfig(env);
  const guarded =
    llmConfig && !overrides.callLlm
      ? guardedLlm({
          cfg: llmConfig,
          budget,
          // Deployed environments never spend without the shared ledger.
          store: db ? firestoreBudgetStore(db) : budget.env === "development" ? (localBudget ??= memoryBudgetStore()) : null,
          cache: env.PEPPY_ANSWER_CACHE?.trim().toLowerCase() === "off" ? null : (sharedCache ??= createAnswerCache(db)),
          client,
          deployment: env.VERCEL_GIT_COMMIT_SHA || env.VERCEL_DEPLOYMENT_ID || "local",
          pricing: env.PEPPY_MODEL_PRICING,
          ...(db
            ? {
                models: (cfg: typeof llmConfig) => checkModels(cfg),
                recordModels: (statuses: unknown[]) =>
                  db.collection("peppy_metrics").doc(`${budget.env}_${new Date().toISOString().slice(0, 10)}`).set({ modelStatus: statuses }, { merge: true }),
              }
            : {}),
          ...(budget.env === "production" && db
            ? { alert: async (subject: string, lines: string[]) => (await import("../email.js")).sendPeppyAlert(subject, lines) }
            : {}),
          ...overrides.guard,
        })
      : null;
  const deps: PeppyDeps = {
    catalog,
    searchPubmed: overrides.searchPubmed ?? (q => searchPubmed(q)),
    callLlm: overrides.callLlm ?? guarded?.callLlm,
  };

  const { conversationId, ...question } = parsed;
  const { response, meta } = await answerPeppy(question, deps);
  const event = peppyEvent({
    response,
    meta,
    llmConfig,
    usage: guarded?.call.usage,
    call: guarded?.call,
    conversationId,
    ms: Date.now() - started,
  });
  logPeppyEvent(event);
  const metrics = overrides.recordMetrics
    ? overrides.recordMetrics(event)
    : env.VERCEL_ENV
      ? recordPeppyMetrics(db, event, env.VERCEL_ENV)
      : undefined;
  await Promise.all([metrics, guarded?.finish(meta)]);
  return res.status(200).json(response);
}

function adminDb() {
  try {
    return getAdminDb();
  } catch {
    return null;
  }
}
