/**
 * Wraps the LLM adapter with routing, the answer cache, spending limits and alerts.
 * Any refusal is thrown so the pipeline serves its curated fallback.
 */
import type { LlmContext } from "../../../shared/peppy/prompt.js";
import type { LlmFailure, LlmRoute, PeppyMeta } from "../../../shared/peppy/respond.js";
import { answerCacheKey, isVerifiedAnswer, type AnswerCache } from "./answer-cache.js";
import { dayOf, type BlockReason, type BudgetConfig, type BudgetStore, type Settled } from "./budget.js";
import { failureKind, modelPrice, pausesAi, reserveMicros, usageCostMicros, type FailureKind } from "./cost.js";
import { configForTier, makeLlmCaller, type LlmConfig, type LlmUsage } from "./llm.js";

export class AiBlockedError extends Error {
  readonly reason: BlockReason;
  constructor(reason: BlockReason) {
    super(`blocked:${reason}`);
    this.name = "AiBlockedError";
    this.reason = reason;
  }
}

export interface ModelStatus {
  model: string;
  available: boolean | null;
  shutdownDate: string | null;
}

/** Checks that each configured OpenAI model still exists and whether a shutdown is announced. */
export async function checkModels(cfg: LlmConfig, fetchImpl: typeof fetch = fetch): Promise<ModelStatus[]> {
  if (cfg.provider !== "openai") return [];
  const models = Array.from(new Set([cfg.model, cfg.routineModel].filter((m): m is string => !!m)));
  return Promise.all(
    models.map(async model => {
      try {
        const res = await fetchImpl(`https://api.openai.com/v1/models/${encodeURIComponent(model)}`, {
          headers: { Authorization: `Bearer ${cfg.apiKey}` },
          signal: AbortSignal.timeout(2000),
        });
        if (res.status === 404) return { model, available: false, shutdownDate: null };
        if (!res.ok) return { model, available: null, shutdownDate: null };
        const body = (await res.json()) as { shutdown_date?: unknown };
        return { model, available: true, shutdownDate: typeof body.shutdown_date === "string" ? body.shutdown_date : null };
      } catch {
        return { model, available: null, shutdownDate: null };
      }
    })
  );
}

export async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export interface GuardedCall {
  model: string;
  usage?: LlmUsage;
  costMicros: number;
  cached: boolean;
  blocked?: BlockReason;
  failure?: FailureKind;
}

export interface GuardDeps {
  cfg: LlmConfig;
  budget: BudgetConfig;
  store: BudgetStore | null;
  cache: AnswerCache | null;
  client: string;
  deployment: string;
  pricing?: string;
  caller?: (cfg: LlmConfig, onUsage: (u: LlmUsage) => void) => (ctx: LlmContext) => Promise<string>;
  alert?: (subject: string, lines: string[]) => Promise<unknown>;
  models?: (cfg: LlmConfig) => Promise<ModelStatus[]>;
  recordModels?: (statuses: ModelStatus[]) => Promise<unknown>;
  now?: () => number;
}

const dollars = (micros: number) => `$${(micros / 1e6).toFixed(2)}`;

const INCIDENT_TEXT: Partial<Record<FailureKind, string>> = {
  credits: "The AI provider reports no credits remaining. Add credits in the provider's billing settings.",
  spend_limit: "The AI provider's own spending limit has been reached.",
  model_unavailable: "The configured AI model is unavailable or retired. Update PEPPY_MODEL.",
  auth: "The AI provider rejected the API key.",
};

export function guardedLlm(d: GuardDeps) {
  const now = d.now ?? Date.now;
  const call: GuardedCall = { model: d.cfg.model, costMicros: 0, cached: false };
  let pending: { key: string; raw: string } | null = null;
  const followUps: Promise<unknown>[] = [];

  const notify = (subject: string, lines: string[]) => {
    console.warn(JSON.stringify({ evt: "peppy_alert", env: d.budget.env, subject }));
    if (d.alert) followUps.push(d.alert(subject, lines).catch(() => undefined));
  };

  const afterSettle = (s: Settled, kind: FailureKind | undefined) => {
    const top = s.thresholds[s.thresholds.length - 1];
    if (top)
      notify(`Pepita AI has used ${top}% of its monthly budget`, [
        `Estimated spend this month: ${dollars(s.spentMicros)} of ${dollars(d.budget.monthlyMicros)}.`,
        "When the budget is reached, Pepita keeps answering from its verified curated information until next month.",
        "The limit is set by PEPPY_MONTHLY_BUDGET_USD.",
      ]);
    if (s.incident && kind)
      notify(`Pepita AI is unavailable (${kind.replace("_", " ")})`, [
        INCIDENT_TEXT[kind] ?? "The AI provider rejected Pepita's request.",
        `Model: ${call.model}`,
        "Pepita is answering from its verified curated information in the meantime.",
      ]);
    if (s.checkModels && d.models) {
      followUps.push(
        d.models(d.cfg).then(async statuses => {
          console.info(JSON.stringify({ evt: "peppy_models", statuses }));
          for (const m of statuses) {
            const soon = !!m.shutdownDate && Date.parse(m.shutdownDate) - now() < 14 * 864e5;
            if (m.available === false || soon)
              notify(`Pepita AI model ${m.model} needs attention`, [
                m.available === false ? `${m.model} is no longer available.` : `${m.model} is scheduled to shut down on ${m.shutdownDate}.`,
                "Choose a replacement with PEPPY_MODEL or PEPPY_ROUTINE_MODEL.",
              ]);
          }
          if (statuses.length) await d.recordModels?.(statuses);
        }).catch(() => undefined)
      );
    }
  };

  const block = (reason: BlockReason): never => {
    call.blocked = reason;
    throw new AiBlockedError(reason);
  };

  const callLlm = async (ctx: LlmContext, route?: LlmRoute): Promise<string> => {
    const cfg = configForTier(d.cfg, route?.tier);
    call.model = cfg.model;
    const key =
      route?.cacheable && d.cache
        ? answerCacheKey({ env: d.budget.env, deployment: d.deployment, provider: cfg.provider, model: cfg.model, ctx })
        : null;
    if (key && d.cache) {
      const hit = await withTimeout(d.cache.get(key, now()), 500).catch(() => null);
      if (hit) {
        call.cached = true;
        return hit;
      }
    }

    const price = modelPrice(cfg.model, cfg.model === d.cfg.model ? d.pricing : undefined);
    const hold = reserveMicros(ctx, price);
    if (!d.store) return block("budget_unavailable");
    const reservation = await withTimeout(d.store.reserve(d.budget, d.client, hold, now()), 2000).catch(() => null);
    if (!reservation) return block("budget_unavailable");
    if (!reservation.ok) return block(reservation.reason);

    const onUsage = (u: LlmUsage) => {
      call.usage = u;
      call.costMicros = usageCostMicros(u, price);
    };
    const caller = d.caller ? d.caller(cfg, onUsage) : makeLlmCaller(cfg, undefined, onUsage, d.client);
    let raw: string | undefined;
    let error: unknown;
    try {
      raw = await caller(ctx);
    } catch (err) {
      error = err;
      const failure = err instanceof Error ? (err as Error & { failure?: LlmFailure }).failure : undefined;
      call.failure = failureKind(failure, err instanceof Error && err.name === "AbortError" ? "timeout" : undefined);
    }
    // A call that may have been billed without reporting usage is charged its reservation.
    const unreported = !call.usage && (error === undefined || call.failure === "timeout" || call.failure === "other");
    if (unreported) call.costMicros = hold;
    const pause = call.failure && pausesAi(call.failure) ? call.failure : undefined;
    const settled = await withTimeout(
      d.store.settle(
        d.budget,
        reservation,
        {
          micros: call.costMicros,
          ...(pause ? { pause, incident: `${pause}_${dayOf(now())}` } : {}),
          checkModels: !!d.models,
        },
        now()
      ),
      1000
    ).catch(() => null);
    if (settled) afterSettle(settled, pause);
    if (raw === undefined) throw error;
    if (key) pending = { key, raw };
    return raw;
  };

  /** Stores a verified answer and finishes alerts; never throws. */
  const finish = async (meta: PeppyMeta) => {
    if (pending && d.cache && isVerifiedAnswer(meta)) followUps.push(d.cache.set(pending.key, pending.raw, now()).catch(() => undefined));
    // Model checks may queue further alerts.
    await withTimeout(
      (async () => {
        while (followUps.length) await Promise.all(followUps.splice(0));
      })(),
      2000
    ).catch(() => undefined);
  };

  return { callLlm, finish, call };
}
