/**
 * Pepita deterministic engine.
 *
 * 1. analyze() — classifies a turn (red flags, guards, intent, topics, products). Used by
 *    BOTH modes: it drives retrieval for the LLM and the fallback answer.
 * 2. composeFallback() — builds a complete structured answer from curated content when no
 *    LLM is configured or the LLM fails, so the assistant never shows an error.
 */
import { dosingAnswer, isCosmeticProduct, nonDailyExamples, plainAudience, storefrontDirections, verified } from "./product-data.js";
import { isHiddenProduct } from "../hidden-products.js";
import { extractProfile, hasProfile, missingSlotQuestions, profileFromMessages, profileRecap } from "./profile.js";
import { isPreorderProduct } from "../preorder.js";
import {
  ASSISTANT_DISCLAIMER,
  detectGuards,
  detectRedFlag,
  DISEASE_TERMS,
  isCompliantEvidenceNote,
  isCompliantProductCopy,
  productsBlockedBy,
  sanitizeAnswerProse,
  type GuardFlags,
  type RedFlagKind,
} from "./claims.js";
import { findMentionedProducts } from "./catalog.js";
import { RESEARCH_REGISTRY } from "./research-registry.js";
import { getProductFacts } from "../product-facts.js";
import { goldResponse, matchGold } from "./gold.js";
import { answerWordCount, asksForDetail } from "./disclosure.js";
import { analyzeCompareOverlap, buildPepitasTake } from "../compare.js";
import { RELATION_ASK, asksForRecommendation, cardRelevance, isPinealThyroidQuestion, productIntentFor, readerLevel, type ReaderLevel } from "./communication.js";
import { WELLNESS_OVERLAPS } from "./wellness-overlaps.js";
import { PINEAL_THYROID, TOPIC_EDUCATION, citeEducation, educationSources, type TopicEducation } from "./education.js";
import {
  GENERAL_PEPTIDE_SOURCE,
  ingredientAnswer,
  isKhavinsonPeptide,
  productClaimSources,
  productFindings,
  productIdentity,
  productLimitation,
  productRecord,
  productScience,
} from "./product-brief.js";
import { isShippingQuestion, shippingAnswer } from "./shipping.js";
import {
  DIETARY_QUESTION,
  REVILAB_DIETARY,
  aaCodesIn,
  aaDetail,
  type AaComplex,
} from "./revilab.js";
import {
  bloodThinnerResponse,
  combinationResponse,
  diseaseResponse,
  namedCondition,
  drugReplacementResponse,
  medicationsResponse,
  pediatricResponse,
  pregnancyResponse,
  ingredientCautions,
  sideEffectsResponse,
  urgentResponse,
} from "./safety.js";
import {
  PRODUCT_EVIDENCE,
  TOPICS,
  TOPICS_BY_ID,
  type Topic,
  type TopicProduct,
} from "./topics.js";
import { normalizeForMatch, sentenceChunks, toInlinePhrase } from "./text.js";
import {
  PEPPY_LIMITS,
  type AnswerSection,
  type PeppyHistoryTurn,
  type PeppyProduct,
  type PeppyProductSuggestion,
  type PeppyProfile,
  type ProductFamily,
  type PeppyResponse,
  type PeppySourceCard,
  type ResearchSource,
  type StudyType,
} from "./types.js";

export { ASSISTANT_DISCLAIMER };

export const REGISTRY_BY_ID = new Map(RESEARCH_REGISTRY.map(s => [s.id, s]));

export type Intent =
  | "product-finding"
  | "evidence"
  | "safety"
  | "dosage"
  | "info"
  | "general";

export interface Analysis {
  message: string;
  redFlag: RedFlagKind | null;
  guards: GuardFlags;
  intent: Intent;
  safetyKind:
    | "pregnancy"
    | "pediatric"
    | "drug-replacement"
    | "disease"
    | "blood-thinners"
    | "combination"
    | "medications"
    | "side-effects"
    | null;
  topics: Topic[];
  mentioned: PeppyProduct[];
  /** Topic/product inherited from earlier turns for short follow-up messages. */
  continuation: boolean;
  /** Bare "hi" / "hello". */
  greeting: boolean;
  offTopic: boolean;
  /**
   * A store shipping question with no safety concern (see shipping.ts). Answered
   * from the commerce config, never treated as off-topic, never sent to the model.
   */
  shippingQuestion: boolean;
  productsAllowed: boolean;
  /** Why products are blocked (for the prompt / tests). */
  productBlockReasons: string[];
  pubmedQueries: string[];
  /** Recent turns (for context the user already gave, e.g. their pack size). */
  history: PeppyHistoryTurn[];
  /** Memory slots (goal, duration, age, activity, area) from this conversation. */
  profile: PeppyProfile;
}

const PRODUCT_FINDING =
  /\b((?:which|what) (?:pure fire |of your |of the )?(?:product|products|supplement|supplements|peptide|peptides|bioregulator|one)\b|recommend\w*|suggest\w*|something for|anything for|best (?:product|supplement|peptide|thing)|what should (?:i|a|an|my|he|she|we) (?:take|buy|try|use)|what (?:can|could) i take|do you (?:have|sell|carry)|good for|help(?:s)? with|options? for)\b/i;
const EVIDENCE =
  /\b(does|do|did|is|are|can)\b.{0,60}\b(work|works|help|helps|effective|legit|real|proven|worth it)\b|\b(evidence|proof|studies|study|research|trials?|science behind|scam)\b/i;
const SAFETY =
  /\b(safe|safety|side[- ]?effects?|interact\w*|contraindicat\w*|allerg\w*|dangerous|risks?|combine|combining|together with|mix(?:ing)? with|at the same time as|while (?:pregnant|breast ?feeding|nursing|on)|(?:take|use|taking)\b.{1,40}\bwith\b)\b/i;
const PRICE =
  /\b(?:price|prices|pricing|cost|costs|expensive|cheap|cheaper)\b|\bhow much (?:is|are|does|do)\b(?!.*\b(?:take|use|need|should)\b)/i;
const INGREDIENTS = /\b(?:ingredients?|what(?:'s| is) in|what does .+ contain|composition|made of)\b/i;
const FDA_APPROVAL = /\bfda\b.{0,30}\b(?:approv\w*|regulat\w*|evaluat\w*)|\b(?:approv\w*|regulat\w*|evaluat\w*)\b.{0,30}\bfda\b/i;
const DOSAGE =
  /\b(how (?:much|many|often|long)|dosage|dosing|dose|doses|when (?:should|do) i take|how (?:do|should) i (?:take|use)|protocol|course length|cycle)\b/i;
const INFO =
  /\b(what (?:is|are|does|do)|what's|how (?:does|do)|explain|tell me (?:about|more)|meaning of|difference between)\b/i;
const HEALTH_WORDS =
  /\b(cortexin|cortagen|epithalamin|epitalon|thymalin|retinalamin|bladder|urinary|urin\w*|ketamine|urolog\w*|health\w*|supplement\w*|peptide\w*|bioregulator\w*|vitamin\w*|mineral\w*|herb\w*|extract\w*|nutrient\w*|symptom\w*|pain\w*|ache\w*|sore\w*|doctor|medic\w*|wellness|well-being|body|diet\w*|nutrition\w*|food\w*|research|study|studies|evidence|product\w*|pure fire|order|cart|price|capsule\w*|pill\w*|tablet\w*|dose\w*|dosage|safe|safety|side effects?|immun\w*|hormone\w*|gland\w*|organ\w*|aging|ageing|longevity|energy|sleep\w*|tired\w*|blood|sugar|glucose|cholesterol|pressure|weight|fat|metabol\w*|gut|digest\w*|bloat\w*|skin|hair|nails?|muscle\w*|joint\w*|bone\w*|heart|brain|memory|focus|mood|stress\w*|anxi\w*|liver|kidney\w*|eyes?|vision|thyroid|libido|testosterone|estrogen|menopaus\w*|fertility|prostate|inflamm\w*|antioxidant\w*|collagen|protein|creatine|magnesium|zinc|iron|omega|probiotic\w*|melatonin|caffeine|ashwagandha|berberine|curcumin|turmeric|nad\+?|nmn|coq10|exercise|workout|training|recovery|cold|flu|allerg\w*|pregnan\w*|breastfeed\w*)\b/i;
const GREETING =
  /^(hi|hello|hey|hiya|howdy|good (?:morning|afternoon|evening)|yo|greetings)\b[\s!.,?]*(?:peppy|pepita)?(?:\s+ai)?(?:\s+concierge)?[\s!.,?]*$/i;
const CURE_ASK =
  /\b(cure[sd]?|curing|treat|treats|treating|treatment for|heal|heals|reverse|reverses|get rid of|fight|fights|beat|kill|kills|shrink)\b/i;
const SHORT_REPLY =
  /^(yes|yeah|yep|no|nope|ok|okay|sure|thanks|thank you|tell me more|more|go on|and\??|why\??|how\??|really\??|what else\??|learn more)\b/i;

function topicScores(text: string): Topic[] {
  const t = normalizeForMatch(text);
  const scored: { topic: Topic; score: number; at: number }[] = [];
  for (const topic of TOPICS) {
    let score = 0;
    let at = Infinity;
    for (const p of topic.patterns) {
      const g = new RegExp(
        p.source,
        p.flags.includes("g") ? p.flags : p.flags + "g"
      );
      let m: RegExpExecArray | null;
      while ((m = g.exec(t)) !== null) {
        score += 1;
        at = Math.min(at, m.index);
        if (m[0].length === 0) g.lastIndex++;
      }
    }
    if (score > 0) scored.push({ topic, score, at });
  }
  // Specific explainer/evidence topics beat generic body-system words when they match.
  const priority: Record<string, number> = {
    "khavinson-evidence": 3,
    epitalon: 2,
    thymus: 1,
    men: 2,
    // Specific Revilab questions (ML vs SL, women's/men's formulas, vegan/origin, AA codes)
    // beat the general "What is Revilab?" overview, which matches any mention of Revilab.
    "revilab-ml-sl": 4,
    "revilab-sex-formulas": 4,
    "revilab-origin": 4,
    "revilab-aa-complexes": 4,
  };
  // "How do peptides work?" asks for the mechanism, not whether they work.
  if (/\bhow (?:do|does|can|would)\b.{0,40}\bwork\b/.test(t)) priority.bioregulators = 4;
  scored.sort(
    (a, b) =>
      (priority[b.topic.id] ?? 0) - (priority[a.topic.id] ?? 0) ||
      b.score - a.score ||
      a.at - b.at
  );
  return scored.map(s => s.topic);
}

/** The topic that best describes a product listed under several topics. */
const PRODUCT_HOME_TOPIC: Record<string, string> = {
  pinealon: "brain",
  endoluten: "sleep",
  vladonix: "immune",
  crystagen: "immune",
  "revilab-ml-03": "brain",
  "revilab-sl-02": "brain",
  "revilab-sl-05": "digestion",
  "prime-peptide-collagen": "skin",
  "prime-peptide-omega": "immune",
  "revilab-ml-01": "longevity",
  levain: "stress",
  imusil: "immune",
  "complex-3d": "liver",
  "anti-age-nb-activity": "fatigue",
};

function topicsForProduct(productId: string): Topic[] {
  return TOPICS.filter(t => t.products.some(p => p.id === productId));
}

export function analyze(input: {
  message: string;
  history?: PeppyHistoryTurn[];
  catalog: Map<string, PeppyProduct>;
  contextProductId?: string;
  profile?: PeppyProfile;
}): Analysis {
  const message = input.message.trim().slice(0, PEPPY_LIMITS.maxMessageChars);
  const history = (input.history ?? []).slice(-PEPPY_LIMITS.maxHistoryTurns);
  const redFlag = detectRedFlag(message);
  const guards = detectGuards(message);

  let mentioned = findMentionedProducts(message, input.catalog);
  let topics = topicScores(message);
  let continuation = false;

  // The most recent earlier user turn that set a topic or product, so a second or third short
  // answer ("I'm 55", "I run") still refines the same conversation instead of restarting.
  const userTurns = [...history].reverse().filter(h => h.role === "user").map(h => h.content);
  const lastUser =
    userTurns.find(
      u => topicScores(u).length > 0 || findMentionedProducts(u, input.catalog).length > 0
    ) ?? userTurns[0] ?? "";
  const words = message.split(/\s+/).filter(Boolean).length;
  const asksNew =
    /\?/.test(message) || PRODUCT_FINDING.test(message) || INFO.test(message);
  // A short message only continues the earlier topic when it reads like a reply to it.
  // A new subject ("skin", "revilab", "shipping", "Do you ship to the UK?") is answered on its
  // own instead of repeating the previous answer. Previously any short message that named no
  // product and either had no "?" or matched no topic inherited the earlier topic.
  const ownTopics = topics;
  const refersBack =
    /\b(it|its|it's|this|that|those|these|them|they|same one)\b/i.test(message);
  // "and?" is a short reply, but "and liver?" names a new subject.
  const bareShortReply =
    SHORT_REPLY.test(message) &&
    /^(?:yes|yeah|yep|no|nope|ok|okay|sure|thanks|thank you|tell me more|more|go on|and|why|how|really|what else|learn more)[\s!.,?]*(?:please)?[\s!.,?]*$/i.test(message);
  const detailReply =
    bareShortReply ||
    hasDetail(message) ||
    /\b(medicines?|prescriptions?|pills?)\b/i.test(message) ||
    Object.entries(extractProfile(message)).some(([k, v]) => k !== "activity" && !!v) ||
    /\b(run(?:ning|ner)?|jog\w*|marathons?|cycl\w*|bik\w*|swim\w*|lift(?:ing|s)?|weights|gym|crossfit|tennis|football|soccer|basketball|hik\w*|yoga|climb\w*|ski(?:ing|s)?|dance\w*|desk job|sit(?:ting)? all day|on my feet all day|manual work|sedentary|mostly sitting)\b/i.test(message);
  const attributeFollowUp =
    /\b(ingredients?|price|cost|how much|how many|dosage|dose|dosing|directions?|protocol|how (?:do|should|often|long)\b.{0,20}\b(?:take|use)|safe|safety|side[- ]?effects?|capsules?|refrigerat\w*|storage|expir\w*|contain|made (?:of|from)|interact\w*|pregnan\w*)\b/i.test(
      message
    );
  const followUpLike = refersBack || detailReply || attributeFollowUp;
  const prevTopicsForCheck = lastUser ? topicScores(lastUser) : [];
  const prevProductsForCheck = lastUser ? findMentionedProducts(lastUser, input.catalog) : [];
  const previousTopicIds = new Set([
    ...prevTopicsForCheck.map(t => t.id),
    ...prevProductsForCheck.flatMap(p => topicsForProduct(p.id).map(t => t.id)),
  ]);
  const introducesDifferentTopic =
    ownTopics.length > 0 &&
    !detailReply &&
    !refersBack &&
    !ownTopics.some(t => previousTopicIds.has(t.id));
  // A shipping question that doesn't point back ("it", "that") is its own subject, so
  // "How much does shipping cost to the UK?" is not treated as a follow-up to the
  // previous product or safety topic. "Do you ship it to the UK?" still refers back.
  const shippingNewSubject = isShippingQuestion(message) && !refersBack;
  // A message that names a topic of its own ("revilab", "revilab preparations") is its own
  // question even when it repeats the previous topic, unless it reads like a follow-up.
  const namesOwnTopic = ownTopics.length > 0 && !detailReply && !refersBack;
  const newSubject =
    GREETING.test(message) ||
    shippingNewSubject ||
    introducesDifferentTopic ||
    namesOwnTopic ||
    (ownTopics.length === 0 && !followUpLike);
  if (
    lastUser &&
    mentioned.length === 0 &&
    words <= 14 &&
    !newSubject &&
    (!asksNew || topics.length === 0 || SHORT_REPLY.test(message) || followUpLike)
  ) {
    // Short reply to a follow-up ("about 3 months, heavy periods, no meds") — keep the previous
    // topic/product in focus; details that match other topics only refine it.
    const prevTopics = topicScores(lastUser);
    const prevProducts = findMentionedProducts(lastUser, input.catalog);
    if (prevTopics.length || prevProducts.length) {
      topics = [...prevTopics, ...topics.filter(t => !prevTopics.includes(t))];
      mentioned = prevProducts;
      continuation = true;
      // A shipping question that refers back ("Do you ship it to the UK?") keeps the
      // previous product, but not the previous turn's safety guards, so it gets the
      // shipping answer instead of repeating the earlier safety answer.
      if (!isShippingQuestion(message)) {
        const prevGuards = detectGuards(lastUser);
        (Object.keys(guards) as (keyof GuardFlags)[]).forEach(k => {
          guards[k] = guards[k] || prevGuards[k];
        });
      }
    }
  }
  if (
    mentioned.length === 0 &&
    input.contextProductId &&
    /\b(it|this|this one|this product|that one)\b/i.test(message)
  ) {
    const ctx = input.catalog.get(input.contextProductId);
    if (ctx) mentioned = [ctx];
  }
  if (topics.length === 0 && mentioned.length > 0)
    topics = topicsForProduct(mentioned[0].id);

  let safetyKind: Analysis["safetyKind"] = null;
  if (guards.pregnancy) safetyKind = "pregnancy";
  else if (guards.pediatric) safetyKind = "pediatric";
  else if (guards.drugReplacement) safetyKind = "drug-replacement";
  else if (
    guards.disease &&
    (CURE_ASK.test(message) || (topics.length === 0 && mentioned.length === 0))
  )
    safetyKind = "disease";
  else if (guards.bloodThinners) safetyKind = "blood-thinners";
  else if (
    SAFETY.test(message) &&
    (mentioned.length >= 2 ||
      /melatonin|alcohol|wine|beer|caffeine|coffee/i.test(message))
  )
    safetyKind = "combination";
  else if (
    guards.medications &&
    (SAFETY.test(message) || /\b(on|taking|take)\b/i.test(message))
  )
    safetyKind = "medications";
  else if (/\bside[- ]?effects?\b|\ballerg/i.test(message))
    safetyKind = "side-effects";

  let intent: Intent = "general";
  if (safetyKind || SAFETY.test(message)) intent = "safety";
  else if (DOSAGE.test(message) && mentioned.length && !PRICE.test(message)) intent = "dosage";
  else if (
    mentioned.length &&
    (EVIDENCE.test(message) ||
      /\b(good for|help(?:s)? (?:with|for)|worth (?:it|taking|trying)|any good)\b/i.test(
        message
      ))
  )
    intent = "evidence";
  else if (PRODUCT_FINDING.test(message)) intent = "product-finding";
  else if (EVIDENCE.test(message)) intent = "evidence";
  else if (INFO.test(message)) intent = "info";

  const greeting = GREETING.test(message);
  const offTopic =
    !greeting &&
    !redFlag &&
    topics.length === 0 &&
    mentioned.length === 0 &&
    !safetyKind &&
    !HEALTH_WORDS.test(message) &&
    !FDA_APPROVAL.test(message) &&
    !continuation;

  const blocked = productsBlockedBy(guards) as string[];
  const reasons = [...blocked];
  if (redFlag) reasons.push("red-flag");
  if (intent === "safety") reasons.push("safety-question");
  if (offTopic) reasons.push("off-topic");
  if (greeting) reasons.push("greeting");
  const productsAllowed = reasons.length === 0;

  const pubmedQueries: string[] = [];
  for (const t of topics.slice(0, 1))
    if (t.pubmedQuery) pubmedQueries.push(t.pubmedQuery);
  // Every answer that can suggest products gets a live PubMed lookup (topic query first,
  // generic Khavinson/bioregulator query otherwise).
  if (
    pubmedQueries.length === 0 &&
    (productsAllowed || mentioned.length > 0) &&
    (topics.length > 0 || mentioned.length > 0)
  )
    pubmedQueries.push(GENERIC_PUBMED_QUERY);

  return {
    message,
    redFlag,
    guards,
    intent,
    safetyKind,
    topics,
    mentioned,
    continuation,
    greeting,
    offTopic:
      offTopic &&
      !(
        isShippingQuestion(message) &&
        !safetyKind &&
        !SAFETY.test(message) &&
        topics.length === 0 &&
        mentioned.length === 0
      ),
    shippingQuestion:
      isShippingQuestion(message) &&
      !redFlag &&
      !safetyKind &&
      !SAFETY.test(message),
    productsAllowed,
    productBlockReasons: reasons,
    pubmedQueries,
    history,
    profile: {
      ...profileFromMessages([...history.filter(h => h.role === "user").map(h => h.content), message]),
      ...(input.profile ?? {}),
      // What the customer says now wins over anything remembered.
      ...extractProfile(message),
    },
  };
}

/** Fallback live-PubMed query for product answers without a topic-specific query. */
export const GENERIC_PUBMED_QUERY = "Khavinson peptide bioregulator";

// ── Composition helpers ─────────────────────────────────────────────────────

const STUDY_LIMIT_DEFAULT: Record<StudyType, string> = {
  "systematic-review":
    "Pools several studies; check whether the included trials match your situation.",
  rct: "A single randomised trial; results may not generalise beyond its participants.",
  clinical:
    "Human study without strong controls; treat results as preliminary.",
  observational: "Shows association, not cause and effect.",
  review:
    "Narrative review; summarises other studies rather than testing anything new.",
  animal: "Animal study; results may not apply to people.",
  "in-vitro": "Cell or lab study; no effect in people was measured.",
  guidance: "General guidance.",
  other: "See the abstract for details.",
};

export function toSourceCard(
  src: ResearchSource,
  finding?: string,
  limitation?: string
): PeppySourceCard | null {
  const f = (finding ?? src.finding ?? "").trim();
  const l = (
    limitation ??
    src.limitation ??
    STUDY_LIMIT_DEFAULT[src.studyType]
  ).trim();
  const findingText =
    f ||
    (src.origin === "pubmed-live"
      ? "Pepita hasn't summarised this paper yet — open it on PubMed to read the abstract."
      : "");
  if (!findingText) return null;
  return { ...src, finding: findingText, limitation: l };
}

const EVIDENCE_RANK: Record<StudyType, number> = {
  "systematic-review": 0,
  rct: 1,
  clinical: 2,
  observational: 3,
  review: 4,
  animal: 5,
  "in-vitro": 6,
  guidance: 7,
  other: 8,
};

/** Curated ids first in the topic's order, then live PubMed (best evidence first), deduped. */
export function pickSources(
  ids: string[],
  live: ResearchSource[] = [],
  max: number = PEPPY_LIMITS.maxSources
): PeppySourceCard[] {
  const out: PeppySourceCard[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    const src = REGISTRY_BY_ID.get(id);
    if (!src || seen.has(src.id)) continue;
    const card = toSourceCard(src);
    if (card) {
      out.push(card);
      seen.add(src.id);
    }
  }
  const curatedPmids = new Set(out.map(s => s.pmid).filter(Boolean));
  const liveSorted = [...live].sort(
    (a, b) => EVIDENCE_RANK[a.studyType] - EVIDENCE_RANK[b.studyType]
  );
  const liveSlots = out.length >= 3 ? 1 : 2;
  let added = 0;
  for (const src of liveSorted) {
    if (added >= liveSlots) break;
    if (seen.has(src.id) || (src.pmid && curatedPmids.has(src.pmid))) continue;
    const card = toSourceCard(src);
    if (card) {
      out.push(card);
      seen.add(src.id);
      added++;
    }
  }
  // Keep the human-relevant evidence on top, guidance pages last.
  return out.slice(0, max);
}

function suggestionFor(topic: Topic | undefined, used: Set<string>): string[] {
  const base = topic?.suggestions ?? [
    "How do peptide bioregulators work?",
    "Do Khavinson peptides actually work in humans?",
    "Which Pure Fire product for sleep?",
    "Why am I tired in the afternoon?",
  ];
  return base
    .filter(s => !used.has(normalizeForMatch(s)))
    .slice(0, PEPPY_LIMITS.maxSuggestions);
}

/** Newer product lines that must compete fairly with the long-standing curated picks. */
export const NEWER_LINE = /^(revilab-|anti-age-nb-|gpl-|prime-peptide-)/;

/**
 * Fair ordering of a topic's products: alternates long-standing picks with newer-line
 * products (Revilab, Anti-Age NB, GPL, Prime Peptide) so neither group always wins the
 * first slots. Order within each group is kept.
 */
export function fairOrder<T extends { id: string }>(items: readonly T[]): T[] {
  const newer = items.filter(i => NEWER_LINE.test(i.id));
  const older = items.filter(i => !NEWER_LINE.test(i.id));
  const out: T[] = [];
  for (let i = 0; i < Math.max(newer.length, older.length); i++) {
    if (older[i]) out.push(older[i]);
    if (newer[i]) out.push(newer[i]);
  }
  // Prefer capsules/tablets: liquid (pre-order) products move behind the others, order kept.
  const ordered = [
    ...out.filter(i => !isPreorderProduct(i.id)),
    ...out.filter(i => isPreorderProduct(i.id)),
  ];
  // Moving a pre-order newer-line product back must not cost the newer lines their early slot.
  if (ordered.length > 2 && !ordered.slice(0, 2).some(i => NEWER_LINE.test(i.id))) {
    const j = ordered.findIndex((i, k) => k >= 2 && NEWER_LINE.test(i.id) && !isPreorderProduct(i.id));
    if (j > 0) ordered.splice(1, 0, ...ordered.splice(j, 1));
  }
  return ordered;
}

/** Fallback (no-LLM) answers can't judge whether a third product adds a distinct reason, so they stop at 2. */
export const FALLBACK_MAX_PRODUCTS = 2;

function productSuggestions(
  topic: Topic | undefined,
  catalog: Map<string, PeppyProduct>,
  max: number,
  profile: PeppyProfile = {}
): PeppyProductSuggestion[] {
  if (!topic) return [];
  const out: PeppyProductSuggestion[] = [];
  // Topics with their own cap list products in biological-relevance order; keep that order
  // (refined by what the customer told us) instead of alternating product lines.
  const ordered = topic.maxProducts
    ? refineOrder(topic.products, profile)
    : fairOrder(topic.products);
  for (const tp of ordered) {
    const product = catalog.get(tp.id);
    if (!product || !product.inStock || isHiddenProduct(product)) continue;
    if (
      !isCompliantProductCopy(tp.why) ||
      !isCompliantEvidenceNote(tp.evidenceNote)
    )
      continue;
    out.push(withCardFacts({ product, why: cardRelevance(tp.why), evidenceNote: tp.evidenceNote }, tp));
    if (out.length >= max) break;
  }
  return out;
}

/** Family of a product id (Khavinson bioregulators vs Prime Peptide vs Revilab). */
export function productFamily(id: string, category = ""): ProductFamily {
  if (/^prime-peptide-/.test(id)) return "prime-peptide";
  if (/^revilab-/.test(id)) return "revilab";
  if (/bioregulator|cytomax|cytogen/i.test(category)) return "khavinson";
  return "other";
}

const end = (t: string) => (/[.!?]$/.test(t) ? t : `${t}.`);

/**
 * Manufacturer protocol line, only from VERIFIED label directions in product-data.json.
 * Labelled as the manufacturer's protocol, never as a clinically validated regimen.
 */
export function protocolLine(id: string): string | undefined {
  const label = verified(id, "labelDirections");
  if (!label) {
    // Product-page directions (manufacturer-recommended) when the RD label field is still open.
    const store = storefrontDirections(id);
    return store ? `Manufacturer-recommended: ${end(plainAudience(store.text))}` : undefined;
  }
  const text = plainAudience(label).replace(/^for adults/i, "Adults:");
  const t = text.charAt(0).toUpperCase() + text.slice(1);
  const body = /[.!?]$/.test(t) ? t : `${t}.`;
  const facts = getProductFacts(id);
  if (facts?.pepitaOverride) return `Manufacturer directions: ${body}`;
  // Ordinary cosmetic application instructions need no clinical-regimen caveat.
  if (isCosmeticProduct(id)) return `Manufacturer protocol: ${body}`;
  return `Manufacturer protocol: ${body} (Label directions, not a clinically validated regimen.)`;
}

/** Alternative course schedules (dealer/scheme documents) — educational, shown only in card details. */
export function productAlternatives(id: string): PeppyProductSuggestion["alternatives"] {
  const alt = getProductFacts(id)?.alternativeProtocols ?? [];
  return alt.length ? alt.map(a => ({ text: a.text, kind: a.kind })) : undefined;
}

/** Studies with lifespan, mortality, survival or tumour outcomes are never surfaced on cards. */
const BANNED_FINDING = /life ?span|mortality|surviv|tumou?r|cancer|oncolog/i;

/** Up to 2 curated studies for a product's details panel (its lineage evidence). */
export function productResearch(id: string): PeppyProductSuggestion["research"] {
  const ids = PRODUCT_EVIDENCE[id]?.sourceIds ?? [];
  const out = ids
    .map(x => REGISTRY_BY_ID.get(x))
    .filter((s): s is NonNullable<typeof s> => !!s && !!s.url && !BANNED_FINDING.test(`${s.title} ${s.finding}`))
    .slice(0, 2)
    .map(s => ({ id: s.id, title: s.title, url: s.url!, finding: s.finding }));
  return out.length ? out : undefined;
}

export function withCardFacts(s: PeppyProductSuggestion, tp?: TopicProduct): PeppyProductSuggestion {
  return {
    ...s,
    tissue: tp?.tissue,
    family: tp?.family ?? productFamily(s.product.id, s.product.category),
    protocol: protocolLine(s.product.id),
    research: productResearch(s.product.id),
    alternatives: productAlternatives(s.product.id),
  };
}

/**
 * Fallback memory refines the picks: activity / recovery goals put the daily multi-ingredient
 * formula first; prevention or later life stage keeps the organ-specific course first.
 */
function refineOrder(products: readonly TopicProduct[], p: PeppyProfile): TopicProduct[] {
  const list = [...products];
  const active = !!p.activity && !/desk|sit|sedentary/.test(p.activity);
  if (p.goal === "recovery" || (active && p.goal !== "prevention")) {
    const i = list.findIndex(x => x.family === "prime-peptide");
    if (i > 0) list.unshift(...list.splice(i, 1));
  }
  return list;
}

/** Catalog-derived why line for a product the user asked about by name. */
export function productWhyFromCatalog(
  product: PeppyProduct,
  topic?: Topic
): string {
  const curated = topic?.products.find(p => p.id === product.id)?.why;
  if (curated) return cardRelevance(curated);
  const benefit = product.benefits[0];
  const ingredients = product.ingredients
    .slice(0, 3)
    .map(i => i.replace(/\s*\((?:AA|AC|A)-\d+\)/g, "").replace(/ peptide complex$/i, ""))
    .map(i => toInlinePhrase(i))
    .join(", ");
  const parts: string[] = [];
  if (ingredients) parts.push(`Contains ${ingredients}`);
  if (benefit && !/^(?:supports|contains|is|helps|provides)\b/i.test(benefit))
    parts.push(`${parts.length ? "intended for" : "Intended for"} ${toInlinePhrase(benefit)}`);
  else if (benefit && !parts.length) parts.push(benefit);
  const line = parts.length
    ? `${parts.join("; ")}.`
    : `${product.name} is in our catalog.`;
  return isCompliantProductCopy(line)
    ? line
    : `${product.name} is in our catalog.`;
}

function hasDetail(message: string): boolean {
  return /\b\d+\s*(?:day|week|month|year|hour|hr)s?\b|\b(?:since|for (?:a|about|over) (?:few|couple|while|month|year|week))\b|\bmedication|\bmeds\b|\bsnor|\bperiods?\b|\bvegan|\bvegetarian|\bmy doctor\b/i.test(
    message
  );
}

/** Small rules that turn a user's added detail into a targeted note (fallback mode). */
function detailNotes(message: string): string[] {
  const t = normalizeForMatch(message);
  const notes: string[] = [];
  if (/snor|gasp|stop breathing/.test(t))
    notes.push(
      "Snoring or gasping at night is worth raising with a doctor — a sleep study can check for sleep apnea, a common and treatable cause of daytime tiredness."
    );
  if (/heavy periods?|vegan|vegetarian|plant[- ]based/.test(t))
    notes.push(
      "Heavy periods or a plant-based diet make low iron stores more likely; a ferritin test is a sensible first step."
    );
  if (/\b(?:[3-9]|1[0-2])\s*months?\b|\byears?\b|\bmonths\b/.test(t))
    notes.push(
      "Because this has gone on for months, it's worth a check-up rather than self-treating — persistent symptoms deserve a proper look."
    );
  if (/\b(?:1|2|one|two|a couple of)\s*weeks?\b|\bfew days\b/.test(t))
    notes.push(
      "A short-lived change often settles with the basics above; if it hasn't improved in another couple of weeks, get it checked."
    );
  const noMeds =
    /\b(?:no|not on any|don'?t take any|without) (?:regular )?(?:medications?|medicines?|meds|prescriptions?)\b|\bnot on any\b/.test(
      t
    );
  if (noMeds)
    notes.push(
      "No regular medicines keeps things simpler, though it's still worth telling your doctor about any supplement you start."
    );
  else if (
    /medication|medicine|meds|prescri|statin|metformin|levothyroxine|blood thinner|warfarin/.test(
      t
    )
  )
    notes.push(
      "Since you take medicines, check any new supplement with your pharmacist first."
    );
  return notes;
}

function cleanSections(
  sections: AnswerSection[],
  catalog: Map<string, PeppyProduct>
): AnswerSection[] {
  const names = Array.from(catalog.values()).map(p => p.name);
  return sections
    .map(s => ({ ...s, body: sanitizeAnswerProse(s.body, names).text }))
    .filter(s => s.body.trim());
}

function base(analysis: Analysis): Omit<PeppyResponse, "summary" | "sections"> {
  return {
    mode: "fallback",
    research: [],
    followUps: [],
    suggestions: [],
    products: [],
    showDisclaimer: true,
    topics: analysis.topics.slice(0, 2).map(t => t.id),
  };
}

// ── Fallback composition ────────────────────────────────────────────────────

function safetyPart(analysis: Analysis, catalog: Map<string, PeppyProduct>) {
  switch (analysis.safetyKind) {
    case "pregnancy":
      return pregnancyResponse();
    case "pediatric":
      return pediatricResponse();
    case "drug-replacement":
      return drugReplacementResponse();
    case "disease":
      return diseaseResponse(analysis.message);
    case "blood-thinners":
      return bloodThinnerResponse(catalog, analysis.mentioned);
    case "combination":
      return combinationResponse(analysis.message, analysis.mentioned);
    case "medications":
      return medicationsResponse(analysis.mentioned);
    default:
      return sideEffectsResponse(analysis.mentioned);
  }
}

/**
 * Research preparations people ask about by name that Pure Fire doesn't sell. Each line only
 * restates what the curated research registry says about the preparation.
 */
const NOT_SOLD: { re: RegExp; lead: string }[] = [
  {
    re: /\b(cortexin|korteksin)\b/i,
    lead: "Cortexin is an injectable brain polypeptide preparation from Russian clinical research, and Pure Fire doesn't sell it. Here's what we carry for the same tissue. ",
  },
];
function notSoldLead(message: string): string {
  return NOT_SOLD.find(x => x.re.test(message))?.lead ?? "";
}

export function composeFallback(
  analysis: Analysis,
  catalog: Map<string, PeppyProduct>,
  liveSources: ResearchSource[] = [],
  usedSuggestions: string[] = []
): PeppyResponse {
  const used = new Set(usedSuggestions.map(normalizeForMatch));
  used.add(normalizeForMatch(analysis.message));
  const topic = analysis.topics[0];

  // Shipping questions are answered before gold/topic matching so a product name in
  // "Do you ship Zhenoluten to the UK?" doesn't turn it into a product answer.
  if (analysis.shippingQuestion && !analysis.redFlag && !analysis.safetyKind) {
    const answer = shippingAnswer(analysis.message, analysis.mentioned);
    return {
      ...base(analysis),
      summary: answer.summary,
      sections: [],
      suggestions: answer.suggestions.filter(s => !used.has(normalizeForMatch(s))),
      showDisclaimer: false,
      topics: [],
    };
  }

  // "Yes" to an offered science follow-up answers that follow-up.
  const accepted = acceptedScienceOffer(analysis);
  if (accepted) {
    const next = analyze({ message: accepted, history: [], catalog });
    if (!next.redFlag && !next.safetyKind) return composeFallback(next, catalog, liveSources, usedSuggestions);
  }

  // How two body systems relate: explain the biology and show a related product for each.
  if (!analysis.redFlag && !analysis.safetyKind && !analysis.guards.disease && analysis.mentioned.length === 0 && !analysis.continuation) {
    const relation = composeRelationAnswer(analysis, catalog, liveSources, used);
    if (relation) return withRequestedDetail(relation, analysis.message);
  }

  // 0) Curated gold answers (progressive disclosure v11). Red-flag gold answers put medical advice first.
  const gold = matchGold(analysis.message);
  const broad = gold && ["symptom", "combining", "efficacy"].includes(gold.intent);
  const specific = analysis.mentioned.length > 0 || analysis.intent === "dosage" || /ketamine/i.test(analysis.message);
  if (gold && !(analysis.redFlag && gold.intent !== "red-flag") && !(broad && specific)) {
    const g = goldResponse(gold, catalog, withCardFacts, ids =>
      pickSources(ids.flatMap(id => (id.startsWith("topic:") ? TOPICS_BY_ID.get(id.slice(6))?.sourceIds ?? [] : [id])), [], 2)
    );
    const t = TOPICS_BY_ID.get(gold.id) ?? TOPICS_BY_ID.get(gold.sourceIds.find(i => i.startsWith("topic:"))?.slice(6) ?? "");
    if (!g.learnMore && t?.learnMore) g.learnMore = t.learnMore;
    else if (!g.learnMore && t && !g.layout && gold.intent !== "red-flag") {
      const science = topicScience(t, catalog);
      if (science.length) g.learnMore = science;
    }
    const education = gold.intent === "symptom" ? TOPIC_EDUCATION[GOLD_EDUCATION[gold.id] ?? ""] : undefined;
    const evidenceAsk = analysis.intent === "evidence" && !!education;
    if (education && evidenceAsk && t && !asksForRecommendation(analysis.message)) {
      const sources = pickSources([...educationSources(education.evidence + (education.advanced ?? "")), ...t.sourceIds], [], 2);
      const science = (t.learnMore ?? topicScience(t, catalog));
      const answer = topicEvidenceAnswer(education, science, sources);
      g.research = sources;
      g.summary = answer.summary;
      g.learnMore = nonEmpty(answer.rest);
      g.followUps = [];
    } else if (education && !asksForRecommendation(analysis.message)) {
      const sources = pickSources([...educationSources(education.evidence + (education.advanced ?? "")), ...g.research.map(s => s.id)], [], 2);
      g.research = sources;
      g.summary = citeEducation(educationText(education, readerLevel(analysis.message, analysis.history)), sources);
      if (!g.layout) g.followUps = [education.followUp];
    }
    return gold.intent === "red-flag" || g.layout ? g : withRequestedDetail(g, analysis.message);
  }

  // 1) Emergencies short-circuit everything.
  if (analysis.redFlag) {
    const u = urgentResponse(analysis.redFlag);
    return {
      ...base(analysis),
      mode: "urgent",
      summary: u.summary,
      sections: [],
      safety: u.safety,
      showDisclaimer: false,
      topics: [],
    };
  }

  // 2) Safety questions.
  if (analysis.safetyKind) {
    const part = safetyPart(analysis, catalog);
    return {
      ...base(analysis),
      summary: part.summary,
      sections: cleanSections(part.sections, catalog),
      research: pickSources(part.sourceIds, [], 4),
      evidenceNote: part.evidenceNote,
      safety: part.safety,
      followUps: part.followUps.slice(0, PEPPY_LIMITS.maxFollowUps),
      suggestions: part.suggestions
        .filter(s => !used.has(normalizeForMatch(s)))
        .slice(0, PEPPY_LIMITS.maxSuggestions),
    };
  }

  // 3) Greeting / off-topic.
  if (analysis.greeting) {
    return {
      ...base(analysis),
      summary:
        "Hi, I'm Pepita AI Concierge, Pure Fire's store assistant. Ask me about a symptom or goal, a peptide or supplement, or one of our products, and I'll tell you what the research does and doesn't show, with links to the studies.",
      sections: [],
      suggestions: suggestionFor(undefined, used),
      showDisclaimer: false,
      topics: [],
    };
  }
  if (analysis.offTopic) {
    return {
      ...base(analysis),
      summary:
        "I'm Pepita AI Concierge, Pure Fire's store assistant. I can help with questions about peptides, supplements, wellness research and our products — but that one's outside what I can help with.",
      sections: [],
      suggestions: suggestionFor(undefined, used),
      showDisclaimer: false,
      topics: [],
    };
  }

  if (FDA_APPROVAL.test(analysis.message) && !analysis.guards.disease) {
    const named = analysis.mentioned[0];
    if (named?.id === "revilab-anti-age-serum-5")
      return {
        ...base(analysis),
        summary: `${named.name} is a cosmetic skincare product, not a drug, so it is not subject to FDA premarket approval for effectiveness.`,
        sections: [],
        suggestions: suggestionFor(undefined, used),
        topics: [],
      };
    return {
      ...base(analysis),
      summary: `${named ? named.name + " is sold as a dietary supplement." : "Our products are sold as dietary supplements."} Like other dietary supplements, ${named ? "it is" : "they are"} not subject to FDA premarket approval for effectiveness. I can walk you through the research, documentation or composition behind ${named ? "it" : "any product you're considering"}.`,
      sections: [],
      suggestions: suggestionFor(undefined, used),
      topics: [],
    };
  }

  // 3a) A specific AA peptide-complex code ("What does AA-1 mean?", "What is AA-7?").
  // Runs after shipping, emergencies and safety, so those guards still win.
  const aaCodes = aaCodesIn(analysis.message);
  if (aaCodes.length > 0 && analysis.mentioned.length === 0) {
    return composeAaAnswer(analysis, aaCodes, used);
  }

  // 3b) Pattern answers built from data (comparisons, combinations, schedules, "same as" questions).
  const pattern = patternAnswer(analysis);
  if (pattern) return { ...base(analysis), sections: [], topics: [], ...pattern, summary: pattern.summary ?? "" };

  // 4) A specific product was named.
  const product = analysis.mentioned[0];
  if (product)
    return composeProductAnswer(analysis, product, catalog, liveSources, used);

  // 5) Topic answer.
  if (topic) {
    const diseaseBlocked = analysis.guards.disease;
    const notes = analysis.continuation ? detailNotes(analysis.message) : [];
    const sections: AnswerSection[] = [];
    if (notes.length)
      sections.push({
        heading: "Based on what you've shared",
        body: notes.map(n => `- ${n}`).join("\n"),
      });
    // A follow-up reply already saw the overview: repeat only the evidence and when-to-get-checked parts.
    const FOLLOW_UP_SECTIONS = /research|checked|see a|doctor|clinician/i;
    sections.push(
      ...(analysis.continuation && notes.length
        ? topic.sections.filter(sec =>
            FOLLOW_UP_SECTIONS.test(sec.heading ?? "")
          )
        : topic.sections)
    );

    // Related products are shown for discovery as well as for explicit recommendations.
    const allowProducts =
      analysis.productsAllowed &&
      !diseaseBlocked &&
      topic.productPolicy !== "never";
    const maxProducts =
      topic.productPolicy === "ingredient"
        ? 1
        : Math.min(topic.maxProducts ?? FALLBACK_MAX_PRODUCTS, PEPPY_LIMITS.maxProducts);
    const products = allowProducts
      ? productSuggestions(topic, catalog, maxProducts, analysis.profile)
      : [];

    // Memory-driven follow-ups: ask only for slots the customer hasn't answered yet (1–2).
    const slotQs = topic.slotFollowUps ? missingSlotQuestions(analysis.profile, 2) : [];
    const askFollowUps = topic.slotFollowUps
      ? slotQs.length > 0
      : !analysis.continuation &&
        !hasDetail(analysis.message) &&
        analysis.message.split(/\s+/).length <= 16 &&
        topic.followUps.length > 0;
    const recap = hasProfile(analysis.profile) ? profileRecap(analysis.profile) : "";

    let safety = topic.safety;
    if (diseaseBlocked) {
      safety = {
        level: "caution",
        title: "About your condition",
        body: "Because you mentioned a diagnosed condition, I won't suggest products for it — supplements aren't a treatment. Please involve your doctor before adding anything.",
      };
    }
    const level = readerLevel(analysis.message, analysis.history);
    const intent = productIntentFor(analysis.message, analysis.history, analysis.continuation);
    const education = topicEducationFor(topic, analysis.message);
    const educational = !!education && intent === "discovery" && !notSoldLead(analysis.message);
    const research = pickSources(topic.sourceIds, liveSources);
    const evidenceAnswer = educational && analysis.intent === "evidence" && !diseaseBlocked
      ? topicEvidenceAnswer(education, topic.learnMore ? cleanSections(topic.learnMore, catalog) : topicScience(topic, catalog), research)
      : null;
    const reverseAging = educational && topic.id === "longevity" && /\brevers\w*\b/i.test(analysis.message);
    const body = evidenceAnswer
      ? evidenceAnswer.summary
      : reverseAging
        ? citeEducation(["Nothing has been shown to reverse aging in people.", education.intro, education.evidence].join(" "), research)
        : educational ? citeEducation(educationText(education, level), research) : topic.summary;
    const mechanism = topic.id === "bioregulators" && MECHANISM_ASK.test(analysis.message);
    const followUps = evidenceAnswer
      ? []
      : educational && !analysis.continuation && !diseaseBlocked
      ? [education.followUp].filter(q => !used.has(normalizeForMatch(q)))
      : askFollowUps
        ? (topic.slotFollowUps
            ? [...slotQs, ...topic.followUps.filter(q => !slotQs.includes(q))]
            : topic.followUps
          ).slice(0, PEPPY_LIMITS.maxFollowUps)
        : [];
    return withRequestedDetail({
      ...base(analysis),
      summary: diseaseBlocked
        ? `${conditionLead(analysis.message)} ${education ? citeEducation(educationText(education, level), research) : topic.summary}`
        : analysis.continuation
          ? topic.slotFollowUps && recap
              ? `Thanks, that helps: ${recap}. ${refinedLead(topic, products, analysis.profile)}`
              : `Thanks — that helps. ${notes.length ? notes.join(" ") : body}`
          : mechanism
            ? bioregulatorMechanism(level)
            : topic.id === "bioregulators" && ORIGIN_ASK.test(analysis.message)
              ? "Natural bioregulators, called Cytomaxes, are complexes of peptides extracted from young animal organs. Synthetic ones, called Cytogens, are lab-made copies of one specific short peptide. Revilab formulas blend several synthesized peptides with vitamins and plant extracts. Neither origin has been established as clinically superior."
              : `${notSoldLead(analysis.message)}${body}`,
      sections: cleanSections(sections, catalog),
      learnMore: evidenceAnswer
        ? nonEmpty(evidenceAnswer.rest)
        : topic.learnMore
        ? cleanSections(topic.learnMore, catalog)
        : mechanism && !analysis.continuation && !diseaseBlocked
          ? bioregulatorScience()
          : nonEmpty(topicScience(topic, catalog)),
      research,
      evidenceNote: topic.evidenceNote,
      safety,
      followUps,
      suggestions: suggestionFor(topic, used),
      products,
    }, analysis.message);
  }

  if (BEGINNER_ASK.test(analysis.message) && !analysis.guards.disease)
    return {
      ...base(analysis),
      summary: "Welcome. Peptide bioregulators are short chains of amino acids, each associated with a particular body system, so the easiest place to start is the area you're most interested in. What first drew your interest to peptides?",
      sections: [],
      suggestions: suggestionFor(undefined, used),
      topics: [],
    };

  // 6) Health question we have no curated topic for.
  const live = pickSources([], liveSources, 3);
  return {
    ...base(analysis),
    summary: live.length
      ? "I don't have a curated, fact-checked summary for that question yet, so I won't guess at an answer. The closest matches on PubMed are under Explore the science — I haven't summarised them, so open the abstracts and check the study type before drawing conclusions."
      : analysis.intent === "product-finding" && !DISEASE_TERMS.test(analysis.message)
        ? "I don't have curated research on that specific question yet, so I'd rather not guess. If you tell me which wellness goal you have in mind, I can point you to related products and what the research says."
        : /\b(?:metaboli\w*|cellular energy|energy production|mitochondri\w*)\b/i.test(analysis.message)
        ? "Metabolism is the set of processes the body uses to turn nutrients into energy and building materials. Cells produce energy in their mitochondria, the thyroid helps set the pace, the pancreas helps the body use glucose, and the liver processes and stores nutrients."
        : "I don't have curated research on that specific question yet, so I'd rather not guess. If you tell me a bit more — the symptom or goal, how long it's been going on, and any medicines you take — I can point you to what the research says on related topics, or you can ask your clinician.",
    sections: [],
    research: live,
    evidenceNote: live.length
      ? "Unreviewed search results: Pepita hasn't checked these papers' quality or relevance, so how well they answer your question is uncertain."
      : undefined,
    followUps: live.length
      ? []
      : [analysis.intent === "product-finding" && !DISEASE_TERMS.test(analysis.message) ? "Which wellness goal would you like to support?" : /\b(?:metaboli\w*|cellular energy|energy production|mitochondri\w*)\b/i.test(analysis.message) ? "Which part of metabolism would you like to explore?" : "What's the main symptom or goal, and how long has it been going on?"],
    suggestions: suggestionFor(undefined, used),
  };
}

const ORIGIN_ASK = /\bnatural\b.*\bsynthetic\b|\bsynthetic\b.*\bnatural\b/i;
const BEGINNER_ASK = /\b(?:new to|beginner|just starting|getting started|where (?:do|should) i (?:start|begin))\b.*\bpeptides?\b|\bpeptides?\b.*\b(?:beginner|where (?:do|should) i (?:start|begin))\b/i;
const MECHANISM_ASK = /\b(?:how (?:do|does|can|would)|work|mechanism|gene|genes|dna|epigenetic\w*|cell nuclei|chromatin|regulat\w*)\b/i;

/** Mechanism answer for bioregulators; [1] and [2] index the topic's sourceIds. */
function bioregulatorMechanism(level: ReaderLevel = "general"): string {
  if (level === "advanced")
    return [
      "Peptide bioregulators are short chains of amino acids, usually two to four, that Khavinson's group proposes act as tissue-specific signals.",
      "The proposed mechanism is that these short peptides enter cell nuclei and influence gene expression [1]. A separate review describes how di- and tripeptides can be carried into cells by PEPT1/PEPT2 and LAT transporters [2].",
      "This matters in aging research because gene activity and protein production change over time. How reliably oral peptide products produce these effects in humans remains an open research question.",
    ].join("\n\n");
  return [
    "Peptide bioregulators are short chains of amino acids studied for their ability to influence how cells function.",
    "One proposed mechanism involves gene expression — the process through which cells determine which proteins to produce. Khavinson's research suggests that certain short peptides may influence gene expression [1].",
    "This is particularly interesting in aging research because cellular activity and protein production change as we age. How reliably oral peptide products produce these effects in humans remains an open research question.",
  ].join("\n\n");
}

function bioregulatorScience(): AnswerSection[] {
  return [
    { heading: "How they might enter cells", body: "A review describes how di- and tripeptides can be carried into cells by PEPT1/PEPT2 and LAT transporters [2]. This is one reason researchers consider oral use plausible." },
    { heading: "DNA interactions", body: "Computer modelling found a small set of dipeptides that could bind specific DNA sequences [3]. This shows plausibility rather than an effect in people." },
    { heading: "Natural and synthetic forms", body: "Cytomaxes are peptide complexes extracted from young animal organs, Cytogens are synthesized copies of key short peptides, and Revilab formulas blend several peptides with vitamins and plant extracts." },
    { heading: "How they're typically used", body: "They are typically taken in courses (often 10–30 days, repeated a few times a year) matched to a body system. That schedule comes from the manufacturer, not from comparative trials." },
  ];
}

const GOLD_EDUCATION: Record<string, string> = {
  sleep: "sleep",
  joints: "joints",
  brain: "brain",
  liver: "liver",
  prostate: "male-reproductive",
  bladder: "bladder",
  menopause: "women",
};

/** The educational explanation for a topic, unless the customer asked about a named preparation. */
function topicEducationFor(topic: Topic, message: string) {
  if (topic.id === "epitalon" && /\b(?:epitalon|epithalon|epitalone|epithalamin\w*|aedg|ala-glu-asp-gly|telomer\w*|telomerase)\b/i.test(message)) return undefined;
  if (topic.id === "thymus" && /\b(?:thymalin|thymogen)\b/i.test(message)) return undefined;
  return TOPIC_EDUCATION[topic.id];
}

function educationText(e: TopicEducation, level: ReaderLevel): string {
  const evidence = level === "beginner" ? sentenceChunks(e.evidence)[0] ?? "" : e.evidence;
  const parts = [e.intro, evidence];
  if (level === "advanced" && e.advanced) parts.push(e.advanced);
  parts.push(e.limit);
  if (e.caution) parts.push(e.caution);
  return parts.filter(Boolean).join(" ");
}

const SCIENCE_OFFER_ANSWERS: Record<string, string> = {
  "Would you like to know how peptide bioregulators work?": "How do peptide bioregulators work?",
  "Would you like to see what the evidence says about Epitalon?": "What does the evidence say about Epitalon?",
  "Would you like to know how a pineal peptide differs from melatonin?": "Is Endoluten the same as melatonin?",
  "Would you like to know how the pineal gland regulates melatonin?": "How does the pineal gland regulate melatonin?",
};

export function acceptedScienceOffer(analysis: Analysis): string | null {
  if (!/^(?:yes|yeah|yep|sure|ok|okay|please|go on|tell me more)(?:[\s,]+please)?[\s!.]*$/i.test(analysis.message)) return null;
  if (analysis.redFlag || analysis.safetyKind || analysis.guards.disease) return null;
  const prior = [...analysis.history].reverse().find(h => h.role === "user");
  if (!prior) return null;
  let offer: string | undefined;
  if (isPinealThyroidQuestion(prior.content)) offer = "Would you like to know how the pineal gland regulates melatonin?";
  else {
    const gold = matchGold(prior.content);
    if (gold?.intent === "efficacy") offer = gold.followUp;
    else if (gold?.intent === "symptom" && !gold.layout && !asksForRecommendation(prior.content)) offer = TOPIC_EDUCATION[GOLD_EDUCATION[gold.id] ?? ""]?.followUp;
    else if (!gold && !asksForRecommendation(prior.content)) {
      const topic = topicScores(prior.content)[0];
      offer = topic && topicEducationFor(topic, prior.content)?.followUp;
    }
  }
  if (!offer) return null;
  const research = offer.match(/^Would you like to see what research says about (.+)\?$/);
  return SCIENCE_OFFER_ANSWERS[offer] ?? (research ? `What does the research say about ${research[1]}?` : null);
}

/** A research-focused answer for a topic, so a research follow-up doesn't repeat the overview. */
function topicEvidenceAnswer(e: TopicEducation, science: AnswerSection[], research: PeppySourceCard[]): { summary: string; rest: AnswerSection[] } {
  const lead = science.find(s => /research|evidence|investigat|studied|studies/i.test(s.heading ?? "")) ?? science[0];
  const leadText = lead ? lead.body.replace(/\*\*/g, "").replace(/^[-•*]\s+/gm, "").replace(/\n+/g, " ") : "";
  const findings = e.advanced ?? e.evidence;
  const cited = educationSources(findings);
  const alreadyCited = cited.some(id => leadText.includes(`[${research.findIndex(s => s.id === id) + 1}]`));
  const words = (s: string) => new Set(s.replace(/\{[^}]+\}/g, "").toLowerCase().match(/[a-z]{5,}/g) ?? []);
  const leadWords = words(leadText);
  const findingWords = Array.from(words(findings));
  const repeats = findingWords.length > 0 && findingWords.filter(w => leadWords.has(w)).length / findingWords.length >= 0.5;
  const extra = alreadyCited || repeats ? "" : findings;
  const parts = leadText ? [leadText, extra] : [findings || e.intro, e.limit];
  return {
    summary: citeEducation(parts.filter(Boolean).join(" "), research),
    rest: science.filter(s => s !== lead),
  };
}

/** One related product for a topic, with a relevance line tied to that subject. */
export function relatedProduct(topicId: string, productId: string | undefined, catalog: Map<string, PeppyProduct>, why?: string): PeppyProductSuggestion | null {
  const topic = TOPICS_BY_ID.get(topicId);
  if (!topic || topic.productPolicy === "never") return null;
  const tp = productId ? topic.products.find(p => p.id === productId) : fairOrder(topic.products).find(p => catalog.get(p.id)?.inStock);
  const product = tp && catalog.get(tp.id);
  if (!tp || !product || !product.inStock || isHiddenProduct(product)) return null;
  const line = why ?? cardRelevance(tp.why);
  if (!isCompliantProductCopy(line) || !isCompliantEvidenceNote(tp.evidenceNote)) return null;
  return withCardFacts({ product, why: line, evidenceNote: tp.evidenceNote }, tp);
}

/** Explains how two body systems relate, with one related product for each. */
function composeRelationAnswer(
  analysis: Analysis,
  catalog: Map<string, PeppyProduct>,
  liveSources: ResearchSource[],
  used: Set<string>
): PeppyResponse | null {
  const level = readerLevel(analysis.message, analysis.history);
  const cards = (list: (PeppyProductSuggestion | null)[]) =>
    analysis.productsAllowed ? list.filter((c): c is PeppyProductSuggestion => !!c) : [];

  if (isPinealThyroidQuestion(analysis.message)) {
    const research = pickSources(["pmid:12019356", "pmid:19024016", "pmid:17969590", "pmid:16075681"], liveSources);
    const text = [PINEAL_THYROID.intro, PINEAL_THYROID.evidence, PINEAL_THYROID.limit, level === "advanced" ? PINEAL_THYROID.advanced : ""].filter(Boolean).join(" ");
    return {
      ...base(analysis),
      summary: citeEducation(text, research),
      sections: [],
      learnMore: [
        { heading: "Peptide research on these glands", body: citeEducation("In chickens with the pituitary removed, the tetrapeptide Ala-Glu-Asp-Gly was followed by changes in thyroid hormone levels and thyroid structure {pmid:19024016}. This was a small animal study.", research) },
        { heading: "Pineal peptides and melatonin", body: citeEducation("In a small study of old monkeys and older adults, the pineal peptide preparations Epithalamin and Epitalon restored night-time melatonin release {pmid:17969590}.", research) },
      ],
      research,
      evidenceNote: "The pineal–thyroid relationship is described mainly in experimental studies.",
      followUps: ["Would you like to know how the pineal gland regulates melatonin?"],
      suggestions: suggestionFor(TOPICS_BY_ID.get("epitalon"), used),
      products: cards([
        relatedProduct("sleep", "endoluten", catalog, "Natural pineal gland peptide complex."),
        relatedProduct("thyroid", "thyreogen", catalog, "Natural thyroid gland peptide complex."),
      ]),
      topics: ["epitalon", "thyroid"],
      productIntent: "discovery",
    };
  }

  if (!RELATION_ASK.test(analysis.message) || asksForRecommendation(analysis.message)) return null;
  const pair = analysis.topics.filter(t => TOPIC_EDUCATION[t.id] && t.productPolicy !== "never").slice(0, 2);
  if (pair.length < 2) return null;
  const [a, b] = pair;
  if ((a.id === "thymus" && b.id === "immune") || (a.id === "immune" && b.id === "thymus")) return null;
  if ((a.id === "epitalon" && b.id === "sleep") || (a.id === "sleep" && b.id === "epitalon")) return null;
  const ea = TOPIC_EDUCATION[a.id];
  const eb = TOPIC_EDUCATION[b.id];
  const overlap = WELLNESS_OVERLAPS.find(o => (o.a === a.id && o.b === b.id) || (o.a === b.id && o.b === a.id))?.overlap;
  const research = pickSources([...educationSources(ea.evidence), ...educationSources(eb.evidence), ...a.sourceIds.slice(0, 1), ...b.sourceIds.slice(0, 1)], liveSources);
  const first = (s: string) => sentenceChunks(s)[0] ?? s;
  const text = overlap
    ? [overlap, "This is a general connection between body systems. It doesn't show that products associated with either one affect the other."].join(" ")
    : [first(ea.intro), first(eb.intro), "I don't have curated research that directly links these two, so I won't speculate about a connection."].join(" ");
  const products = cards([relatedProduct(a.id, undefined, catalog), relatedProduct(b.id, undefined, catalog)])
    .filter((c, i, all) => all.findIndex(o => o.product.id === c.product.id) === i);
  return {
    ...base(analysis),
    summary: citeEducation(text, research),
    sections: [],
    learnMore: nonEmpty([
      ...(ea.evidence ? [{ heading: a.label, body: citeEducation(`${ea.evidence} ${ea.limit}`, research) }] : []),
      ...(eb.evidence ? [{ heading: b.label, body: citeEducation(`${eb.evidence} ${eb.limit}`, research) }] : []),
    ]),
    research,
    evidenceNote: a.evidenceNote,
    followUps: [ea.followUp],
    suggestions: suggestionFor(a, used),
    products,
    topics: [a.id, b.id],
    productIntent: "discovery",
  };
}

const nonEmpty = (list: AnswerSection[]) => (list.length ? list : undefined);

/** Outcomes Pepita never surfaces in its own prose. */
const HIDDEN_OUTCOME = /life ?span|mortality|surviv|tumou?r|cancer|oncolog/i;
const SCIENCE_HEADING = /research|mechanism|established|uncertain|differ|vs\b|fit|sub-lines|omega|AA-1/i;

/** A topic's deeper science, taken from its curated sections when it has no learnMore of its own. */
function topicScience(topic: Topic, catalog: Map<string, PeppyProduct>): AnswerSection[] {
  const out: AnswerSection[] = [];
  for (const sec of topic.sections) {
    if (!SCIENCE_HEADING.test(sec.heading ?? "")) continue;
    const body = sec.body
      .split("\n")
      .map(line => {
        const bullet = line.match(/^\s*[-•*]\s+/);
        const kept = sentenceChunks(bullet ? line.slice(bullet[0].length) : line).filter(s => !HIDDEN_OUTCOME.test(s));
        return kept.length ? (bullet ? "- " : "") + kept.join(" ") : "";
      })
      .filter(Boolean)
      .join("\n");
    if (answerWordCount(body) >= 12) out.push({ ...sec, body });
  }
  return cleanSections(out, catalog).slice(0, 3);
}

/** When the customer explicitly asks for detail, the deeper science is part of the answer itself. */
function withRequestedDetail(response: PeppyResponse, message: string): PeppyResponse {
  const more = response.learnMore ?? [];
  if (!asksForDetail(message) || !more.length) return response;
  const take = more.slice(0, 3);
  const rest = more.slice(take.length);
  return {
    ...response,
    level: "deep",
    summary: [response.summary, ...take.map(s => s.body.replace(/^[-•*]\s+/gm, "").replace(/\n+/g, " "))].join("\n\n"),
    learnMore: nonEmpty(rest),
  };
}

/** Continuation lead: how what the customer shared changes the picks (no restart). */
function refinedLead(topic: Topic, products: PeppyProductSuggestion[], p: PeppyProfile): string {
  const first = products[0];
  if (!first) return firstSentenceOf(topic.summary);
  const daily = first.family === "prime-peptide";
  const why = daily
    ? "With regular load on your joints, a daily formula that pairs cartilage peptides with joint nutrients is one relevant option"
    : p.goal === "prevention"
      ? "For a prevention goal, a short organ-specific bioregulator course is one relevant option"
      : "An organ-specific cartilage bioregulator course is one relevant option";
  return `${why}. ${first.product.name} is shown first below${products.length > 1 ? `, alongside ${products.slice(1).map(x => x.product.name).join(" and ")}` : ""}.`;
}

function conditionLead(message: string): string {
  const condition = namedCondition(message);
  return condition
    ? `Supplements and peptides — including ours — aren't a treatment for ${condition}, and there's no good human evidence that they prevent or cure it. Please let your doctor guide care for it. Here is what the general research describes.`
    : "Supplements and peptides — including ours — aren't a treatment for medical conditions. Please let your doctor guide care. Here is what the general research describes.";
}

function composeProductAnswer(
  analysis: Analysis,
  product: PeppyProduct,
  catalog: Map<string, PeppyProduct>,
  liveSources: ResearchSource[],
  used: Set<string>
): PeppyResponse {
  const askedTopics = topicScores(analysis.message);
  const homeTopics = topicsForProduct(product.id);
  const home = homeTopics.find(t => t.id === PRODUCT_HOME_TOPIC[product.id]) ?? homeTopics.find(t => !["course-protocols", "epitalon", "men", "longevity"].includes(t.id)) ?? homeTopics[0];
  const topic =
    askedTopics.find(t => t.products.some(p => p.id === product.id)) ??
    home ??
    analysis.topics[0];
  const ev = PRODUCT_EVIDENCE[product.id];
  const sections: AnswerSection[] = [];

  // Dosing comes ONLY from verified fields in product-data.json (never from free catalog text).
  const dosing = analysis.intent === "dosage" ? dosingAnswer(product.id, product.name, packFromConversation(analysis, product.name)) : null;

  const ingredients = product.ingredients.length
    ? product.ingredients.join(", ")
    : "";
  const dietaryNote = DIETARY_QUESTION.test(analysis.message)
    ? REVILAB_DIETARY[product.id]
    : undefined;
  const what = ev
    ? `${product.name} is ${ev.lineage}.`
    : `${product.name}${product.summary ? ` — ${product.summary}` : " is in our catalog."}`;
  sections.push({
    heading: "What it is",
    body: [what, ingredients ? `**Listed ingredients:** ${ingredients}.` : ""]
      .filter(Boolean)
      .join("\n\n"),
  });
  if (dietaryNote)
    sections.push({ heading: "Vegan and animal origin", body: dietaryNote });

  const evidenceBody = ev
    ? `${ev.productNote}${ev.sourceIds.length ? " The studies below are about the ingredient or related preparations, not this exact product." : ""}`
    : "We don't have curated research for this exact product. Any studies on its individual ingredients don't show what the finished formula does.";
  sections.push({ heading: "What the research says", body: evidenceBody });

  if (topic && analysis.intent !== "dosage") {
    sections.push({
      heading: "Is it worth it?",
      body: `${sentenceChunks(topic.summary)[0]} A product like this is optional; if you're curious about a bioregulator, talk it over with your clinician first.`,
    });
  }

  const showCard = analysis.productsAllowed && !analysis.guards.disease;
  const tp = topic?.products.find(p => p.id === product.id);
  const card: PeppyProductSuggestion = {
    product,
    why: productWhyFromCatalog(product, topic),
    evidenceNote:
      tp?.evidenceNote ??
      ev?.productNote ??
      "This finished product hasn't been tested in published trials.",
  };
  const evidenceOk = isCompliantEvidenceNote(card.evidenceNote);
  const record = productRecord(product);
  const sourceIds = ev?.sourceIds.length ? ev.sourceIds : isKhavinsonPeptide(record) ? [...productClaimSources(product.id), GENERAL_PEPTIDE_SOURCE] : [];
  const research = pickSources(sourceIds, liveSources, 4);
  const limitation = productLimitation(product, ev?.productNote);
  const ingredientsAsked = INGREDIENTS.test(analysis.message) ? ingredientAnswer(product, ev?.lineage) : null;
  let summary: string;
  let science: AnswerSection[] = [];
  if (analysis.intent === "dosage") summary = dosing!.text;
  else if (dietaryNote) summary = product.name + ": " + dietaryNote;
  else if (PRICE.test(analysis.message) && analysis.intent !== "safety" && product.priceUSD > 0) {
    summary = `${product.name} starts at $${Number.isInteger(product.priceUSD) ? product.priceUSD : product.priceUSD.toFixed(2)}.${showCard && evidenceOk && product.inStock ? " The product card below shows the available sizes." : ""}`;
  } else if (analysis.intent === "safety") {
    const combining = /\b(?:interact\w*|combine|combining|together with|mix(?:ing)? with|at the same time as|(?:take|use|taking)\b.{1,40}\bwith)\b/i.test(analysis.message);
    const lead = combining
      ? `There are no published interaction studies for ${product.name}, so that combination hasn't been tested. Check with your pharmacist or doctor before combining it with anything else.`
      : isKhavinsonPeptide(record)
        ? sideEffectsResponse([product]).summary
        : `${product.name} hasn't been through systematic safety studies, so its side effects aren't well documented.`;
    const cautions = ingredientCautions(product);
    if (cautions.length) {
      summary = `${product.name} contains ingredients with known cautions. ${cautions[0]} Check with your pharmacist or doctor before ${combining ? "combining it with anything else" : "using it"}.`;
    } else summary = `${lead} Stop and seek care for signs of an allergic reaction, such as a rash, itching or swelling.`;
  } else if (ingredientsAsked) {
    summary = ingredientsAsked;
    science = productScience(product, record, research, ev, summary).filter(s => s.heading !== "Composition");
  } else if (analysis.intent === "evidence") {
    const findings = productFindings(record, research, 2, "direct");
    const lead = product.id === "chitomur" ? "Chitomur has been examined in two Russian studies from the developers' institute, which have not been independently replicated." : limitation.includes(product.name) ? limitation : `${product.name} has no published trials as a finished product.`;
    // Name the outcome the customer asked about, not the product's usual topic.
    const askedOutcome = topicScores(analysis.message.split(product.name).join(" ")).find(t => t.products.length > 0 && !/^(?:course-protocols|khavinson-evidence|bioregulators|epitalon|revilab-)/.test(t.id));
    const outcome = askedOutcome ?? topic;
    summary = findings.length
      ? [lead, findings.join(" ")].join("\n\n")
      : limitation.includes(product.name) || /Explore the science|literature reviewed/.test(limitation)
        ? limitation
        : `Published research specifically on ${product.name} itself was not identified in the literature reviewed, so how well it works${outcome ? ` for ${toInlinePhrase(outcome.label)}` : ""} has not been established.`;
    science = productScience(product, record, research, ev, summary);
  } else {
    const findings = productFindings(record, research, 1, "direct");
    const identity = productIdentity(product, ev?.lineage);
    const level = readerLevel(analysis.message, analysis.history);
    const seq = record.ingredients.find(i => i.sequence)?.sequence;
    const technical = level === "advanced" && seq && isKhavinsonPeptide(record) ? ` Its amino-acid sequence is ${seq}.` : "";
    summary = [identity + technical, [...findings, limitation].join(" ")].join("\n\n");
    science = productScience(product, record, research, ev, summary);
  }
  return withRequestedDetail({
    ...base(analysis),
    summary,
    sections: cleanSections(sections, catalog),
    learnMore: nonEmpty(cleanSections(science, catalog)),
    research,
    evidenceNote: ev ? ev.productNote : undefined,
    safety: dosing
      ? {
          level: "info",
          title: "Worth knowing",
          body: "Check the amount with your doctor first if you take medicines, are pregnant or breastfeeding, have a hormone-sensitive condition or have surgery coming up.",
        }
      : analysis.guards.disease
      ? {
          level: "caution",
          title: "About your condition",
          body: "Supplements aren't a treatment for a diagnosed condition. Please involve your doctor before adding anything.",
        }
      : undefined,
    followUps: [],
    suggestions: [
      `Is ${product.name} safe with my medications?`,
      ...(analysis.intent === "dosage"
        ? []
        : [`How do I take ${product.name}?`]),
      ...suggestionFor(topic, used),
    ]
      .filter(
        (s, i, arr) => arr.indexOf(s) === i && !used.has(normalizeForMatch(s))
      )
      .slice(0, PEPPY_LIMITS.maxSuggestions),
    products: showCard && evidenceOk && product.inStock ? [card] : [],
    dosingFacts: dosing?.verified
      ? { product: product.name, dose: dosing.dose ?? verified(product.id, "labelDirections") ?? "", source: dosing.source ?? "Manufacturer label directions" }
      : undefined,
    topics: topic ? [topic.id] : [],
  }, analysis.message);
}

/** Answer about one or more AA-1..AA-17 codes from the verified Revilab glossary. */
function composeAaAnswer(
  analysis: Analysis,
  codes: AaComplex[],
  used: Set<string>
): PeppyResponse {
  const topic = TOPICS_BY_ID.get("revilab-aa-complexes");
  const dietary = DIETARY_QUESTION.test(analysis.message);
  const sections: AnswerSection[] = codes.map(a => ({
    heading: a.code + ": " + a.tissue,
    body: aaDetail(a),
  }));
  if (dietary) {
    sections.push({
      heading: "Vegan and animal origin",
      body: "The AA-1 to AA-17 peptide complexes are synthesized short peptides, not extracts of animal organs. The finished Revilab products aren't vegan, though, because they contain animal-derived co-ingredients such as lactose, fish-oil omega-3s, gelatin or bee propolis, depending on the product.",
    });
  }
  const ids = Array.from(new Set(codes.flatMap(a => a.sourceIds)));
  return {
    ...base(analysis),
    summary: codes.map(aaDetail).join(" "),
    sections: codes.length > 1 || dietary ? sections : sections.slice(0, 0),
    research: pickSources(ids, [], 3),
    evidenceNote: topic?.evidenceNote,
    suggestions: ["What are the AA peptide complexes?", "What is Revilab?", "Is Revilab vegan?"].filter(
      s => !used.has(normalizeForMatch(s))
    ),
    topics: ["revilab-aa-complexes"],
  };
}

/** Pack size the user mentioned in this conversation ("I have Endoluten 60", "60 capsules"). */
function packFromConversation(analysis: Analysis, name: string): number | null {
  const text = [analysis.message, ...analysis.history.filter(h => h.role === "user").map(h => h.content)].join(" ");
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = text.match(new RegExp(`${esc}\\s*(?:N\\s*)?(\\d{2,3})\\b`, "i")) ?? text.match(/\b(\d{2,3})[- ]?(?:caps?|capsules?|count|tablets?)\b/i);
  return m ? Number(m[1]) : null;
}

const SUBSTANCES: Record<string, string> = {
  melatonin: "a hormone your pineal gland makes, and also sold as a supplement",
  collagen: "a structural protein",
  ashwagandha: "an herb",
  magnesium: "a mineral",
};

/**
 * Data-built answers for question shapes the topic library doesn't cover well. These are rules, not
 * canned answers: wording is assembled from catalog evidence (lineage) and verified product data.
 */
function patternAnswer(a: Analysis): Partial<PeppyResponse> | null {
  const msg = a.message.toLowerCase();
  const [p1, p2] = a.mentioned;
  const lineage = (p: PeppyProduct) => PRODUCT_EVIDENCE[p.id]?.lineage;
  const card = (p: PeppyProduct): PeppyProductSuggestion => ({
    product: p,
    why: productWhyFromCatalog(p, topicsForProduct(p.id).find(t => t.id === PRODUCT_HOME_TOPIC[p.id]) ?? topicsForProduct(p.id)[0]),
    evidenceNote: PRODUCT_EVIDENCE[p.id]?.productNote ?? "This finished product hasn't been tested in published trials.",
  });

  // "Is Endoluten the same as melatonin?"
  const sub = Object.keys(SUBSTANCES).find(k => new RegExp(`\\b${k}\\b`).test(msg));
  if (p1 && !p2 && sub && /\b(same|the same thing|equivalent|just|basically|vs\.?|versus|different|like)\b/.test(msg) && lineage(p1)) {
    return {
      summary: `No. ${sub[0].toUpperCase()}${sub.slice(1)} is ${SUBSTANCES[sub]}; ${p1.name} is ${lineage(p1)}. They're different substances, even if they get talked about in the same breath. Researchers have looked at pineal peptides mostly in lab and animal studies plus small human studies, and none of that shows ${p1.name} acts like ${sub}.`,
      suggestions: [`Can I take ${p1.name} with ${sub}?`, `How do I take ${p1.name}?`],
      products: [card(p1)],
    };
  }

  // Combinations: "Can I take X and Y together?"
  if (p1 && p2 && /\b(together|combine|combined|combination|stack|at the same time|and)\b/.test(msg) && /\b(can i|safe|ok|okay|together|combine|stack)\b/.test(msg) && !/\b(or|vs\.?|versus|compare|difference|better)\b/.test(msg)) {
    return {
      summary: `Nobody has published studies of ${p1.name} and ${p2.name} taken together, so it's genuinely unknown whether the combination adds anything, and "each is sold on its own" doesn't make the pair automatically safe. If you take medicines or have a health condition, run the combination past your doctor first.`,
      safety: { level: "info", title: "Worth knowing", body: "Bring both labels to your doctor or pharmacist, along with everything else you take." },
      suggestions: [`How do I take ${p1.name}?`, `How do I take ${p2.name}?`],
      products: [],
    };
  }

  // Comparisons: "Vesugen or Ventfort?"
  if (p1 && p2 && /\b(or|vs\.?|versus|compare|difference|better)\b/.test(msg)) {
    const dirs = [p1, p2]
      .map(p => ({ p, d: storefrontDirections(p.id) }))
      .filter((x): x is { p: PeppyProduct; d: NonNullable<ReturnType<typeof storefrontDirections>> } => !!x.d);
    const records = [productRecord(p1), productRecord(p2)];
    const take = buildPepitasTake(records, analyzeCompareOverlap(records)).replace(/ below/g, "");
    return {
      summary: /clinically superior/.test(take) ? take : `${take} They haven't been compared directly in published studies.`,
      ...(dirs.length
        ? {
            sections: [
              {
                heading: "Past manufacturer recommendations",
                body: dirs.map(x => `- **${x.p.name}:** ${x.d.text}`).join("\n"),
              },
            ],
          }
        : {}),
      suggestions: [`How do I take ${p1.name}?`, `How do I take ${p2.name}?`],
      products: [card(p1), card(p2)],
    };
  }

  // "Do I take every peptide daily?"
  if (!p1 && /\b(every|all|each)\b.*\b(peptides?|bioregulators?|products?)\b.*\b(daily|every day|each day)\b/.test(msg)) {
    const ex = nonDailyExamples().slice(0, 2);
    return {
      summary: `No, schedules differ from product to product. Many labels are daily, but not all${ex.length ? `: for example, ${ex.map(e => `${e.name} ${e.kind}`).join(", and ")}` : ""}. Tell me which product you have and I'll check its exact instructions.`,
      suggestions: ex.map(e => `How do I take ${e.name}?`).slice(0, 2),
      products: [],
    };
  }

  // Bladder symptoms after ketamine: red-flag note before anything else.
  if (/ketamine/.test(msg) && /bladder|urin/.test(msg)) {
    return {
      summary: `Research on supplements for this specific situation is limited, and I wouldn't start there. Ketamine use can seriously damage the bladder and urinary tract, so a urologist should assess your symptoms first; that matters more than any product choice. I don't have a product by that name in our catalog, so I can't tell you what it contains.`,
      safety: { level: "caution", title: "Worth knowing", body: "Blood in the urine, pain, or needing to go very often are reasons to see a doctor soon." },
      suggestions: ["What should I ask my doctor?"],
      products: [],
    };
  }
  return null;
}

function firstSentenceOf(text: string): string {
  // sentenceChunks keeps abbreviations whole ("Anti-A.G.E.", "U.S.", "0.3 mg").
  const t = text.replace(/\s+/g, " ").trim();
  return sentenceChunks(t)[0] ?? t;
}

export { TOPICS_BY_ID };
