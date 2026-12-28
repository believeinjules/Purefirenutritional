/** Estimated OpenAI cost of a Pepita call, in micro-dollars (1 USD = 1,000,000). */
import type { LlmContext } from "../../../shared/peppy/prompt.js";
import type { LlmFailure } from "../../../shared/peppy/respond.js";
import { MAX_COMPLETION_TOKENS, type LlmUsage } from "./llm.js";

/** USD per 1M tokens, which equals micro-dollars per token. */
export interface ModelPrice {
  input: number;
  cachedInput: number;
  cacheWrite: number;
  output: number;
}

/** OpenAI standard pricing (developers.openai.com/api/docs/pricing, December 2026). */
export const MODEL_PRICES: Record<string, ModelPrice> = {
  "gpt-6.1-terra": { input: 1, cachedInput: 0.05, cacheWrite: 1.25, output: 5 },
  "gpt-6-luna": { input: 0.1, cachedInput: 0.01, cacheWrite: 0.125, output: 0.5 },
  "gpt-6.2-sol": { input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 10 },
  "gpt-6.3-astra": { input: 8, cachedInput: 0.4, cacheWrite: 10, output: 40 },
};

/** Unlisted models are costed at the most expensive listed rate so the budget errs on the safe side. */
const UNKNOWN_PRICE = MODEL_PRICES["gpt-6.3-astra"];

/** PEPPY_MODEL_PRICING="input,output[,cachedInput]" in USD per 1M tokens overrides the table. */
export function modelPrice(model: string, override?: string): ModelPrice {
  if (override) {
    const [input, output, cached] = override.split(",").map(Number);
    if (Number.isFinite(input) && Number.isFinite(output) && input >= 0 && output >= 0)
      return { input, output, cachedInput: Number.isFinite(cached) && cached >= 0 ? cached : input, cacheWrite: input * 1.25 };
  }
  return MODEL_PRICES[model] ?? UNKNOWN_PRICE;
}

export function usageCostMicros(usage: LlmUsage, price: ModelPrice): number {
  const cached = Math.min(usage.cachedInputTokens, usage.inputTokens);
  const written = Math.min(usage.cacheWriteTokens ?? 0, usage.inputTokens - cached);
  const plain = usage.inputTokens - cached - written;
  return Math.ceil(plain * price.input + cached * price.cachedInput + written * price.cacheWrite + usage.outputTokens * price.output);
}

/** Upper bound reserved before a call: generous input estimate at the cache-write rate plus the full output cap. */
export function reserveMicros(ctx: LlmContext, price: ModelPrice): number {
  const input = Math.ceil((ctx.system.length + ctx.user.length) / 3);
  return Math.ceil(input * Math.max(price.input, price.cacheWrite) + MAX_COMPLETION_TOKENS * price.output);
}

export type FailureKind = "credits" | "spend_limit" | "model_unavailable" | "auth" | "rate_limited" | "bad_request" | "provider" | "timeout" | "other";

const SPEND_LIMITS = new Set([
  "organization_spend_limit_exceeded",
  "project_spend_limit_exceeded",
  "api_key_spend_limit_exceeded",
  "organization_usage_limit_exceeded",
]);

export function failureKind(failure: LlmFailure | undefined, error?: string): FailureKind {
  if (!failure?.status) return error === "timeout" ? "timeout" : "other";
  const code = failure.code ?? "";
  if (SPEND_LIMITS.has(code)) return "spend_limit";
  if (code === "credit_balance_exhausted" || code === "insufficient_quota" || failure.type === "insufficient_quota") return "credits";
  if (code === "model_not_found" || failure.status === 404) return "model_unavailable";
  if (failure.status === 401 || failure.status === 403) return "auth";
  if (failure.status === 429) return "rate_limited";
  if (failure.status === 400) return "bad_request";
  if (failure.status >= 500) return "provider";
  return "other";
}

/** Failures that won't clear on the next request; AI calls pause briefly after them. */
export function pausesAi(kind: FailureKind): boolean {
  return kind === "credits" || kind === "spend_limit" || kind === "model_unavailable" || kind === "auth";
}
