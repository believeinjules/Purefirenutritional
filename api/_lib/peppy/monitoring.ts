/**
 * Internal Pepita monitoring. Every answer writes one structured log line; on Vercel the
 * same outcome is added to a daily counter document in Firestore (peppy_metrics/{env}_{date}),
 * because Vercel runtime logs are short-lived. Only outcomes, counts, model ids and provider
 * error codes are stored: never the question, history, profile, IP or keys.
 * The collection is server-only (firestore.rules default deny).
 */
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import type { PeppyMeta } from "../../../shared/peppy/respond.js";
import type { PeppyResponse } from "../../../shared/peppy/types.js";
import type { LlmConfig, LlmUsage } from "./llm.js";
import type { GuardedCall } from "./guarded-llm.js";

/** live_ai: model answer. direct: intentionally curated (safety, policy, curated). fallback: AI was expected but unavailable. */
export type PeppyOutcome = "live_ai" | "direct" | "fallback";

export function peppyOutcome(meta: PeppyMeta): PeppyOutcome {
  if (meta.llm === "ok") return "live_ai";
  if (meta.directReason) return "direct";
  return "fallback";
}

export interface PeppyEvent {
  evt: "peppy";
  outcome: PeppyOutcome;
  mode: PeppyResponse["mode"];
  llm: PeppyMeta["llm"];
  provider: string | null;
  model: string | null;
  directReason?: string;
  llmError?: string;
  llmFailure?: PeppyMeta["llmFailure"];
  usage?: LlmUsage;
  tier?: PeppyMeta["tier"];
  costMicros?: number;
  cached?: boolean;
  blocked?: GuardedCall["blocked"];
  failureKind?: GuardedCall["failure"];
  conversationId?: string;
  topics: string[];
  sources: number;
  products: number;
  pubmedLive: number;
  droppedSources: number;
  droppedProducts: number;
  ms: number;
}

export function peppyEvent(input: {
  response: PeppyResponse;
  meta: PeppyMeta;
  llmConfig: Pick<LlmConfig, "provider" | "model"> | null;
  usage?: LlmUsage;
  call?: GuardedCall;
  conversationId?: string;
  ms: number;
}): PeppyEvent {
  const { response, meta, llmConfig, usage, call, conversationId, ms } = input;
  return {
    evt: "peppy",
    outcome: peppyOutcome(meta),
    mode: response.mode,
    llm: meta.llm,
    provider: llmConfig?.provider ?? null,
    model: call?.model ?? llmConfig?.model ?? null,
    ...(meta.tier ? { tier: meta.tier } : {}),
    ...(call?.costMicros ? { costMicros: call.costMicros } : {}),
    ...(call?.cached ? { cached: true } : {}),
    ...(call?.blocked ? { blocked: call.blocked } : {}),
    ...(call?.failure ? { failureKind: call.failure } : {}),
    ...(conversationId ? { conversationId } : {}),
    ...(meta.directReason ? { directReason: meta.directReason } : {}),
    ...(meta.llmError ? { llmError: meta.llmError } : {}),
    ...(meta.llmFailure ? { llmFailure: meta.llmFailure } : {}),
    ...(usage ? { usage } : {}),
    topics: response.topics,
    sources: response.research.length,
    products: response.products.length,
    pubmedLive: meta.pubmedLive,
    droppedSources: meta.report?.droppedSources.length ?? 0,
    droppedProducts: meta.report?.droppedProducts.length ?? 0,
    ms,
  };
}

export function logPeppyEvent(event: PeppyEvent): void {
  const line = JSON.stringify(event);
  if (event.outcome === "fallback") console.error(line);
  else console.info(line);
}

const fieldKey = (s: string) => s.replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 60) || "unknown";

export function failureKey(event: PeppyEvent): string {
  if (event.blocked) return fieldKey(`blocked_${event.blocked}`);
  const f = event.llmFailure;
  if (f?.status) return fieldKey(`http_${f.status}_${f.code ?? f.type ?? "unknown"}`);
  if (event.llm === "error") return event.llmError === "timeout" ? "timeout" : "error_other";
  return fieldKey(event.llm);
}

/** The merge payload for one day's counters. */
export function metricsUpdate(event: PeppyEvent, env: string, now: Date) {
  const inc = (n = 1) => FieldValue.increment(n);
  return {
    env,
    date: now.toISOString().slice(0, 10),
    updatedAt: now,
    total: inc(),
    outcomes: { [event.outcome]: inc() },
    latencyMs: inc(event.ms),
    ...(event.tier ? { tiers: { [event.tier]: inc() } } : {}),
    ...(event.cached ? { cacheHits: inc() } : {}),
    ...(event.costMicros ? { costMicros: inc(event.costMicros) } : {}),
    ...(event.failureKind ? { failureKinds: { [event.failureKind]: inc() } } : {}),
    ...(event.directReason ? { directReasons: { [fieldKey(event.directReason)]: inc() } } : {}),
    ...(event.outcome === "fallback"
      ? {
          failures: { [failureKey(event)]: inc() },
          lastFailure: {
            at: now,
            llm: event.llm,
            model: event.model,
            error: event.llmError ?? event.llm,
            status: event.llmFailure?.status ?? null,
            code: event.llmFailure?.code ?? null,
            type: event.llmFailure?.type ?? null,
            message: event.llmFailure?.message ?? null,
            requestId: event.llmFailure?.requestId ?? null,
          },
        }
      : {}),
    ...(event.outcome === "live_ai" ? { lastLiveAi: { at: now, model: event.model } } : {}),
    ...(event.usage
      ? {
          tokens: {
            input: inc(event.usage.inputTokens),
            cachedInput: inc(event.usage.cachedInputTokens),
            cacheWrite: inc(event.usage.cacheWriteTokens ?? 0),
            output: inc(event.usage.outputTokens),
            reasoning: inc(event.usage.reasoningTokens),
          },
          llmCalls: inc(),
          llmLatencyMs: inc(event.usage.ms),
          ...(event.model
            ? {
                models: {
                  [fieldKey(event.model)]: {
                    calls: inc(),
                    input: inc(event.usage.inputTokens),
                    output: inc(event.usage.outputTokens),
                    costMicros: inc(event.costMicros ?? 0),
                    latencyMs: inc(event.usage.ms),
                  },
                },
              }
            : {}),
        }
      : {}),
  };
}

/** Adds the event to today's counters; gives up quietly after timeoutMs so answers are never held up. */
export async function recordPeppyMetrics(
  db: Pick<Firestore, "collection"> | null,
  event: PeppyEvent,
  env: string,
  now = new Date(),
  timeoutMs = 800
): Promise<void> {
  if (!db) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const id = `${env}_${now.toISOString().slice(0, 10)}`;
    const writes: Promise<unknown>[] = [db.collection("peppy_metrics").doc(id).set(metricsUpdate(event, env, now), { merge: true })];
    if (event.conversationId && event.costMicros) {
      writes.push(
        db.collection("peppy_conversations").doc(`${env}_${event.conversationId}`).set(
          {
            env,
            calls: FieldValue.increment(1),
            costMicros: FieldValue.increment(event.costMicros),
            updatedAt: now,
            expiresAt: new Date(now.getTime() + 90 * 864e5),
          },
          { merge: true }
        )
      );
    }
    const write = Promise.all(writes);
    await Promise.race([
      write,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), timeoutMs);
      }),
    ]);
  } catch (err) {
    console.warn(JSON.stringify({ evt: "peppy_metrics_failed", reason: err instanceof Error ? err.name : "unknown" }));
  } finally {
    clearTimeout(timer);
  }
}
