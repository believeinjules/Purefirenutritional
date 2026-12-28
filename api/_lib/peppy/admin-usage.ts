/**
 * GET /api/admin/peppy-usage — Pepita AI budget, model status and the last 14 days of metrics.
 * Served by api/admin/[collection].ts behind admin auth.
 */
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAdmin } from "../admin-auth.js";
import { getAdminDb } from "../firebase.js";
import { serializeDoc } from "../serialize.js";
import { budgetConfig, dayOf, ledgerId } from "./budget.js";
import { resolveLlmConfig } from "./llm.js";

export async function handlePeppyUsage(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  const db = getAdminDb();
  if (!db) return res.status(503).json({ error: "Firebase Admin is not configured" });
  try {
    const now = Date.now();
    const budget = budgetConfig(process.env);
    const llm = resolveLlmConfig(process.env);
    const days = Array.from({ length: 14 }, (_, i) => dayOf(now - i * 864e5));
    const [ledger, ...daily] = await db.getAll(
      db.collection("peppy_budget").doc(ledgerId(budget.env, now)),
      ...days.map(d => db.collection("peppy_metrics").doc(`${budget.env}_${d}`))
    );
    const conversations = await db.collection("peppy_conversations").orderBy("updatedAt", "desc").limit(200).get();
    const costs = conversations.docs
      .filter(c => c.get("env") === budget.env)
      .map(c => Number(c.get("costMicros") ?? 0));
    const usd = (micros: number) => Math.round(micros / 100) / 10000;
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({
      env: budget.env,
      model: llm?.model ?? null,
      routineModel: llm?.routineModel ?? null,
      budget: {
        monthlyUSD: usd(budget.monthlyMicros),
        dailyUSD: usd(budget.dailyMicros),
        spentUSD: usd(Number(ledger.get("spentMicros") ?? 0)),
        calls: Number(ledger.get("calls") ?? 0),
        alerts: ledger.get("alerts") ?? {},
        pauseReason: Number(ledger.get("pauseUntil") ?? 0) > now ? ledger.get("pauseReason") : null,
      },
      conversations: {
        sampled: costs.length,
        averageUSD: costs.length ? usd(costs.reduce((a, b) => a + b, 0) / costs.length) : 0,
        maxUSD: costs.length ? usd(Math.max(...costs)) : 0,
      },
      days: daily.filter(d => d.exists).map(d => serializeDoc(d.id, d.data() ?? {})),
    });
  } catch (err) {
    console.error("[admin/peppy-usage]", err instanceof Error ? err.name : "unknown");
    return res.status(500).json({ error: "Failed to load Pepita usage" });
  }
}
