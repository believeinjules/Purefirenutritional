/**
 * LLM provider adapter (plain fetch, no SDK). Configured entirely by env vars:
 *   PEPPY_LLM_PROVIDER  openai | xai | gemini | none   (default: first provider with a key set)
 *   PEPPY_MODEL         model id for scientific and general answers (defaults below)
 *   PEPPY_ROUTINE_MODEL model id for routine questions (default gpt-6-luna on OpenAI)
 *   PEPPY_ROUTINE_ROUTING on | off (default on for OpenAI; other providers need on and PEPPY_ROUTINE_MODEL)
 *   PEPPY_PROMPT_CACHE  on | off (default on; off disables OpenAI prompt caching)
 *   OPENAI_API_KEY / XAI_API_KEY / GEMINI_API_KEY
 *   PEPPY_LLM_TIMEOUT_MS (default 15000)
 * No key → null → the endpoint serves the deterministic answer (never an error).
 */
import type { LlmContext } from "../../../shared/peppy/prompt.js";
import type { LlmFailure } from "../../../shared/peppy/respond.js";

export type LlmProvider = "openai" | "xai" | "gemini";

export interface LlmConfig {
  provider: LlmProvider;
  model: string;
  apiKey: string;
  timeoutMs: number;
  /** Cheaper model for routine questions; absent while routine routing is off. */
  routineModel?: string;
  promptCache?: boolean;
}

export const DEFAULT_ROUTINE_MODEL = "gpt-6-luna";
export const MAX_COMPLETION_TOKENS = 3000;

export const DEFAULT_MODELS: Record<LlmProvider, string> = {
  // OpenAI's listed replacement for gpt-5-mini, which was shut down on 2026-12-11.
  openai: "gpt-6.1-terra",
  xai: "grok-4.7",
  gemini: "gemini-flash-latest",
};

const KEY_ENV: Record<LlmProvider, string> = {
  openai: "OPENAI_API_KEY",
  xai: "XAI_API_KEY",
  gemini: "GEMINI_API_KEY",
};

export function resolveLlmConfig(
  env: Record<string, string | undefined> = process.env
): LlmConfig | null {
  const requested = (env.PEPPY_LLM_PROVIDER ?? "").trim().toLowerCase();
  if (requested === "none" || requested === "off") return null;
  const order: LlmProvider[] = ["openai", "xai", "gemini"];
  const provider = (order as string[]).includes(requested)
    ? (requested as LlmProvider)
    : order.find(p => !!env[KEY_ENV[p]]?.trim());
  if (!provider) return null;
  const apiKey = env[KEY_ENV[provider]]?.trim();
  if (!apiKey) return null;
  const timeout = Number(env.PEPPY_LLM_TIMEOUT_MS);
  const routing = env.PEPPY_ROUTINE_ROUTING?.trim().toLowerCase();
  const routineModel =
    provider === "openai"
      ? routing === "off" ? undefined : env.PEPPY_ROUTINE_MODEL?.trim() || DEFAULT_ROUTINE_MODEL
      : routing === "on" ? env.PEPPY_ROUTINE_MODEL?.trim() || undefined : undefined;
  return {
    provider,
    model: env.PEPPY_MODEL?.trim() || DEFAULT_MODELS[provider],
    apiKey,
    timeoutMs:
      Number.isFinite(timeout) && timeout >= 2000 && timeout <= 25000
        ? timeout
        : 15000,
    ...(routineModel ? { routineModel } : {}),
    ...(env.PEPPY_PROMPT_CACHE?.trim().toLowerCase() === "off" ? { promptCache: false } : {}),
  };
}

/** The config for one question: the routine model only for routine questions when enabled. */
export function configForTier(cfg: LlmConfig, tier: "routine" | "complex" | undefined): LlmConfig {
  return tier === "routine" && cfg.routineModel ? { ...cfg, model: cfg.routineModel } : cfg;
}

/** GPT-5.6 and later bill cache writes, so only the stable instructions are cached. */
function explicitCaching(cfg: LlmConfig): boolean {
  return cfg.provider === "openai" && /^gpt-(?:5\.[6-9]|[6-9]|\d{2,})/.test(cfg.model);
}

type FetchLike = (
  url: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body: string;
    signal: AbortSignal;
  }
) => Promise<{
  ok: boolean;
  status: number;
  headers?: { get(name: string): string | null };
  json(): Promise<unknown>;
}>;

/** Reasoning models are slow at default effort; keep it low for a chat widget. */
function reasoningParams(cfg: LlmConfig): Record<string, unknown> {
  if (cfg.provider === "openai" && /^(gpt-5|gpt-6|o\d)/.test(cfg.model))
    return { reasoning_effort: "low" };
  if (cfg.provider === "xai" && /^grok-4\.(?:[5-9]|\d{2})/.test(cfg.model))
    return { reasoning_effort: "low" };
  return {};
}

export function buildRequest(
  cfg: LlmConfig,
  ctx: LlmContext,
  safetyId?: string
): { url: string; headers: Record<string, string>; body: unknown } {
  if (cfg.provider === "gemini") {
    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`,
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": cfg.apiKey,
      },
      body: {
        systemInstruction: { parts: [{ text: ctx.system }] },
        contents: [{ role: "user", parts: [{ text: ctx.user }] }],
        generationConfig: {
          responseMimeType: "application/json",
          maxOutputTokens: 2048,
        },
      },
    };
  }
  const base =
    cfg.provider === "xai"
      ? "https://api.x.ai/v1"
      : "https://api.openai.com/v1";
  return {
    url: `${base}/chat/completions`,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: {
      model: cfg.model,
      messages: explicitCaching(cfg)
        ? [
            {
              role: "developer",
              content: [
                {
                  type: "text",
                  text: ctx.system,
                  ...(cfg.promptCache === false ? {} : { prompt_cache_breakpoint: { mode: "explicit" } }),
                },
              ],
            },
            { role: "user", content: ctx.user },
          ]
        : [
            { role: "system", content: ctx.system },
            { role: "user", content: ctx.user },
          ],
      ...(explicitCaching(cfg) ? { prompt_cache_options: { mode: "explicit", ttl: "30m" } } : {}),
      ...(cfg.provider === "openai" && safetyId ? { safety_identifier: safetyId } : {}),
      response_format: { type: "json_object" },
      max_completion_tokens: MAX_COMPLETION_TOKENS,
      ...reasoningParams(cfg),
    },
  };
}

export function extractText(cfg: LlmConfig, payload: unknown): string {
  if (cfg.provider === "gemini") {
    const parts = (
      payload as {
        candidates?: { content?: { parts?: { text?: unknown }[] } }[];
      }
    )?.candidates?.[0]?.content?.parts;
    return Array.isArray(parts)
      ? parts.map(p => (typeof p?.text === "string" ? p.text : "")).join("")
      : "";
  }
  const content = (
    payload as { choices?: { message?: { content?: unknown } }[] }
  )?.choices?.[0]?.message?.content;
  return typeof content === "string" ? content : "";
}

export interface LlmUsage {
  inputTokens: number;
  cachedInputTokens: number;
  cacheWriteTokens?: number;
  outputTokens: number;
  reasoningTokens: number;
  ms: number;
  finishReason?: string;
}

const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export function extractUsage(cfg: LlmConfig, payload: unknown, ms: number): LlmUsage {
  const p = (payload ?? {}) as {
    usage?: {
      prompt_tokens?: unknown;
      completion_tokens?: unknown;
      prompt_tokens_details?: { cached_tokens?: unknown; cache_write_tokens?: unknown };
      completion_tokens_details?: { reasoning_tokens?: unknown };
    };
    usageMetadata?: { promptTokenCount?: unknown; candidatesTokenCount?: unknown; cachedContentTokenCount?: unknown; thoughtsTokenCount?: unknown };
    choices?: { finish_reason?: unknown }[];
    candidates?: { finishReason?: unknown }[];
  };
  if (cfg.provider === "gemini") {
    const u = p.usageMetadata ?? {};
    const finish = p.candidates?.[0]?.finishReason;
    return {
      inputTokens: count(u.promptTokenCount),
      cachedInputTokens: count(u.cachedContentTokenCount),
      outputTokens: count(u.candidatesTokenCount),
      reasoningTokens: count(u.thoughtsTokenCount),
      ms,
      ...(typeof finish === "string" ? { finishReason: finish } : {}),
    };
  }
  const u = p.usage ?? {};
  const finish = p.choices?.[0]?.finish_reason;
  return {
    inputTokens: count(u.prompt_tokens),
    cachedInputTokens: count(u.prompt_tokens_details?.cached_tokens),
    cacheWriteTokens: count(u.prompt_tokens_details?.cache_write_tokens),
    outputTokens: count(u.completion_tokens),
    reasoningTokens: count(u.completion_tokens_details?.reasoning_tokens),
    ms,
    ...(typeof finish === "string" ? { finishReason: finish } : {}),
  };
}

/** Short, secret-free text for logs. */
function safeLogText(v: unknown, apiKey: string, max: number): string | undefined {
  if (typeof v !== "string" && typeof v !== "number") return undefined;
  const text = String(v)
    .split(apiKey)
    .join("[redacted]")
    .replace(/\b(?:sk|xai|AIza)[-_A-Za-z0-9*]{6,}/g, "[redacted]")
    .replace(/\s+/g, " ")
    .trim();
  return text ? text.slice(0, max) : undefined;
}

export class LlmHttpError extends Error {
  readonly failure: LlmFailure;
  constructor(failure: LlmFailure) {
    super(`LLM HTTP ${failure.status}`);
    this.name = "LlmHttpError";
    this.failure = failure;
  }
}

async function readFailure(cfg: LlmConfig, res: Awaited<ReturnType<FetchLike>>): Promise<LlmFailure> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // Non-JSON error bodies still report the status.
  }
  const raw = (body as { error?: unknown } | null)?.error;
  const err = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const code = safeLogText(err.code, cfg.apiKey, 60);
  const type = safeLogText(err.type ?? err.status, cfg.apiKey, 60);
  const message = safeLogText(typeof raw === "string" ? raw : err.message, cfg.apiKey, 240);
  const requestId = safeLogText(res.headers?.get("x-request-id"), cfg.apiKey, 80);
  return {
    status: res.status,
    ...(code ? { code } : {}),
    ...(type ? { type } : {}),
    ...(message ? { message } : {}),
    ...(requestId ? { requestId } : {}),
  };
}

export function makeLlmCaller(
  cfg: LlmConfig,
  fetchImpl: FetchLike = globalThis.fetch as unknown as FetchLike,
  onUsage?: (usage: LlmUsage) => void,
  safetyId?: string
) {
  return async (ctx: LlmContext): Promise<string> => {
    const req = buildRequest(cfg, ctx, safetyId);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), cfg.timeoutMs);
    const started = Date.now();
    try {
      const res = await fetchImpl(req.url, {
        method: "POST",
        headers: req.headers,
        body: JSON.stringify(req.body),
        signal: ctrl.signal,
      });
      if (!res.ok) throw new LlmHttpError(await readFailure(cfg, res));
      const payload = await res.json();
      onUsage?.(extractUsage(cfg, payload, Date.now() - started));
      const text = extractText(cfg, payload);
      if (!text) throw new Error("LLM returned no text");
      return text;
    } finally {
      clearTimeout(timer);
    }
  };
}
