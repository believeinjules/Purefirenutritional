/**
 * Privacy-safe analytics helper for Compare with Pepita and Pepita interactions.
 * Emits ONLY canonical event names, product IDs, and counts — never raw user text,
 * health questions, symptoms, lot numbers, or personal identifiers.
 */

export type CompareAnalyticsEvent =
  | { name: "compare_add"; product_id: string; selection_count: number }
  | { name: "compare_open"; product_ids: string[]; selection_count: number; source: string }
  | { name: "compare_complete"; product_ids: string[]; selection_count: number }
  | { name: "evidence_source_open"; product_id: string; source_id: string }
  | { name: "pepita_mode_open"; mode: "chat" | "compare" };

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

export function trackCompareEvent(event: CompareAnalyticsEvent): void {
  if (typeof window === "undefined" || typeof window.gtag !== "function") return;
  try {
    const { name, ...params } = event;
    const safeParams: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(params)) {
      if (Array.isArray(v)) {
        safeParams[k] = v.join(",");
      } else if (typeof v === "string" || typeof v === "number") {
        safeParams[k] = v;
      }
    }
    window.gtag("event", name, safeParams);
  } catch {
    // Analytics must never interrupt shopping or comparison flows.
  }
}
