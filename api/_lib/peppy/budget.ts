/**
 * Server-side Pepita spending limits, kept in Firestore so every function instance shares them.
 *   peppy_budget/{env}_{YYYY-MM}          monthly ledger (production, preview and development apart)
 *   peppy_client_usage/{env}_{day}_{hash} paid AI calls per hashed client per day
 * Each call reserves its worst-case cost in a transaction before it runs and settles the actual
 * cost afterwards, so concurrent requests can't overshoot the limit together.
 */
import { randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";

export type PeppyEnv = "production" | "preview" | "development";
export const BUDGET_ALERTS = [50, 75, 90] as const;
const RESERVATION_TTL_MS = 2 * 60 * 1000;
export const PAUSE_MS = 10 * 60 * 1000;

export interface BudgetConfig {
  env: PeppyEnv;
  monthlyMicros: number;
  dailyMicros: number;
  clientDailyCalls: number;
}

export function peppyEnv(env: Record<string, string | undefined>): PeppyEnv {
  return env.VERCEL_ENV === "production" || env.VERCEL_ENV === "preview" ? env.VERCEL_ENV : "development";
}

function usd(v: string | undefined, fallback: number): number {
  if (v === undefined || v.trim() === "") return fallback;
  const n = Number(v);
  // An unreadable limit must not open spending up.
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function budgetConfig(env: Record<string, string | undefined>): BudgetConfig {
  const which = peppyEnv(env);
  const monthly = which === "production" ? usd(env.PEPPY_MONTHLY_BUDGET_USD, 10) : usd(env.PEPPY_NONPROD_MONTHLY_BUDGET_USD, 1);
  const daily = which === "production" ? usd(env.PEPPY_DAILY_BUDGET_USD, monthly * 0.2) : monthly;
  const calls = Number(env.PEPPY_CLIENT_DAILY_AI_LIMIT);
  return {
    env: which,
    monthlyMicros: Math.round(monthly * 1e6),
    dailyMicros: Math.round(Math.min(daily, monthly) * 1e6),
    clientDailyCalls: Number.isInteger(calls) && calls > 0 ? calls : 30,
  };
}

export interface Ledger {
  spentMicros: number;
  calls: number;
  day: string;
  daySpentMicros: number;
  reservations: Record<string, { micros: number; at: number }>;
  alerts: Record<string, number>;
  pauseUntil?: number;
  pauseReason?: string;
  modelsCheckedDay?: string;
}

export const monthOf = (now: number) => new Date(now).toISOString().slice(0, 7);
export const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);
export const ledgerId = (env: PeppyEnv, now: number) => `${env}_${monthOf(now)}`;

function normalizeLedger(raw: Partial<Ledger> | undefined, now: number): Ledger {
  const day = dayOf(now);
  const l: Ledger = {
    spentMicros: raw?.spentMicros ?? 0,
    calls: raw?.calls ?? 0,
    day,
    daySpentMicros: raw?.day === day ? (raw.daySpentMicros ?? 0) : 0,
    reservations: { ...raw?.reservations },
    alerts: { ...raw?.alerts },
    ...(raw?.pauseUntil ? { pauseUntil: raw.pauseUntil, pauseReason: raw.pauseReason ?? "unknown" } : {}),
    ...(raw?.modelsCheckedDay ? { modelsCheckedDay: raw.modelsCheckedDay } : {}),
  };
  // A reservation left by a crashed request is charged in full.
  for (const [id, r] of Object.entries(l.reservations)) {
    if (now - r.at > RESERVATION_TTL_MS) {
      l.spentMicros += r.micros;
      l.daySpentMicros += r.micros;
      delete l.reservations[id];
    }
  }
  return l;
}

const reserved = (l: Ledger) => Object.values(l.reservations).reduce((s, r) => s + r.micros, 0);

export type BlockReason = "budget_monthly" | "budget_daily" | "client_limit" | "paused" | "budget_unavailable";

export type Reservation = { ok: true; id: string; ledger: string } | { ok: false; reason: BlockReason };

/** Pure reservation step. */
export function reserveIn(
  raw: Partial<Ledger> | undefined,
  clientCalls: number,
  cfg: BudgetConfig,
  micros: number,
  now: number,
  id: string
): { ledger: Ledger; result: Reservation } {
  const ledger = normalizeLedger(raw, now);
  const held = reserved(ledger);
  const block = (reason: BlockReason) => ({ ledger, result: { ok: false as const, reason } });
  if (ledger.pauseUntil && ledger.pauseUntil > now) return block("paused");
  if (ledger.spentMicros + held + micros > cfg.monthlyMicros) return block("budget_monthly");
  if (ledger.daySpentMicros + held + micros > cfg.dailyMicros) return block("budget_daily");
  if (clientCalls >= cfg.clientDailyCalls) return block("client_limit");
  ledger.reservations[id] = { micros, at: now };
  return { ledger, result: { ok: true, id, ledger: ledgerId(cfg.env, now) } };
}

export interface Settlement {
  micros: number;
  pause?: string;
  /** One-off alert key (e.g. "credits_2026-12-27"). */
  incident?: string;
  checkModels?: boolean;
}

export interface Settled {
  spentMicros: number;
  thresholds: number[];
  incident: boolean;
  checkModels: boolean;
}

/** Pure settlement step; claims any newly crossed alert thresholds. */
export function settleIn(raw: Partial<Ledger> | undefined, id: string, s: Settlement, cfg: BudgetConfig, now: number): { ledger: Ledger; result: Settled } {
  const ledger = normalizeLedger(raw, now);
  if (ledger.reservations[id]) {
    delete ledger.reservations[id];
    ledger.spentMicros += s.micros;
    ledger.daySpentMicros += s.micros;
  }
  if (s.micros > 0) ledger.calls += 1;
  const thresholds: number[] = [];
  if (cfg.monthlyMicros > 0) {
    for (const t of BUDGET_ALERTS) {
      if (!ledger.alerts[t] && ledger.spentMicros >= (cfg.monthlyMicros * t) / 100) {
        ledger.alerts[t] = now;
        thresholds.push(t);
      }
    }
  }
  if (s.pause) {
    ledger.pauseUntil = now + PAUSE_MS;
    ledger.pauseReason = s.pause;
  }
  const incident = !!s.incident && !ledger.alerts[s.incident];
  if (incident && s.incident) ledger.alerts[s.incident] = now;
  const checkModels = !!s.checkModels && ledger.modelsCheckedDay !== ledger.day;
  if (checkModels) ledger.modelsCheckedDay = ledger.day;
  return { ledger, result: { spentMicros: ledger.spentMicros, thresholds, incident, checkModels } };
}

export interface BudgetStore {
  reserve(cfg: BudgetConfig, client: string, micros: number, now: number): Promise<Reservation>;
  settle(cfg: BudgetConfig, r: { id: string; ledger: string }, s: Settlement, now: number): Promise<Settled>;
}

export function firestoreBudgetStore(db: Firestore): BudgetStore {
  return {
    reserve(cfg, client, micros, now) {
      const ref = db.collection("peppy_budget").doc(ledgerId(cfg.env, now));
      const clientRef = db.collection("peppy_client_usage").doc(`${cfg.env}_${dayOf(now)}_${client}`);
      const id = randomUUID();
      return db.runTransaction(async tx => {
        const [snap, clientSnap] = await Promise.all([tx.get(ref), tx.get(clientRef)]);
        const calls = Number(clientSnap.get("calls") ?? 0);
        const { ledger, result } = reserveIn(snap.data() as Partial<Ledger> | undefined, calls, cfg, micros, now, id);
        if (result.ok) {
          tx.set(ref, { ...ledger, env: cfg.env, limitMicros: cfg.monthlyMicros, updatedAt: new Date(now) });
          tx.set(clientRef, { calls: calls + 1, expiresAt: new Date(now + 2 * 864e5) });
        }
        return result;
      });
    },
    settle(cfg, r, s, now) {
      const ref = db.collection("peppy_budget").doc(r.ledger);
      return db.runTransaction(async tx => {
        const snap = await tx.get(ref);
        const { ledger, result } = settleIn(snap.data() as Partial<Ledger> | undefined, r.id, s, cfg, now);
        tx.set(ref, { ...ledger, env: cfg.env, limitMicros: cfg.monthlyMicros, updatedAt: new Date(now) });
        return result;
      });
    },
  };
}

/** Process-local ledger for local development and tests. */
export function memoryBudgetStore(): BudgetStore & { ledgers: Map<string, Ledger> } {
  const ledgers = new Map<string, Ledger>();
  const clients = new Map<string, number>();
  return {
    ledgers,
    async reserve(cfg, client, micros, now) {
      const key = ledgerId(cfg.env, now);
      const ck = `${cfg.env}_${dayOf(now)}_${client}`;
      const calls = clients.get(ck) ?? 0;
      const { ledger, result } = reserveIn(ledgers.get(key), calls, cfg, micros, now, randomUUID());
      ledgers.set(key, ledger);
      if (result.ok) clients.set(ck, calls + 1);
      return result;
    },
    async settle(cfg, r, s, now) {
      const { ledger, result } = settleIn(ledgers.get(r.ledger), r.id, s, cfg, now);
      ledgers.set(r.ledger, ledger);
      return result;
    },
  };
}
