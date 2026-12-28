import { PEPPY_LIMITS } from "../../../shared/peppy/types.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { handlePeppy, parsePeppyBody } from "./handler";
import { codeCatalog } from "./products";
import { resetRateLimit, RATE_LIMIT } from "./rate-limit";
import { createAnswerCache } from "./answer-cache";
import { budgetConfig, memoryBudgetStore } from "./budget";

function mockRes() {
  const res: {
    statusCode: number;
    body: unknown;
    headers: Record<string, string>;
  } & Record<string, unknown> = {
    statusCode: 200,
    body: undefined,
    headers: {},
  };
  res.setHeader = (k: string, v: string) => {
    res.headers[k.toLowerCase()] = v;
    return res;
  };
  res.status = (c: number) => {
    res.statusCode = c;
    return res;
  };
  res.json = (b: unknown) => {
    res.body = b;
    return res;
  };
  return res as unknown as VercelResponse & {
    statusCode: number;
    body: any;
    headers: Record<string, string>;
  };
}
const req = (body: unknown, method = "POST", ip = "203.0.113.7") =>
  ({
    method,
    body,
    headers: { "x-forwarded-for": ip },
    socket: {},
  }) as unknown as VercelRequest;

const catalog = codeCatalog();
const deps = { catalog, searchPubmed: async () => [], env: {} };

describe("POST /api/peppy", () => {
  beforeEach(() => {
    resetRateLimit();
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it("rejects other methods and bad bodies", async () => {
    const r1 = mockRes();
    await handlePeppy(req({}, "GET"), r1, deps);
    expect(r1.statusCode).toBe(405);
    const r2 = mockRes();
    await handlePeppy(req({ message: "  " }), r2, deps);
    expect(r2.statusCode).toBe(400);
    const r3 = mockRes();
    await handlePeppy(req({ message: "x".repeat(801) }), r3, deps);
    expect(r3.statusCode).toBe(400);
  });

  it("answers in fallback mode with no LLM key", async () => {
    const res = mockRes();
    await handlePeppy(req({ message: "What is Epitalon?" }), res, deps);
    expect(res.statusCode).toBe(200);
    expect(res.body.mode).toBe("fallback");
    expect(res.body.research.length).toBeGreaterThan(0);
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("uses the LLM when configured and validates its output", async () => {
    const callLlm = vi.fn(async () =>
      JSON.stringify({
        summary:
          "Adding Epitalon to human fetal fibroblasts in culture switched on telomerase and lengthened telomeres [1].",
        sections: [],
        sourceIds: ["pmid:12937682", "pmid:00000001"],
        products: [],
        followUps: [],
        suggestions: ["What is Endoluten?", "Do Khavinson peptides work?"],
      })
    );
    const res = mockRes();
    await handlePeppy(req({ message: "What is Epitalon?" }), res, {
      ...deps,
      callLlm,
    });
    expect(callLlm).toHaveBeenCalledOnce();
    expect(res.body.mode).toBe("llm");
    expect(res.body.research.map((s: { id: string }) => s.id)).toEqual([
      "pmid:12937682",
    ]);
  });

  it("distinguishes live AI, intentional direct answers and AI outages", async () => {
    const events: { outcome: string; directReason?: string; llmFailure?: unknown }[] = [];
    const recordMetrics = async (e: (typeof events)[number]) => void events.push(e);
    const live = mockRes();
    await handlePeppy(req({ message: "What is Epitalon?" }), live, {
      ...deps,
      recordMetrics,
      callLlm: async () => JSON.stringify({ summary: "Epitalon is a synthetic four-amino-acid peptide studied mostly in animals." }),
    });
    const direct = mockRes();
    await handlePeppy(req({ message: "I'm pregnant, can I take Vladonix?" }), direct, { ...deps, recordMetrics, callLlm: vi.fn() });
    const outage = mockRes();
    const failure = { status: 429, code: "credit_balance_exhausted" };
    await handlePeppy(req({ message: "What is Epitalon?" }), outage, {
      ...deps,
      recordMetrics,
      callLlm: async () => Promise.reject(Object.assign(new Error("LLM HTTP 429"), { failure })),
    });
    expect(events.map(e => e.outcome)).toEqual(["live_ai", "direct", "fallback"]);
    expect(events[1].directReason).toBe("safety:pregnancy");
    expect(events[2].llmFailure).toEqual(failure);
    expect(live.body.aiUnavailable).toBeUndefined();
    expect(direct.body.aiUnavailable).toBeUndefined();
    expect(outage.body.aiUnavailable).toBe(true);
    expect(JSON.stringify(outage.body)).not.toContain("credit_balance_exhausted");
  });

  it("serves the curated fallback when the AI budget is spent", async () => {
    const events: { blocked?: string }[] = [];
    const caller = vi.fn();
    const res = mockRes();
    await handlePeppy(req({ message: "What is Epitalon?" }), res, {
      ...deps,
      env: { OPENAI_API_KEY: "k", PEPPY_NONPROD_MONTHLY_BUDGET_USD: "0" },
      recordMetrics: async e => void events.push(e),
      guard: { caller },
    });
    expect(caller).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(200);
    expect(res.body.aiUnavailable).toBe(true);
    expect(events[0].blocked).toBe("budget_monthly");
    expect(JSON.stringify(res.body)).not.toContain("budget");
  });

  it("keeps product facts, discovery and cached answers available when the AI budget is spent", async () => {
    const store = memoryBudgetStore();
    const cache = createAnswerCache(null);
    const caller = vi.fn((_c: unknown, onUsage: (u: { inputTokens: number; cachedInputTokens: number; outputTokens: number; reasoningTokens: number; ms: number }) => void) => async () => {
      onUsage({ inputTokens: 1000, cachedInputTokens: 0, outputTokens: 100, reasoningTokens: 0, ms: 10 });
      return JSON.stringify({ summary: "Pinealon is a short synthetic peptide associated with the brain.", sourceIds: [], products: [] });
    });
    const open = budgetConfig({ VERCEL_ENV: "production" });
    const spent = { ...open, monthlyMicros: 0, dailyMicros: 0 };
    const send = async (message: string, budget: typeof open) => {
      const res = mockRes();
      await handlePeppy(req({ message }), res, {
        ...deps,
        env: { OPENAI_API_KEY: "k" },
        recordMetrics: async () => undefined,
        guard: { caller, store, cache, budget },
      });
      expect(res.statusCode).toBe(200);
      return res.body;
    };
    expect((await send("What is Pinealon?", open)).mode).toBe("llm");
    const cached = await send("What is Pinealon?", spent);
    expect(cached.mode).toBe("llm");
    expect(cached.aiUnavailable).toBeUndefined();
    const price = await send("How much is Pinealon?", spent);
    expect(price.summary).toMatch(/^Pinealon starts at \$/);
    expect(price.aiUnavailable).toBeUndefined();
    const dose = await send("How do I take Pinealon?", spent);
    expect(dose.dosingFacts?.product).toBe("Pinealon");
    const discovery = await send("What is good for skin?", spent);
    expect(discovery.products.length).toBeGreaterThan(0);
    expect(discovery.aiUnavailable).toBeUndefined();
    const fresh = await send("How does Vesugen affect blood vessels?", spent);
    expect(fresh.mode).toBe("fallback");
    expect(fresh.aiUnavailable).toBe(true);
    expect(fresh.products.map((p: { product: { id: string } }) => p.product.id)).toContain("vesugen");
    expect(caller).toHaveBeenCalledTimes(1);
  });

  it("rate-limits per IP", async () => {
    for (let i = 0; i < RATE_LIMIT.max; i++) {
      const ok = mockRes();
      await handlePeppy(
        req({ message: "hello" }, "POST", "198.51.100.1"),
        ok,
        deps
      );
      expect(ok.statusCode).toBe(200);
    }
    const blocked = mockRes();
    await handlePeppy(
      req({ message: "hello" }, "POST", "198.51.100.1"),
      blocked,
      deps
    );
    expect(blocked.statusCode).toBe(429);
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
    const other = mockRes();
    await handlePeppy(
      req({ message: "hello" }, "POST", "198.51.100.2"),
      other,
      deps
    );
    expect(other.statusCode).toBe(200);
  });

  it("never logs the user's message or IP", async () => {
    const spy = vi.mocked(console.info);
    const errors = vi.mocked(console.error);
    await handlePeppy(
      req({ message: "my secret symptom zebra" }, "POST", "192.0.2.55"),
      mockRes(),
      deps
    );
    const logged = [...spy.mock.calls, ...errors.mock.calls].map(c => c.join(" ")).join("\n");
    expect(logged).toContain('"evt":"peppy"');
    expect(logged).not.toMatch(/zebra|192\.0\.2\.55/);
  });

  it("caps history and sanitises productId", () => {
    const parsed = parsePeppyBody({
      message: "hi",
      history: Array.from({ length: 30 }, (_, i) => ({
        role: i % 2 ? "assistant" : "user",
        content: "x".repeat(5000),
      })),
      productId: "../etc",
    });
    expect("error" in parsed).toBe(false);
    if ("error" in parsed) return;
    expect(parsed.history).toHaveLength(PEPPY_LIMITS.maxHistoryTurns);
    expect(parsed.history[0].content.length).toBe(PEPPY_LIMITS.maxHistoryChars);
    expect(parsed.productId).toBeUndefined();
  });
});
