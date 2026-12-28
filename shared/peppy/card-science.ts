/**
 * The research shown inside an expanded product card: one curated statement about the
 * product's peptide or ingredient, only when it relates to what the customer asked.
 */
import { documentedSequences } from "./attribution.js";
import { normalizeCitationText } from "./citations.js";
import { pickSources, type Analysis } from "./engine.js";
import { productClaims } from "./product-brief.js";
import { isMedicalContext } from "./presentation.js";
import type { PeppyProductSuggestion, PeppyResponse } from "./types.js";

/** Subjects each curated card statement speaks to. */
const SUBJECTS: Record<string, RegExp> = {
  "pmid:39518916": /\b(?:brain|neuron\w*|nerve|memory|focus|cognit\w*|nervous)\b/i,
  "pmid:21978084": /\b(?:oxidative|oxidant|cell death|brain|neuron\w*)\b/i,
  "pmid:17969590": /\b(?:sleep\w*|melatonin|circadian|rhythm|pineal|ag(?:e)?ing|longevity)\b/i,
  "pmid:29124531": /\b(?:epitalon|epithalon|aedg)\b/i,
  "pmid:33237528": /\b(?:immun\w*|thymus|t[- ]cells?)\b/i,
  "pmid:35408963": /\b(?:immun\w*|inflamm\w*)\b/i,
  "pmid:32399807": /\b(?:genes?|stem cells?|ag(?:e)?ing|longevity)\b/i,
  "pmid:18306703": /\b(?:bones?|bone density)\b/i,
  "pmid:36611900": /\b(?:heart|cardio\w*|vascular|blood vessels?|circulation)\b/i,
  "pmid:30859383": /\b(?:eyes?|vision|retin\w*|visual)\b/i,
  "pmid:25408528": /\b(?:vascular|blood vessels?|circulation)\b/i,
  "pmid:27383168": /\b(?:circulation|blood vessels?|vascular|microcirculation)\b/i,
  "pmid:24958378": /\b(?:kidneys?|renal)\b/i,
  "pmid:16075681": /\b(?:thyroid|hypothyroid\w*)\b/i,
  "pmid:29624410": /\b(?:fatigue|tired\w*|energy)\b/i,
  "pmid:33742704": /\b(?:skin|skincare|hydrat\w*|elastic\w*|firm\w*|wrinkl\w*)\b/i,
  "pmid:28976144": /\b(?:immun\w*|spleen)\b/i,
  "pmid:22808515": /\b(?:pancrea\w*|bronch\w*|vascular)\b/i,
  "pmid:27909961": /\b(?:dna|genes?|gene expression)\b/i,
  "pmid:20210190": /\b(?:heart|cardiac|cardio\w*)\b/i,
  "pmid:15085253": /\b(?:chromatin|genes?|epigenetic\w*)\b/i,
  "pmid:39153379": /\b(?:ag(?:e)?ing|longevity|carnosine|antioxidant\w*)\b/i,
  "pmid:40527450": /\b(?:glycine|glutathione|collagen)\b/i,
  "pmid:39858482": /\b(?:skin|skincare|wrinkl\w*|fine lines|cosmetic)\b/i,
};

function scopeOf(card: PeppyProductSuggestion, claim: string): string {
  const name = card.product.name;
  const direct = new RegExp("\\b" + name + "\\b", "i").test(claim);
  return direct
    ? "Studied as the peptide itself, not as the finished supplement."
    : "Ingredient-level research, not evidence for this finished product.";
}

function mechanismFor(card: PeppyProductSuggestion, question: string, named: boolean, answer: string, cited: ReadonlySet<string>): PeppyProductSuggestion["mechanism"] {
  const claims = productClaims(card.product.id, documentedSequences(card.product))
    // Don't repeat a study the answer already cites.
    .filter(c => SUBJECTS[c.sourceId] && !cited.has(c.sourceId) && !answer.includes(c.claim))
    .map(c => ({ ...c, relevant: SUBJECTS[c.sourceId].test(question) }))
    .filter(c => c.relevant || named)
    .sort((x, y) => Number(y.relevant) - Number(x.relevant));
  for (const c of claims) {
    const [source] = pickSources([c.sourceId]);
    if (!source) continue;
    if (!normalizeCitationText(c.claim + " [1].", [source]).includes("[1]")) continue;
    return { claim: c.claim, source, scope: scopeOf(card, c.claim) };
  }
  return undefined;
}

/** Replaces each card's research list with at most one relevant, cited statement. */
export function withCardScience(response: PeppyResponse, a: Analysis): PeppyResponse {
  if (!response.products.length) return response;
  const prior = a.continuation ? [...a.history].reverse().find(h => h.role === "user")?.content ?? "" : "";
  const question = a.message + " " + prior;
  const answer = [response.summary, ...(response.learnMore ?? []).map(s => s.body)].join(" ");
  const cited = new Set(response.research.map(s => s.id));
  return {
    ...response,
    products: response.products.map(({ research: _research, ...card }) => {
      // Only a plain "what is this product" question gets research that the question doesn't name.
      const named = a.mentioned.some(p => p.id === card.product.id) && (a.intent === "info" || a.intent === "general") &&
        !isMedicalContext(a) && !Object.values(SUBJECTS).some(re => re.test(question));
      const mechanism = mechanismFor(card, question, named, answer, cited);
      return mechanism ? { ...card, mechanism } : card;
    }),
  };
}
