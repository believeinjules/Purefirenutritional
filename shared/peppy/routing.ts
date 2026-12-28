/**
 * Which engine answers a Pepita question.
 *  - lookup: a plain fact from the catalog or manufacturer data (price, directions, ingredients,
 *    FDA status, AA codes) is answered deterministically.
 *  - routine: a short, single-product or definition question that a smaller model may answer.
 *  - complex: everything else, including safety, comparisons, research and follow-ups.
 */
import { asksForRecommendation, readerLevel } from "./communication.js";
import { questionDepth } from "./disclosure.js";
import type { Analysis } from "./engine.js";
import { GOLD } from "./gold.js";
import { hasProfile } from "./profile.js";
import { aaCodesIn } from "./revilab.js";
import type { PeppyResponse } from "./types.js";

export type AiTier = "routine" | "complex";

const normalize = (s: string) =>
  s.toLowerCase().replace(/[’‘]/g, "'").replace(/[?!.]+$/g, "").replace(/\s+/g, " ").trim();

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The question with the named product replaced by "x". */
function template(message: string, productName: string): string | null {
  const m = normalize(message);
  const name = normalize(productName);
  const variants = [name, name.replace(/[^a-z0-9 ]/g, ""), name.replace(/^revilab /, "")];
  for (const v of variants) {
    if (!v) continue;
    const re = new RegExp(`(^|[^a-z0-9])${escape(v)}(?=$|[^a-z0-9])`);
    if (re.test(m)) return m.replace(re, "$1x");
  }
  return null;
}

const PRICE_LOOKUP =
  /^(?:how much (?:is|does) x(?: cost)?|what(?:'s| is) the (?:price|cost) (?:of|for) x|(?:the )?(?:price|cost) (?:of|for) x|x (?:price|cost))$/;
const DOSE_LOOKUP =
  /^(?:how (?:do|should) i (?:take|use) x|how (?:much|many|often) (?:of )?x (?:should|do) i take|how often (?:should|do) i take x|what(?:'s| is) the (?:dosage|dose|dosing) (?:for|of) x|x (?:dosage|dose|dosing|directions)|(?:dosage|dose|directions) (?:for|of) x|how long is a course of x|how (?:do|should) i take x \d+ capsules)$/;
const INGREDIENT_LOOKUP =
  /^(?:what(?:'s| is) in x|what (?:are the )?ingredients (?:are )?(?:in|of) x|what does x contain|x ingredients|(?:the )?ingredients (?:in|of) x)$/;
const FDA_LOOKUP =
  /^(?:is|are) (?:x|it|this|these|they|your products|peptides|these peptides|khavinson peptides|peptide bioregulators) (?:fda[- ]approved|approved by the fda)$/;
const AA_LOOKUP = /^(?:what(?:'s| is) aa|what does aa (?:mean|stand for)|aa|tell me about aa)$/;

function hasGuard(a: Analysis): boolean {
  return !!a.redFlag || !!a.safetyKind || Object.values(a.guards).some(Boolean);
}

/** A plain lookup the deterministic answer fully covers, or null. */
export function lookupReason(a: Analysis, draft: PeppyResponse): string | null {
  if (hasGuard(a) || a.continuation || a.mentioned.length > 1) return null;
  const m = normalize(a.message);
  const product = a.mentioned[0];
  const t = product ? template(a.message, product.name) : m;
  if (!t) return null;
  if (FDA_LOOKUP.test(t) && /FDA premarket approval/.test(draft.summary)) return "lookup:fda";
  if (!product) {
    if (aaCodesIn(a.message).length === 1 && AA_LOOKUP.test(m.replace(/\baa[\s-]?0?\d{1,2}\b/, "aa"))) return "lookup:aa-code";
    return null;
  }
  if (PRICE_LOOKUP.test(t) && product.priceUSD > 0 && draft.summary.startsWith(`${product.name} starts at $`)) return "lookup:price";
  if (DOSE_LOOKUP.test(t) && a.intent === "dosage" && draft.dosingFacts?.product === product.name) return "lookup:dosing";
  if (INGREDIENT_LOOKUP.test(t) && draft.summary.startsWith(product.name) && !draft.safety && (a.intent === "info" || a.intent === "general"))
    return "lookup:ingredients";
  return null;
}

const MECHANISM_ASK =
  /\b(?:how (?:do|does|did|would|can|is|are)\b|why\b|what role|mechanism|process(?:es|ing)?\b|metaboli\w*|regulat\w*|turnover|formation|signal\w*|pathway|gene|genetic|epigenetic|molecular|cellular|cells?\b|receptor|enzyme|hormone\w*|physiology|biolog\w*|explain)\b/i;

const ORGAN_BIOLOGY = /^(?:what (?:does|do) (?:the |our |your )?[a-z ]{3,30} do|what (?:is|are) (?:the )?(?:function|purpose|role)s? of|what happens (?:to|in|when))\b/;
const EMBEDDED_SCIENCE =
  /\b(?:oxidative|neurons?|telomer\w*|melatonin|dna|epigenetic\w*|mitochondri\w*|absorb\w*|absorption|bioavailab\w*|metaboli\w*|enzymes?|receptors?|peptides? (?:affect|influence|interact|act)|(?:affect|influence|interact with|act on)\w* (?:the )?(?:brain|liver|cells?|genes?|dna|memory|joints?|cartilage))\b/;

/**
 * Broad curated answers match a single keyword ("liver", "brain"). A scientific question that
 * merely mentions that keyword goes to the AI, with the curated answer kept as its fallback.
 */
export function curatedNeedsAi(a: Analysis, draft: PeppyResponse): boolean {
  if (!draft.gold || draft.layout || draft.protocols?.length || draft.dosingFacts || draft.safety) return false;
  if (hasGuard(a) || a.intent === "safety" || a.intent === "dosage") return false;
  const gold = GOLD.find(g => g.id === draft.gold);
  if (!gold || !["symptom", "efficacy", "research", "product-info", "comparison"].includes(gold.intent)) return false;
  const m = normalize(a.message).replace(/^(?:can you |could you )?tell me about\b/, "what is").replace(/^(?:can you |could you )?(?:tell me|explain to me)\b/, "explain");
  if (asksForRecommendation(m) || /\b(?:i|my|me|i'm|im|mine|myself)\b/.test(m)) return false;
  if (gold.intent === "comparison") return MECHANISM_ASK.test(m) && !/^how (?:do|does|are|is)\b.*\b(?:differ|different|compare)\b/.test(m) && m.split(" ").length >= 6;
  if (readerLevel(m) === "advanced") return true;
  if (gold.intent === "symptom" && (ORGAN_BIOLOGY.test(m) || EMBEDDED_SCIENCE.test(m))) return true;
  if (gold.intent === "product-info" && EMBEDDED_SCIENCE.test(m)) return true;
  if (gold.intent === "product-info" && /\b(?:mechanism|how|why|work\w*)\b/.test(m)) return true;
  return MECHANISM_ASK.test(m) && m.split(" ").length >= 5;
}

const ROUTINE_PRODUCT = /^(?:what(?:'s| is) x|tell me about x|describe x|is x (?:vegan|vegetarian|animal[- ]derived|natural|synthetic))$/;
const ROUTINE_DEFINITION = /^(?:what(?:'s| is| are) (?:a |an |the )?(?:peptides?|peptide bioregulators?|bioregulators?|khavinson peptides?|revilab|cytomax(?:es)?|cytogens?))$/;

/** Routine only for short, impersonal, single-subject questions; anything uncertain is complex. */
export function aiTier(a: Analysis, comparing: boolean): AiTier {
  if (comparing || hasGuard(a) || a.continuation || a.history.length) return "complex";
  if (hasProfile(a.profile)) return "complex";
  if (a.intent !== "info" && a.intent !== "general") return "complex";
  if (readerLevel(a.message) !== "general" || asksForRecommendation(a.message)) return "complex";
  if (questionDepth(a.message, { products: a.mentioned.length, intent: a.intent }) !== "simple") return "complex";
  if (a.mentioned.length === 1) {
    const t = template(a.message, a.mentioned[0].name);
    return t && ROUTINE_PRODUCT.test(t) ? "routine" : "complex";
  }
  return a.mentioned.length === 0 && ROUTINE_DEFINITION.test(normalize(a.message)) ? "routine" : "complex";
}

const PERSONAL =
  /\b(?:i|i'm|im|i've|i'd|me|my|mine|myself|we|our|us|you|your|he|she|him|her|his|they|their|mom|mum|dad|mother|father|wife|husband|son|daughter|child|kid|friend|partner|doctor|patient)\b|@|https?:|\d{3,}/i;
const GENERIC_ASK =
  /^(?:what(?:'s| is| are| does| do)|how (?:do|does|is|are)|why (?:do|does|is|are)|tell me about|explain|compare|is|are|does|do|can)\b|\bvs\.?\b|\bversus\b/i;

/**
 * Only impersonal, standalone questions may share a cached answer. The cache key also covers
 * the full model input, so an answer is reused only for an identical request.
 */
export function isCacheableQuestion(a: Analysis): boolean {
  if (a.history.length || a.continuation || hasGuard(a)) return false;
  if (a.intent === "safety" || a.intent === "dosage") return false;
  if (hasProfile(a.profile)) return false;
  const m = normalize(a.message);
  if (m.length > 120 || m.split(" ").length > 16) return false;
  if (!/^[a-z0-9 '\-.,&/]+$/.test(m)) return false;
  if (PERSONAL.test(m.replace(/^tell me about\b/, ""))) return false;
  if (/\b(?:this|these|that|those|it|them|one|someone|named|called|age|years? old|diagnos\w*|symptom\w*|pain|disease|condition|cancer|pregnan\w*|medication\w*|medicines?|drugs?)\b/.test(m)) return false;
  if (a.topics.length === 0 && a.mentioned.length === 0) return false;
  return GENERIC_ASK.test(m);
}
