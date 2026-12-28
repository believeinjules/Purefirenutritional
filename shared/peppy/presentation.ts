/**
 * How products appear beside an answer: cards for a specific product or peptide, an
 * understated category link for general or organ-specific science, and nothing commercial
 * for sensitive questions.
 */
import { DISEASE_TERMS, isCompliantEvidenceNote, isCompliantProductCopy } from "./claims.js";
import { asksForRecommendation, isPinealThyroidQuestion, RELATION_ASK } from "./communication.js";
import { BIOREGULATORS_LINK, categoryLinkFor } from "./discovery.js";
import { relatedProduct, withCardFacts, productWhyFromCatalog, type Analysis } from "./engine.js";
import { isDoctorOnly } from "./manufacturer-guide.js";
import { TOPICS } from "./topics.js";
import { namedCondition } from "./safety.js";
import type { PeppyHistoryTurn, PeppyProduct, PeppyProductSuggestion, PeppyResponse } from "./types.js";

/** Conditions where no commercial suggestion belongs beside the answer. */
const SENSITIVE_CONDITION =
  /\b(?:alzheimer\w*|dementia|parkinson\w*|huntington\w*|hiv|aids|hepatitis|cirrhosis|heart failure|heart attack|myocardial|stroke|kidney disease|renal failure|covid\w*|coronavirus|schizophren\w*|bipolar|depression|depressive|autism|adhd|glaucoma|macular degeneration|retinopath\w*|autoimmun\w*|lupus|pneumonia|infection\w*)\b/i;

/** The body system a named condition concerns, used only to find related products. */
const CONDITION_TOPIC: Array<[RegExp, string]> = [
  [/hypothyroid|hyperthyroid|hashimoto|graves|thyroiditis/i, "thyroid"],
  [/arthritis|osteoarthr|osteoporo|gout/i, "joints"],
  [/hypertension|blood pressure|hypotension|heart disease|coronary|atheroscl|cholesterol|dyslipid/i, "heart"],
  [/fatty liver/i, "liver"],
  [/asthma|copd|bronchitis/i, "respiratory"],
  [/psoriasis|eczema/i, "skin"],
  [/insomnia|sleep apnea/i, "sleep"],
  [/cataract/i, "eyes"],
  [/prostatitis|prostate enlargement|\bbph\b|erectile|impotence/i, "male-reproductive"],
  [/nephropath/i, "kidney"],
  [/anemi|anaemi/i, "fatigue"],
  [/ulcer/i, "digestion"],
  [/migraine|neuropath/i, "brain"],
];

export function conditionTopic(message: string): string | null {
  return CONDITION_TOPIC.find(([re]) => re.test(message))?.[1] ?? null;
}

/** A question that mentions a medical condition without asking for a cure. */
export function isMedicalContext(a: Analysis): boolean {
  if (a.guards.disease) return true;
  if (!DISEASE_TERMS.test(a.message)) return false;
  return a.mentioned.length > 0 || SENSITIVE_CONDITION.test(a.message) || isDoctorOnly(a.message) ||
    /\b(?:help\w*|good for|useful|work\w*|support\w*|take|taking|use|using|for)\b/i.test(a.message) && !/\binsomnia\b/i.test(a.message);
}

export function isSensitiveMedical(a: Analysis): boolean {
  return (
    !!a.redFlag ||
    !!a.safetyKind ||
    a.guards.pregnancy ||
    a.guards.pediatric ||
    a.guards.drugReplacement ||
    a.guards.doctorOnly ||
    SENSITIVE_CONDITION.test(a.message) ||
    isDoctorOnly(a.message) ||
    /\bketamine\b/i.test(a.message)
  );
}

/** Medical-context questions where related products may stay discoverable. */
export function medicalDiscoveryAllowed(a: Analysis): boolean {
  return isMedicalContext(a) && !isSensitiveMedical(a) && a.productsAllowed && a.intent !== "dosage" && a.intent !== "safety";
}

function productCard(product: PeppyProduct): PeppyProductSuggestion | null {
  if (!product.inStock) return null;
  const tp = TOPICS.flatMap(t => t.products).find(p => p.id === product.id);
  const why = productWhyFromCatalog(product, TOPICS.find(t => t.products.some(p => p.id === product.id)));
  const evidenceNote = tp?.evidenceNote ?? "This finished product hasn't been tested in published trials.";
  if (!isCompliantProductCopy(why) || !isCompliantEvidenceNote(evidenceNote)) return null;
  return withCardFacts({ product, why, evidenceNote }, tp);
}

/** The named product plus the product most associated with the condition's body system. */
export function medicalContextProducts(a: Analysis, catalog: Map<string, PeppyProduct>): PeppyProductSuggestion[] {
  if (!medicalDiscoveryAllowed(a)) return [];
  const out: PeppyProductSuggestion[] = [];
  for (const p of a.mentioned.slice(0, 2)) {
    const c = productCard(p);
    if (c) out.push(c);
  }
  const topic = conditionTopic(a.message);
  const related = topic ? relatedProduct(topic, topic === "thyroid" ? "thyreogen" : undefined, catalog) ?? relatedProduct(topic, undefined, catalog) : null;
  if (related && !out.some(c => c.product.id === related.product.id)) out.push(related);
  return out.slice(0, 3);
}

const NAMED_PEPTIDE =
  /\b(?:epitalon|epithalon|epithalamin\w*|aedg|edr|ked|aed|edl|edg|edp|aedl|vilon|thymalin|cortexin|cortagen|pancragen|retinalamin|cardiogen|livagen|prostamax|aa[\s-]?\d{1,2}|ac[\s-]?\d{1,2}|a[\s-]?\d{1,2})\b/i;

const GENERAL_SCIENCE =
  /\b(?:peptides?|bioregulators?|khavinson|cytomax\w*|cytogens?)\b/i;
const SCIENCE_ASK =
  /\b(?:how|why|what (?:is|are|does|do|role|happens)|mechanism\w*|explain|affect\w*|influenc\w*|regulat\w*|interact\w*|absorb\w*|survive|digest\w*|metaboli\w*|function\w*|role|work\w*|gene|dna|cells?|cellular|molecular|biology|biological|physiology|research|stud\w*|evidence)\b/i;
const PERSONAL = /\b(?:i|i'm|im|i've|me|my|mine|myself|we|our)\b/i;
const ABSORPTION = /\b(?:oral\w*|swallow\w*|survive|absorb\w*|absorption|bioavailab\w*|digest(?:ed|ion)?|broken down|break down)\b/i;

export type ScienceKind = "general" | "organ" | null;

/** Whether a question is about peptide science in general or about one organ's biology. */
export function scienceKind(a: Analysis): ScienceKind {
  const m = a.message.replace(/[’‘]/g, "'");
  if (a.mentioned.length || NAMED_PEPTIDE.test(m)) return null;
  if (asksForRecommendation(m) || a.intent === "product-finding" || a.intent === "safety" || a.intent === "dosage") return null;
  if (PERSONAL.test(m.replace(/^(?:tell me|explain to me|can you tell me)\b/i, ""))) return null;
  if (isMedicalContext(a) || a.safetyKind || a.redFlag) return null;
  if (isPinealThyroidQuestion(m) || RELATION_ASK.test(m)) return null;
  if (!SCIENCE_ASK.test(m)) return null;
  const topic = a.topics[0]?.id;
  if (topic === "bioregulators" || topic === "khavinson-evidence") return "general";
  if (GENERAL_SCIENCE.test(m) && ABSORPTION.test(m) && !/\b(?:for|help|support)\b/i.test(m)) return "general";
  if (!topic && GENERAL_SCIENCE.test(m)) return "general";
  if (topic && categoryLinkFor(topic)) return "organ";
  return null;
}

function previouslyShown(history: readonly PeppyHistoryTurn[]): Set<string> {
  const shown = new Set<string>();
  for (const h of history.slice(-6)) {
    if (h.role !== "assistant") continue;
    const line = h.content.match(/Products shown: ([^\n]+)/)?.[1];
    if (line) for (const n of line.split(", ")) shown.add(n.trim());
  }
  return shown;
}

const FOLLOW_UP = /^(?:so|and|but|then|also|what about|how about|does that|is that|does this|is this|was that|were they|do they|are they|can they|can i|what if|why)\b|\b(?:that|this|they|them|those|these|it|both)\b/i;

/** Applies the product-presentation rules to a finished answer. */
export function presentProducts(response: PeppyResponse, a: Analysis, catalog: Map<string, PeppyProduct>): PeppyResponse {
  if (response.mode === "urgent" || response.layout || response.dosingFacts || response.protocols?.length) return response;
  if (response.topics.includes("compare") || a.shippingQuestion || a.greeting || a.offTopic) return response;
  if (response.goalChoices || response.discoveryLink) return response;

  let out = response;
  if (a.mentioned.length && a.topics[0]?.id === "stress" && /\boxidative stress\b/i.test(a.message)) {
    out = { ...out, products: out.products.filter(c => a.mentioned.some(p => p.id === c.product.id)) };
  }
  if (isMedicalContext(a)) {
    const condition = namedCondition(a.message);
    const addressed = !!condition && (out.summary.toLowerCase().replace(/[’‘]/g, "'").includes(condition.toLowerCase()) || DISEASE_TERMS.test(out.summary));
    if (condition && a.mentioned.length && !a.safetyKind && !addressed) {
      out = { ...out, summary: "Supplements aren't an established treatment for " + condition + ", and your doctor is the right person to guide care for it. " + out.summary };
    }
    if (isSensitiveMedical(a)) return { ...out, products: [] };
    if (medicalDiscoveryAllowed(a) && !a.continuation) {
      const related = medicalContextProducts(a, catalog);
      const allowed = new Set(related.map(c => c.product.id));
      const kept = out.products.filter(c => allowed.has(c.product.id));
      const merged = [...kept, ...related.filter(c => !kept.some(k => k.product.id === c.product.id))].slice(0, 3);
      out = { ...out, products: merged, productIntent: "discovery" };
      if (merged.length && out.safety?.title === "About your condition" && /won't suggest products/.test(out.safety.body)) {
        out = { ...out, safety: { ...out.safety, body: "Supplements aren't a treatment for a diagnosed condition. Please involve your doctor before adding anything." } };
      }
    }
  } else if (!a.continuation && (!response.safety || response.safety.level === "info") && !response.gold?.startsWith("rf-") && response.gold !== "vertigo") {
    const kind = scienceKind(a);
    if (kind === "general") out = { ...out, products: [], discoveryLink: BIOREGULATORS_LINK };
    else if (kind === "organ") {
      const link = categoryLinkFor(a.topics[0]?.id);
      if (link) out = { ...out, products: [], discoveryLink: link };
    }
  }

  // Follow-ups don't repeat cards the customer has just seen.
  const refining = a.continuation && /^Thanks, that helps:/.test(out.summary);
  if (a.history.length && out.products.length && !refining && (a.continuation || FOLLOW_UP.test(a.message))) {
    const shown = previouslyShown(a.history);
    const askedAgain = asksForRecommendation(a.message) && !a.continuation;
    if (shown.size && !askedAgain) {
      const fresh = out.products.filter(c => !shown.has(c.product.name));
      if (fresh.length !== out.products.length) out = { ...out, products: fresh };
    }
  }
  return out;
}
