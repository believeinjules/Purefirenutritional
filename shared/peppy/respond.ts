/**
 * Runtime-agnostic Pepita pipeline: analyse → (live PubMed) → deterministic draft →
 * (LLM + validation) → response. The server passes PubMed/LLM adapters; the browser
 * fallback calls it with none and gets the curated deterministic answer.
 */
import { ensureProductNotes, PRODUCT_NOTES_HEADING } from "./product-notes.js";
import { withoutHiddenProducts } from "../hidden-products.js";
import {
  acceptedScienceOffer,
  analyze,
  composeFallback,
  pickSources,
  type Analysis, fairOrder } from "./engine.js";
import { buildLlmContext, type LlmContext } from "./prompt.js";
import { applyRelatedTopics } from "./related-topics.js";
import { validateLlmAnswer, type ValidationReport } from "./validate.js";
import { isCompliantEvidenceNote, isCompliantProductCopy } from "./claims.js";
import {
  PEPPY_LIMITS,
  type PeppyHistoryTurn,
  type PeppyProfile,
  type PeppyProduct,
  type PeppyProductSuggestion,
  type PeppyResponse,
  type ResearchSource,
} from "./types.js";
import { productAlternatives, productFamily, productResearch, productWhyFromCatalog, protocolLine } from "./engine.js";
import { sanitizeCompareIds } from "../compare.js";
import { aiTier, curatedNeedsAi, isCacheableQuestion, lookupReason, type AiTier } from "./routing.js";
import { composeCompareAnswer, mentionsAllComparedProducts } from "./compare-answer.js";
import { questionDepth, type AnswerDepth } from "./disclosure.js";
import { cardRelevance, meaningfulScience, productIntentFor, readerLevel } from "./communication.js";
import { discoveryAnswer, discoveryCandidates, isWellnessShopping, wellnessAnswer } from "./discovery.js";
import { withIngredientCautions } from "./safety.js";
import { regulatoryDocumentAnswer } from "./regulatory-documents.js";
import { withBioregulatorSafety } from "./bioregulator-answer.js";
import { BIOREGULATOR_BATCH_IDS } from "../bioregulator-safety.js";
import { cardFindingsFor, withCardScience } from "./card-science.js";
import { conditionTopic, isMedicalContext, medicalContextProducts, medicalDiscoveryAllowed, presentProducts, scienceKind } from "./presentation.js";
import { citedSourcesOnly, scoreCitation, stripCitationMarkers } from "./citations.js";
import { PRODUCT_EVIDENCE, TOPICS_BY_ID } from "./topics.js";
import { matchGold } from "./gold.js";

/** Only short plain strings in known slots (the profile comes from the browser). */
export function sanitizeProfile(p: unknown): PeppyProfile | undefined {
  if (!p || typeof p !== "object") return undefined;
  const r = p as Record<string, unknown>;
  const str = (v: unknown) =>
    typeof v === "string" && v.trim() && v.length <= 40 ? v.replace(/[^\w +/-]/g, "").trim() : undefined;
  const goal = r.goal === "prevention" || r.goal === "recovery" || r.goal === "existing" ? r.goal : undefined;
  const out: PeppyProfile = { goal, duration: str(r.duration), age: str(r.age), activity: str(r.activity), area: str(r.area) };
  (Object.keys(out) as (keyof PeppyProfile)[]).forEach(k => out[k] === undefined && delete out[k]);
  return Object.keys(out).length ? out : undefined;
}

export interface PeppyDeps {
  catalog: Map<string, PeppyProduct>;
  /** Live PubMed search; must resolve (never throw) within its own timeout. */
  searchPubmed?: (query: string) => Promise<ResearchSource[]>;
  /** LLM call returning raw JSON text; may throw (timeout, HTTP error) → fallback. */
  callLlm?: (ctx: LlmContext, route?: LlmRoute) => Promise<string>;
}

export interface LlmRoute {
  tier: AiTier;
  /** The question is impersonal and standalone, so its answer may be reused. */
  cacheable: boolean;
}

/** Details an LLM adapter may attach to the error it throws. */
export interface LlmFailure {
  status?: number;
  code?: string;
  type?: string;
  message?: string;
  requestId?: string;
}

export interface PeppyMeta {
  llm: "not-configured" | "skipped" | "ok" | "invalid" | "error";
  /** Why the LLM call failed, e.g. "LLM HTTP 401" or "timeout" (never user text). */
  llmError?: string;
  /** Provider failure details for internal monitoring (never user text or secrets). */
  llmFailure?: LlmFailure;
  /** Why the LLM was intentionally not consulted (safety, store policy, curated answer, ...). */
  directReason?: string;
  /** AI tier chosen for this question. */
  tier?: AiTier;
  pubmedLive: number;
  report?: ValidationReport;
}

const STOP = new Set(
  "a an and are as at be but by can could did do does for from had has have how i if in into is it its me my of on or our should so than that the their them then there these they this to too was we what when where which who why will with would you your about any some just really very much many more most also been being get got take taking use using help helps good best".split(
    " "
  )
);

/** Keyword PubMed query from a free-text question (used only when no curated topic matched). */
export function keywordQuery(message: string): string | null {
  const words = message
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter(w => w.length > 2 && !STOP.has(w));
  const unique = Array.from(new Set(words)).slice(0, 4);
  return unique.length >= 1 ? unique.join(" AND ") : null;
}

export function wantsLivePubmed(analysis: Analysis): string | null {
  if (analysis.redFlag || analysis.offTopic || analysis.greeting) return null;
  if (analysis.shippingQuestion && !analysis.safetyKind) return null;
  // Product-suggestion answers always get a live lookup.
  if (analysis.productsAllowed && analysis.pubmedQueries.length)
    return analysis.pubmedQueries[0];
  if (
    analysis.safetyKind &&
    analysis.safetyKind !== "side-effects" &&
    analysis.safetyKind !== "combination"
  )
    return null;
  if (analysis.pubmedQueries.length) return analysis.pubmedQueries[0];
  if (analysis.topics.length === 0 && analysis.mentioned.length === 0)
    return keywordQuery(analysis.message);
  return null;
}

/** Product candidates the LLM may choose from (already guard- and claim-checked). */
/** How many fairly-ordered candidates the model may choose from (it picks at most maxProducts). */
export const LLM_CANDIDATE_POOL = 8;

export function llmCandidates(
  analysis: Analysis,
  catalog: Map<string, PeppyProduct>,
  draft: PeppyResponse
): PeppyProductSuggestion[] {
  if (!analysis.productsAllowed) return [];
  if (isMedicalContext(analysis)) return medicalDiscoveryAllowed(analysis) ? medicalContextProducts(analysis, catalog) : [];
  if (!analysis.continuation && scienceKind(analysis)) return [];
  const out: PeppyProductSuggestion[] = [...draft.products];
  const add = (s: PeppyProductSuggestion) => {
    if (out.length >= LLM_CANDIDATE_POOL || out.some(o => o.product.id === s.product.id)) return;
    if (
      !s.product.inStock ||
      !isCompliantProductCopy(s.why) ||
      !isCompliantEvidenceNote(s.evidenceNote)
    )
      return;
    out.push({
      ...s,
      family: s.family ?? productFamily(s.product.id, s.product.category),
      protocol: s.protocol ?? protocolLine(s.product.id),
      research: s.research ?? productResearch(s.product.id),
      alternatives: s.alternatives ?? productAlternatives(s.product.id),
    });
  };
  if (!analysis.mentioned.length && !analysis.topics.length) for (const c of discoveryCandidates(analysis.message, catalog)) add(c);
  const topic = analysis.topics[0];
  // "Oxidative stress" is a cellular process, not everyday stress.
  const oxidative = topic?.id === "stress" && /\boxidative stress\b/i.test(analysis.message) && analysis.mentioned.length > 0;
  if (oxidative) out.splice(0, out.length, ...out.filter(s => analysis.mentioned.some(p => p.id === s.product.id)));
  if (topic && topic.productPolicy !== "never" && !oxidative) {
    for (const tp of fairOrder(topic.products)) {
      const product = catalog.get(tp.id);
      if (product) add({ product, why: cardRelevance(tp.why), evidenceNote: tp.evidenceNote, tissue: tp.tissue, family: tp.family });
    }
  }
  // A second subject in the same question can bring its own related product.
  const second = analysis.topics[1];
  if (second && second.productPolicy !== "never" && analysis.mentioned.length === 0) {
    const tp = fairOrder(second.products).find(p => catalog.get(p.id)?.inStock);
    const product = tp && catalog.get(tp.id);
    if (tp && product) add({ product, why: cardRelevance(tp.why), evidenceNote: tp.evidenceNote, tissue: tp.tissue, family: tp.family });
  }
  for (const product of analysis.mentioned) {
    add({
      product,
      why: productWhyFromCatalog(product, topic),
      evidenceNote:
        "This finished product hasn't been tested in published trials; any research is on its ingredients.",
    });
  }
  return out;
}

async function answerPeppyUnfiltered(
  req: {
    message: string;
    history?: PeppyHistoryTurn[];
    productId?: string;
    compareProductIds?: string[];
    usedSuggestions?: string[];
    profile?: PeppyProfile;
  },
  deps: PeppyDeps
): Promise<{ response: PeppyResponse; analysis: Analysis; meta: PeppyMeta }> {
  const history = (req.history ?? [])
    .filter(
      h =>
        h &&
        (h.role === "user" || h.role === "assistant") &&
        typeof h.content === "string"
    )
    .slice(-PEPPY_LIMITS.maxHistoryTurns)
    .map(h => ({
      role: h.role,
      content: h.content.slice(0, PEPPY_LIMITS.maxHistoryChars),
    }));
  const analysis = analyze({
    message: req.message,
    history,
    catalog: deps.catalog,
    contextProductId: req.productId,
    profile: sanitizeProfile(req.profile),
  });
  const meta: PeppyMeta = {
    llm: "skipped",
    pubmedLive: 0,
  };

  const compareIds = sanitizeCompareIds(req.compareProductIds);
  // Broad shopping questions are answered by matching the catalog directly.
  const discovery = compareIds.length >= 2 || req.productId ? null : discoveryAnswer(analysis, deps.catalog);
  if (discovery) {
    meta.directReason = "discovery";
    return { response: ensureProductNotes(discovery), analysis, meta };
  }

  let live: ResearchSource[] = [];
  const query = wantsLivePubmed(analysis);
  if (query && deps.searchPubmed) {
    try {
      live = await deps.searchPubmed(query);
    } catch {
      live = [];
    }
  }
  meta.pubmedLive = live.length;

  // Don't offer "ask next" chips the user has already asked.
  const asked = [
    ...(req.usedSuggestions ?? []),
    ...history.filter(h => h.role === "user").map(h => h.content),
  ];
  const compareDraft =
    compareIds.length >= 2 && !analysis.redFlag && analysis.safetyKind !== "disease"
      ? composeCompareAnswer(req.message, compareIds, deps.catalog)
      : null;
  // Related-question note on the draft too, so the LLM context can see it (re-applied after the rewrite).
  const draft = compareDraft
    ? compareDraft
    : applyRelatedTopics(composeFallback(analysis, deps.catalog, live, asked), analysis, deps.catalog);

  // A general wellness shopping question with no dedicated answer is matched against the catalog.
  const wellness = !compareDraft && !req.productId && isWellnessShopping(analysis) &&
    (!draft.gold || matchGold(analysis.message)?.intent === "symptom") && !draft.layout &&
    !analysis.topics.some(t => /^(?:epitalon|course-protocols|khavinson-evidence|bioregulators|revilab-)/.test(t.id))
    ? wellnessAnswer(analysis, deps.catalog) : null;
  if (wellness) {
    meta.directReason = "discovery";
    return { response: ensureProductNotes(wellness), analysis, meta };
  }

  const directReason = analysis.redFlag
    ? "urgent"
    : analysis.safetyKind === "pregnancy" ||
        analysis.safetyKind === "pediatric" ||
        analysis.safetyKind === "drug-replacement" ||
        analysis.safetyKind === "disease"
      ? `safety:${analysis.safetyKind}`
      : analysis.shippingQuestion
        ? "shipping"
        : draft.gold && !curatedNeedsAi(analysis, draft)
          ? "curated"
          : !compareDraft && analysis.offTopic
            ? "off-topic"
            : !compareDraft && analysis.greeting
              ? "greeting"
              : !compareDraft && !draft.gold
                ? (lookupReason(analysis, draft) ?? undefined)
                : undefined;
  if (directReason) {
    meta.directReason = directReason;
    return { response: ensureProductNotes(draft), analysis, meta };
  }
  // From here on a live AI answer was expected; any fallback is flagged for the reader.
  const fallback = () => ({ response: ensureProductNotes({ ...draft, aiUnavailable: true }), analysis, meta });
  if (!deps.callLlm) {
    meta.llm = "not-configured";
    return fallback();
  }

  // Wider source pool for the model: draft citations + remaining topic sources + live results.
  const condition = conditionTopic(analysis.message);
  // Ingredient-specific research on a named product that speaks to the question.
  const ingredientIds = analysis.mentioned.flatMap(p => cardFindingsFor(p).filter(f => f.subject.test(analysis.message)).map(f => f.sourceId));
  const ids = [
    ...draft.research.map(s => s.id),
    ...ingredientIds,
    ...analysis.mentioned.flatMap(p => PRODUCT_EVIDENCE[p.id]?.sourceIds ?? []),
    ...(condition ? TOPICS_BY_ID.get(condition)?.sourceIds ?? [] : []),
    ...(condition === "thyroid" && analysis.mentioned.some(p => p.id === "endoluten") ? ["pmid:19024016"] : []),
    ...analysis.topics.slice(0, 2).flatMap(t => t.sourceIds),
  ];
  const pool = pickSources(Array.from(new Set(ids)), live, 16);
  // Offer the studies closest to the question first.
  const sources = pool
    .map((s, i) => ({ s, i, score: scoreCitation(analysis.message, s).score + (ingredientIds.includes(s.id) ? 3 : 0) }))
    .sort((x, y) => y.score - x.score || x.i - y.i)
    .slice(0, 8)
    .map(x => x.s);
  const candidates = compareDraft ? draft.products : llmCandidates(analysis, deps.catalog, draft);
  const offered = compareDraft ? null : acceptedScienceOffer(analysis);
  const ctx = buildLlmContext({
    analysis: offered ? { ...analysis, message: offered } : analysis,
    sources,
    candidates,
    draft,
    history,
    contextProductName: req.productId
      ? deps.catalog.get(req.productId)?.name
      : undefined,
    compareProductIds: compareDraft ? compareIds : undefined,
    catalog: deps.catalog,
  });
  try {
    meta.tier = offered || draft.gold || isMedicalContext(analysis) ? "complex" : aiTier(analysis, !!compareDraft);
    const cacheable = !offered && !draft.gold && !req.usedSuggestions?.length && isCacheableQuestion(analysis);
    const raw = await deps.callLlm(ctx, { tier: meta.tier, cacheable });
    const validated = validateLlmAnswer({
      raw,
      analysis,
      sources,
      candidates,
      catalog: deps.catalog,
      draft,
    });
    if (
      !validated ||
      (compareDraft && !mentionsAllComparedProducts(validated.response, compareIds, deps.catalog))
    ) {
      meta.llm = "invalid";
      meta.llmError = validated ? "comparison omitted a product" : "unusable LLM output";
      return fallback();
    }
    meta.llm = "ok";
    meta.report = validated.report;
    // Comparison answers keep the cards for the products the customer selected.
    const live = compareDraft
      ? { ...validated.response, products: compareDraft.products, productIntent: "discovery" as const }
      : validated.response;
    return { response: ensureProductNotes(live), analysis, meta };
  } catch (err) {
    meta.llm = "error";
    meta.llmError = err instanceof Error ? (err.name === "AbortError" ? "timeout" : err.message.slice(0, 60)) : "unknown";
    const failure = err instanceof Error ? (err as Error & { failure?: LlmFailure }).failure : undefined;
    if (failure) meta.llmFailure = failure;
    return fallback();
  }
}

/**
 * Public entry point: every answer (LLM, fallback or urgent) leaves the pipeline with
 * hidden products removed (shared/hidden-products.ts).
 */
export async function answerPeppy(
  ...args: Parameters<typeof answerPeppyUnfiltered>
): Promise<Awaited<ReturnType<typeof answerPeppyUnfiltered>>> {
  const result = await answerPeppyUnfiltered(...args);
  // Multi-turn related-question note (after the LLM rewrite, so every mode keeps it).
  const related = applyRelatedTopics(result.response, result.analysis, args[1].catalog);
  const presented = result.meta.directReason === "discovery" ? related : presentProducts(related, result.analysis, args[1].catalog);
  const cleaned =
    related.products.length && !presented.products.length
      ? { ...presented, sections: presented.sections.filter(s => s.heading !== PRODUCT_NOTES_HEADING) }
      : presented;
  const response = ensureProductNotes(cleaned);
  const depth = answerDepth(response, result.analysis);
  const productIntent =
    response.productIntent ??
    (response.topics.includes("compare") || response.dosingFacts || response.layout === "dosing" || response.layout === "protocol" || response.safety?.level === "caution" || result.analysis.shippingQuestion
      ? "discovery"
      : productIntentFor(result.analysis.message, result.analysis.history, result.analysis.continuation));
  const science = response.layout ? response.learnMore : meaningfulScience(response.learnMore, response.summary);
  const learnMore = science?.length ? science : undefined;
  const a = result.analysis;
  const safetyAsk = !a.redFlag && !a.guards.disease && (a.intent === "safety" || !!a.safetyKind) &&
    !["pregnancy", "pediatric", "drug-replacement", "disease"].includes(a.safetyKind ?? "");
  const finished = onlyCitedResearch(withIngredientCautions({ ...response, learnMore, depth, productIntent }, a.mentioned, safetyAsk));
  // Every card carries its verified directions, whichever path built it.
  const withFacts = finished.products.some(c => !c.protocol)
    ? { ...finished, products: finished.products.map(c => (c.protocol ? c : { ...c, protocol: protocolLine(c.product.id), alternatives: c.alternatives ?? productAlternatives(c.product.id) })) }
    : finished;
  const documentSections =
    a.redFlag || withFacts.mode === "urgent" || a.shippingQuestion
      ? []
      : regulatoryDocumentAnswer(a.message, Array.from(new Set([
          ...a.mentioned.map(p => p.id),
          ...(!a.mentioned.length && args[0].productId ? [args[0].productId] : []),
        ])));
  const batchDocumentIds = Array.from(new Set([
    ...a.mentioned.map(p => p.id),
    ...(!a.mentioned.length && args[0].productId ? [args[0].productId] : []),
  ])).filter(id => BIOREGULATOR_BATCH_IDS.includes(id));
  const withDocuments = documentSections.length
    ? {
        ...withFacts,
        depth: "complete" as const,
        sections: [...withFacts.sections, ...documentSections],
        ...(batchDocumentIds.length ? { regulatoryDocumentNotes: regulatoryDocumentAnswer(a.message, batchDocumentIds) } : {}),
      }
    : withFacts;
  return { ...result, response: withBioregulatorSafety(withoutHiddenProducts(withCardScience(withDocuments, result.analysis)), a, args[0]) };
}

/** Safety, dosing, urgent and store-policy answers are shown in full; others follow the question's depth. */
function answerDepth(response: PeppyResponse, analysis: Analysis): AnswerDepth {
  if (
    response.mode === "urgent" ||
    analysis.redFlag ||
    analysis.safetyKind ||
    analysis.intent === "safety" ||
    analysis.intent === "dosage" ||
    analysis.shippingQuestion ||
    analysis.greeting ||
    (analysis.offTopic && !response.topics.includes("compare")) ||
    response.dosingFacts ||
    response.layout ||
    (response.safety && response.safety.level !== "info") ||
    (analysis.guards.disease && response.safety)
  )
    return "complete";
  if (response.level === "deep") return "detailed";
  const depth = questionDepth(analysis.message, {
    products: analysis.mentioned.length,
    intent: analysis.intent,
    comparing: response.topics.includes("compare"),
  });
  // A reader who shows scientific familiarity gets room for a fuller explanation.
  return depth === "simple" && readerLevel(analysis.message, analysis.history) === "advanced" ? "standard" : depth;
}

/** Keeps only studies that directly support a statement in the answer or its science section. */
function onlyCitedResearch(response: PeppyResponse): PeppyResponse {
  if (!response.research.length || response.layout || response.mode === "urgent") return response;
  const learnMore = response.learnMore ?? [];
  const passages = [response.summary, ...learnMore.map(s => s.body)];
  const hasMarkers = passages.some(p => /\[\d+\]/.test(p));
  // Built-in answers written without markers get citations only where a study directly supports a statement.
  const auto = response.mode === "fallback" && !hasMarkers;
  let cited = citedSourcesOnly(passages, response.research, auto);
  if (response.mode === "fallback" && hasMarkers && learnMore.some(s => !/\[\d+\]/.test(s.body))) {
    // Uncited built-in science sections may still carry directly supported statements.
    const merged = passages.map((p, i) => {
      if (i === 0 || /\[\d+\]/.test(p)) return p;
      const one = citedSourcesOnly([p], response.research, true);
      return one.passages[0].replace(/\[(\d+)\]/g, (_m, n: string) => "[" + (response.research.findIndex(s => s.id === one.sources[Number(n) - 1].id) + 1) + "]");
    });
    cited = citedSourcesOnly(merged, response.research);
  }
  const research = cited.sources.slice(0, PEPPY_LIMITS.maxSources);
  const clamp = (t: string) => t.replace(/\s?\[(\d+)\]/g, (m, n: string) => (Number(n) <= research.length ? m : ""));
  return {
    ...response,
    summary: clamp(cited.passages[0]),
    learnMore: response.learnMore ? learnMore.map((s, i) => ({ ...s, body: clamp(cited.passages[i + 1]) })) : undefined,
    sections: response.sections.map(s => (s.body.includes("[") ? { ...s, body: stripCitationMarkers(s.body) } : s)),
    research,
  };
}
