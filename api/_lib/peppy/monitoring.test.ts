import { describe, expect, it, vi } from "vitest";
import { failureKey, metricsUpdate, peppyEvent, recordPeppyMetrics } from "./monitoring";
import type { PeppyResponse } from "../../../shared/peppy/types";

const response = { mode: "fallback", summary: "private answer", topics: ["brain"], research: [], products: [] } as unknown as PeppyResponse;
const llmConfig = { provider: "openai" as const, model: "gpt-6.1-terra" };

describe("Pepita monitoring", () => {
  it("records API failures without answer content", () => {
    const event = peppyEvent({
      response,
      meta: { llm: "error", llmError: "LLM HTTP 404", llmFailure: { status: 404, code: "model_not_found" }, pubmedLive: 0 },
      llmConfig,
      ms: 10,
    });
    expect(event.outcome).toBe("fallback");
    expect(failureKey(event)).toBe("http_404_model_not_found");
    const update = metricsUpdate(event, "preview", new Date("2026-12-28T00:00:00Z"));
    expect(update.lastFailure).toMatchObject({ status: 404, code: "model_not_found", model: "gpt-6.1-terra" });
    expect(JSON.stringify(event)).not.toContain("private answer");
    expect(JSON.stringify(update)).not.toContain("private answer");
  });

  it("separates environments and never throws", async () => {
    const set = vi.fn(async () => Promise.reject(new Error("down")));
    const doc = vi.fn(() => ({ set }));
    const db = { collection: () => ({ doc }) };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const event = peppyEvent({ response, meta: { llm: "skipped", directReason: "shipping", pubmedLive: 0 }, llmConfig, ms: 1 });
    expect(event.outcome).toBe("direct");
    await recordPeppyMetrics(db as never, event, "preview", new Date("2026-12-28T00:00:00Z"));
    expect(doc).toHaveBeenCalledWith("preview_2026-12-28");
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
