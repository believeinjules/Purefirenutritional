import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answerCacheKey, createAnswerCache } from "./answer-cache";
import { budgetConfig, memoryBudgetStore, PAUSE_MS } from "./budget";
import { failureKind, modelPrice, usageCostMicros } from "./cost";
import { checkModels, guardedLlm, type GuardDeps } from "./guarded-llm";
import { buildRequest, configForTier, LlmHttpError, resolveLlmConfig, type LlmConfig } from "./llm";

const cfg: LlmConfig = { provider: "openai", model: "gpt-6.1-terra", apiKey: "k", timeoutMs: 2000 };
const ctx = { system: "instructions", user: "question" };
const usage = { inputTokens: 9000, cachedInputTokens: 0, outputTokens: 800, reasoningTokens: 100, ms: 1000 };
const verified = { llm: "ok" as const, pubmedLive: 0, report: { droppedSources: [], droppedProducts: [], rewrittenProductCopy: 0, removedSentences: 0 } };

function setup(over: Partial<GuardDeps> = {}) {
  const store = memoryBudgetStore();
  const calls: string[] = [];
  const deps: GuardDeps = {
    cfg,
    budget: budgetConfig({ VERCEL_ENV: "production" }),
    store,
    cache: createAnswerCache(null),
    client: "c1",
    deployment: "sha1",
    caller: (c, onUsage) => async () => {
      calls.push(c.model);
      onUsage(usage);
      return "{}";
    },
    ...over,
  };
  return { deps, store, calls };
}

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("cost", () => {
  it("prices cached, written and output tokens", () => {
    const p = modelPrice("gpt-6.1-terra");
    expect(usageCostMicros(usage, p)).toBe(13000);
    expect(usageCostMicros({ ...usage, cachedInputTokens: 7000 }, p)).toBe(2000 + 350 + 4000);
    expect(usageCostMicros({ ...usage, cacheWriteTokens: 7000 }, p)).toBe(2000 + 8750 + 4000);
    expect(modelPrice("unknown").input).toBe(8);
    expect(modelPrice("x", "2,4").output).toBe(4);
  });
  it("classifies provider failures", () => {
    expect(failureKind({ status: 429, code: "credit_balance_exhausted" })).toBe("credits");
    expect(failureKind({ status: 429, code: "project_spend_limit_exceeded", type: "insufficient_quota" })).toBe("spend_limit");
    expect(failureKind({ status: 404, code: "model_not_found" })).toBe("model_unavailable");
    expect(failureKind({ status: 429, code: "rate_limit_exceeded" })).toBe("rate_limited");
    expect(failureKind(undefined, "timeout")).toBe("timeout");
  });
});

describe("model configuration", () => {
  it("uses the routine model for routine questions unless turned off", () => {
    const off = resolveLlmConfig({ OPENAI_API_KEY: "k", PEPPY_ROUTINE_ROUTING: "off" })!;
    expect(configForTier(off, "routine").model).toBe("gpt-6.1-terra");
    expect(resolveLlmConfig({ XAI_API_KEY: "k" })!.routineModel).toBeUndefined();
    const on = resolveLlmConfig({ OPENAI_API_KEY: "k" })!;
    expect(configForTier(on, "routine").model).toBe("gpt-6-luna");
    expect(configForTier(on, "complex").model).toBe("gpt-6.1-terra");
    expect(configForTier(on, undefined).model).toBe("gpt-6.1-terra");
    expect(resolveLlmConfig({ OPENAI_API_KEY: "k", PEPPY_ROUTINE_ROUTING: "on", PEPPY_ROUTINE_MODEL: "m2" })!.routineModel).toBe("m2");
  });
  it("caches only the stable instruction prefix", () => {
    const body = buildRequest(cfg, ctx, "abc").body as { messages: { role: string; content: unknown }[]; prompt_cache_options: unknown; safety_identifier: string };
    expect(body.prompt_cache_options).toEqual({ mode: "explicit", ttl: "30m" });
    expect(body.messages[0]).toEqual({ role: "developer", content: [{ type: "text", text: "instructions", prompt_cache_breakpoint: { mode: "explicit" } }] });
    expect(body.messages[1]).toEqual({ role: "user", content: "question" });
    expect(body.safety_identifier).toBe("abc");
    const off = buildRequest({ ...cfg, promptCache: false }, ctx).body as typeof body;
    expect(off.messages[0].content).toEqual([{ type: "text", text: "instructions" }]);
  });
  it("reports model availability", async () => {
    const fake = (async () => new Response(JSON.stringify({ shutdown_date: "2027-01-01" }))) as unknown as typeof fetch;
    expect(await checkModels(cfg, fake)).toEqual([{ model: "gpt-6.1-terra", available: true, shutdownDate: "2027-01-01" }]);
    const gone = (async () => new Response("{}", { status: 404 })) as unknown as typeof fetch;
    expect((await checkModels(cfg, gone))[0].available).toBe(false);
  });
});

describe("budget", () => {
  it("defaults to $10 in production and keeps other environments separate", () => {
    expect(budgetConfig({ VERCEL_ENV: "production" })).toMatchObject({ env: "production", monthlyMicros: 10e6, dailyMicros: 2e6 });
    expect(budgetConfig({ VERCEL_ENV: "preview" })).toMatchObject({ env: "preview", monthlyMicros: 1e6 });
    expect(budgetConfig({})).toMatchObject({ env: "development", monthlyMicros: 1e6 });
    expect(budgetConfig({ VERCEL_ENV: "production", PEPPY_MONTHLY_BUDGET_USD: "25" }).monthlyMicros).toBe(25e6);
    expect(budgetConfig({ VERCEL_ENV: "production", PEPPY_MONTHLY_BUDGET_USD: "lots" }).monthlyMicros).toBe(0);
  });

  it("holds reservations so concurrent calls can't exceed the limit", async () => {
    const store = memoryBudgetStore();
    const b = { ...budgetConfig({ VERCEL_ENV: "production" }), monthlyMicros: 100, dailyMicros: 100 };
    const now = Date.UTC(2026, 11, 27);
    const results = await Promise.all([1, 2, 3].map(() => store.reserve(b, "c", 40, now)));
    expect(results.map(r => r.ok)).toEqual([true, true, false]);
    const first = results[0];
    if (!first.ok) throw new Error();
    await store.settle(b, first, { micros: 10 }, now);
    expect((await store.reserve(b, "c", 40, now)).ok).toBe(true);
    const preview = { ...b, env: "preview" as const };
    expect((await store.reserve(preview, "c", 40, now)).ok).toBe(true);
  });

  it("alerts once at 50, 75 and 90 percent", async () => {
    const store = memoryBudgetStore();
    const b = { ...budgetConfig({ VERCEL_ENV: "production" }), monthlyMicros: 100, dailyMicros: 100 };
    const now = Date.UTC(2026, 11, 27);
    const seen: number[] = [];
    for (let i = 0; i < 10; i++) {
      const r = await store.reserve(b, "c", 10, now);
      if (!r.ok) throw new Error();
      seen.push(...(await store.settle(b, r, { micros: 10 }, now)).thresholds);
    }
    expect(seen).toEqual([50, 75, 90]);
    expect(await store.reserve(b, "c", 10, now)).toEqual({ ok: false, reason: "budget_monthly" });
  });

  it("enforces daily and per-client limits", async () => {
    const store = memoryBudgetStore();
    const b = { ...budgetConfig({ VERCEL_ENV: "production" }), monthlyMicros: 1000, dailyMicros: 100, clientDailyCalls: 1 };
    const now = Date.UTC(2026, 11, 27);
    expect((await store.reserve(b, "a", 60, now)).ok).toBe(true);
    expect(await store.reserve(b, "a", 10, now)).toEqual({ ok: false, reason: "client_limit" });
    expect(await store.reserve(b, "b", 60, now)).toEqual({ ok: false, reason: "budget_daily" });
  });

  it("refuses to spend without a ledger", async () => {
    const { deps, calls } = setup({ store: null });
    const g = guardedLlm(deps);
    await expect(g.callLlm(ctx)).rejects.toThrow("blocked:budget_unavailable");
    expect(calls).toEqual([]);
  });

  it("pauses after exhausted credits and alerts once", async () => {
    let t = Date.UTC(2026, 11, 27, 12);
    const alert = vi.fn(async () => true);
    const { deps } = setup({
      alert,
      now: () => t,
      caller: () => async () => {
        throw new LlmHttpError({ status: 429, code: "credit_balance_exhausted" });
      },
    });
    const g = guardedLlm(deps);
    await expect(g.callLlm(ctx)).rejects.toThrow("LLM HTTP 429");
    await g.finish({ llm: "error", pubmedLive: 0 });
    expect(g.call.costMicros).toBe(0);
    await expect(guardedLlm(deps).callLlm(ctx)).rejects.toThrow("blocked:paused");
    t += PAUSE_MS + 1;
    const again = guardedLlm(deps);
    await expect(again.callLlm(ctx)).rejects.toThrow("LLM HTTP 429");
    await again.finish({ llm: "error", pubmedLive: 0 });
    expect(alert).toHaveBeenCalledOnce();
  });
});

describe("answer cache", () => {
  it("reuses only verified answers to cacheable questions", async () => {
    const { deps, calls } = setup();
    const route = { tier: "complex" as const, cacheable: true };
    const invalid = guardedLlm(deps);
    await invalid.callLlm(ctx, route);
    await invalid.finish({ llm: "invalid", pubmedLive: 0 });
    const first = guardedLlm(deps);
    await first.callLlm(ctx, route);
    await first.finish(verified);
    const second = guardedLlm(deps);
    await second.callLlm(ctx, route);
    expect(second.call.cached).toBe(true);
    expect(second.call.costMicros).toBe(0);
    const personal = guardedLlm(deps);
    await personal.callLlm(ctx, { tier: "complex", cacheable: false });
    expect(personal.call.cached).toBe(false);
    expect(calls).toHaveLength(3);
  });

  it("changes key when deployment, model, prompt or context changes", () => {
    const base = { env: "production", deployment: "a", provider: "openai", model: "m", ctx };
    const k = answerCacheKey(base);
    for (const v of [
      { ...base, deployment: "b" },
      { ...base, model: "n" },
      { ...base, ctx: { ...ctx, system: "new" } },
      { ...base, ctx: { ...ctx, user: "new price" } },
      { ...base, env: "preview" },
    ])
      expect(answerCacheKey(v)).not.toBe(k);
  });
});
