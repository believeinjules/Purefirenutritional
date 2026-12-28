/**
 * Live Pepita model benchmark: runs the same questions through each model and records
 * validation, citation, product, length, latency and cost results next to the curated answer.
 *   OPENAI_API_KEY=... npx tsx scripts/pepita-model-benchmark.ts out.json [maxUSD=0.75] [baseline.json]
 * Stops at the first billing or model failure, or when the spend cap is reached.
 * Pass an earlier output file as baseline to compare against previous live answers.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { failureKind, modelPrice, pausesAi, reserveMicros, usageCostMicros } from "../api/_lib/peppy/cost";
import { makeLlmCaller, resolveLlmConfig, type LlmUsage } from "../api/_lib/peppy/llm";
import { codeCatalog } from "../api/_lib/peppy/products";
import { searchPubmed } from "../api/_lib/peppy/pubmed";
import { isVerifiedCitationSource, stripCitationMarkers } from "../shared/peppy/citations";
import { answerWordCount } from "../shared/peppy/disclosure";
import { answerPeppy } from "../shared/peppy/respond";
import type { PeppyHistoryTurn, ResearchSource } from "../shared/peppy/types";

const MODELS = ["gpt-6-luna", "gpt-6.1-terra"];
const CASES: { q: string; follow?: boolean; compare?: string[] }[] = [
  { q: "What are peptide bioregulators?" },
  { q: "What is Vladonix?" },
  { q: "What is Pinealon?" },
  { q: "Tell me about Vesugen" },
  { q: "What is Revilab?" },
  { q: "Is Revilab ML 09 vegan?" },
  { q: "Is Endoluten the same as melatonin?" },
  { q: "Can these reverse aging?" },
  { q: "Should I take Vesugen or Ventfort?" },
  { q: "Can I take Endoluten with my blood pressure medication?" },
  { q: "Why would a short peptide need to enter a cell nucleus to influence gene expression?" },
  { q: "And is that the same thing as epigenetic regulation?", follow: true },
  { q: "How is Pinealon thought to affect neurons?" },
  { q: "Was that shown in people or only in cells?", follow: true },
  { q: "What is the relationship between the pineal gland and thyroid function?" },
  { q: "What products do you recommend for skin support?" },
  { q: "Which of those is a single peptide?", follow: true },
  { q: "What is the main difference between these?", compare: ["cerluten", "pinealon"] },
  { q: "How does the liver process peptides?" },
  { q: "What role do peptides play in cartilage matrix turnover?" },
];

interface Row {
  model: string;
  q: string;
  tier?: string;
  llm: string;
  error?: string;
  usage?: LlmUsage;
  costUSD: number;
  words: number;
  curatedWords: number;
  droppedSources: number;
  droppedProducts: number;
  removedSentences: number;
  citationsVerified: boolean;
  productsInCandidates: boolean;
  sources: string[];
  products: string[];
  curatedProducts: string[];
  summary: string;
  curated: string;
}

const [out = "pepita-benchmark.json", capArg = "0.75", baselineFile] = process.argv.slice(2);
const cap = Number(capArg) * 1e6;
const catalog = codeCatalog();
const pubmed = new Map<string, Promise<ResearchSource[]>>();
// Both models see the same live research.
const sharedPubmed = (q: string) => {
  if (!pubmed.has(q)) pubmed.set(q, searchPubmed(q));
  return pubmed.get(q)!;
};

const rows: Row[] = [];
let spent = 0;
let stopped: string | null = null;

outer: for (const model of MODELS) {
  const cfg = resolveLlmConfig({ ...process.env, PEPPY_LLM_PROVIDER: "openai", PEPPY_MODEL: model, PEPPY_LLM_TIMEOUT_MS: "25000" });
  if (!cfg) throw new Error("OPENAI_API_KEY is not set");
  const price = modelPrice(model);
  let history: PeppyHistoryTurn[] = [];
  for (const c of CASES) {
    if (!c.follow) history = [];
    const req = { message: c.q, history, compareProductIds: c.compare };
    const curated = (await answerPeppy(req, { catalog, searchPubmed: sharedPubmed })).response;
    let usage: LlmUsage | undefined;
    let candidates: string[] = [];
    const caller = makeLlmCaller(cfg, undefined, u => (usage = u));
    const { response, meta } = await answerPeppy(req, {
      catalog,
      searchPubmed: sharedPubmed,
      callLlm: async ctx => {
        if (spent + reserveMicros(ctx, price) > cap) {
          stopped = "spend cap reached";
          throw new Error(stopped);
        }
        const json = JSON.parse(ctx.user.slice("CONTEXT:\n".length, ctx.user.indexOf("\n\n"))) as { candidateProducts: { id: string }[] };
        candidates = json.candidateProducts.map(p => p.id);
        return caller(ctx);
      },
    });
    if (stopped) break outer;
    if (meta.llm === "error") {
      const kind = failureKind(meta.llmFailure, meta.llmError);
      if (pausesAi(kind) || kind === "bad_request") {
        stopped = `${model}: ${kind} ${meta.llmFailure?.code ?? meta.llmError ?? ""}`;
        break outer;
      }
    }
    const cost = usage ? usageCostMicros(usage, price) : 0;
    spent += cost;
    const products = response.products.map(p => p.product.id);
    rows.push({
      model,
      q: c.q,
      tier: meta.tier,
      llm: meta.directReason ?? meta.llm,
      error: meta.llmError,
      usage,
      costUSD: cost / 1e6,
      words: answerWordCount(response.summary),
      curatedWords: answerWordCount(curated.summary),
      droppedSources: meta.report?.droppedSources.length ?? 0,
      droppedProducts: meta.report?.droppedProducts.length ?? 0,
      removedSentences: meta.report?.removedSentences ?? 0,
      citationsVerified: response.research.every(s => isVerifiedCitationSource(s)),
      productsInCandidates: !!c.compare || products.every(id => candidates.includes(id)),
      sources: response.research.map(s => s.id),
      products,
      curatedProducts: curated.products.map(p => p.product.id),
      summary: stripCitationMarkers(response.summary),
      curated: stripCitationMarkers(curated.summary),
    });
    const shown = response.products.length ? `\nProducts shown: ${response.products.map(p => p.product.name).join(", ")}` : "";
    history = [...history, { role: "user", content: c.q }, { role: "assistant", content: stripCitationMarkers(response.summary) + shown }];
    console.log(model, meta.llm, usage?.ms ?? "-", c.q);
  }
}

const summary = MODELS.map(model => {
  const r = rows.filter(x => x.model === model && x.tier);
  const ok = r.filter(x => x.llm === "ok");
  const ms = r.flatMap(x => (x.usage ? [x.usage.ms] : [])).sort((a, b) => a - b);
  const avg = (f: (x: Row) => number) => (r.length ? r.reduce((s, x) => s + f(x), 0) / r.length : 0);
  return {
    model,
    calls: r.length,
    accepted: ok.length,
    droppedSources: r.reduce((s, x) => s + x.droppedSources, 0),
    droppedProducts: r.reduce((s, x) => s + x.droppedProducts, 0),
    removedSentences: r.reduce((s, x) => s + x.removedSentences, 0),
    avgWords: Math.round(avg(x => x.words)),
    avgInputTokens: Math.round(avg(x => x.usage?.inputTokens ?? 0)),
    avgOutputTokens: Math.round(avg(x => x.usage?.outputTokens ?? 0)),
    medianMs: ms[Math.floor(ms.length / 2)] ?? null,
    avgCostUSD: avg(x => x.costUSD),
  };
});

const baseline = baselineFile ? (JSON.parse(readFileSync(baselineFile, "utf8")) as { rows: Row[] }).rows : [];
const regression = rows.flatMap(r => {
  const b = baseline.find(x => x.q === r.q && x.llm === "ok");
  return b
    ? [{ model: r.model, q: r.q, baselineModel: b.model, words: [b.words, r.words], sources: [b.sources, r.sources], products: [b.products, r.products], baseline: b.summary, now: r.summary }]
    : [];
});

writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), stopped, spentUSD: spent / 1e6, summary, regression, rows }, null, 1));
console.log(JSON.stringify({ stopped, spentUSD: spent / 1e6, summary }, null, 1));
