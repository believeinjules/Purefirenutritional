/**
 * Deterministic comparison composer for Compare with Pepita (Phase 2).
 *
 * Guarantees that every selected product in compareProductIds is retrieved and addressed,
 * distinguishes A / AC / AA peptide code families without equating them or asserting
 * unverified sequences, cites verified PubMed/DOI sources, and preserves live product cards.
 */
import {
  analyzeCompareOverlap,
  buildCompareCostSummary,
  buildCompareFollowUps,
  buildCompareRecord,
  buildPepitasTake,
  compareCardLine,
  compareCitationSources,
  compareResearchClaims,
  extractComparePriority,
  type CompareProductRecord,
} from "../compare.js";
import { productFamily, protocolLine, productResearch, productAlternatives } from "./engine.js";
import { RESEARCH_REGISTRY } from "./research-registry.js";
import { normalizeCitationText } from "./citations.js";
import type {
  AnswerSection,
  PeppyProduct,
  PeppyProductSuggestion,
  PeppyResponse,
  PeppySourceCard,
  ResearchSource,
} from "./types.js";

function toSourceCard(src: ResearchSource): PeppySourceCard {
  return {
    ...src,
    finding: src.finding || "Published review or study related to short peptide bioregulators.",
    limitation:
      src.limitation ||
      "Research on related peptides or preclinical models; finished oral product trials are limited.",
  };
}

function pickCompareSources(records: CompareProductRecord[]): PeppySourceCard[] {
  const byId = new Map(RESEARCH_REGISTRY.map(s => [s.id, s]));
  const seen = new Set<string>();
  const out: PeppySourceCard[] = [];
  for (const r of records) {
    for (const s of r.evidence.sources) {
      if (seen.has(s.id)) continue;
      const full = byId.get(s.id);
      if (!full) continue;
      seen.add(s.id);
      out.push(toSourceCard(full));
      if (out.length >= 5) return out;
    }
  }
  return out;
}

export function buildCompareSuggestions(
  products: PeppyProduct[],
  records: CompareProductRecord[]
): PeppyProductSuggestion[] {
  const recById = new Map(records.map(r => [r.id, r]));
  return products.map(product => {
    const rec = recById.get(product.id);
    const why = rec ? compareCardLine(rec) : product.summary;
    const evidenceNote =
      rec?.evidence.exactOralFormulation ||
      "Most available research examines the associated peptide rather than this exact oral formulation.";
    return {
      product,
      why,
      evidenceNote,
      tissue: rec?.biologicalAssociation,
      family: productFamily(product.id, product.category),
      protocol: protocolLine(product.id),
      research: productResearch(product.id),
      alternatives: productAlternatives(product.id),
    };
  });
}

export function composeCompareAnswer(
  message: string,
  compareProductIds: string[],
  catalog: Map<string, PeppyProduct>
): PeppyResponse | null {
  const products = compareProductIds
    .map(id => catalog.get(id))
    .filter((p): p is PeppyProduct => Boolean(p));
  if (products.length < 2) return null;

  const records = products.map(p =>
    buildCompareRecord({
      id: p.id,
      name: p.name,
      category: p.category,
      image: p.image,
      priceUSD: p.priceUSD,
      inStock: p.inStock,
      ingredients: p.ingredients,
      description: p.summary,
    })
  );
  const overlap = analyzeCompareOverlap(records);
  const research = pickCompareSources(records);
  const suggestions = buildCompareSuggestions(products, records);
  const q = message.toLowerCase();
  const namesList = records.map(r => r.name).join(", ");

  let summary = "";
  const sections: AnswerSection[] = [];

  if (/ingredient|compos|code|sequence/.test(q)) {
    summary =
      `Comparing ${namesList}: each uses a distinct documented composition. ` +
      records
        .map(r => {
          const top = r.ingredients.slice(0, 3).map(i => i.raw).join(", ") || "See product label";
          return `**${r.name}** (${r.family}): ${top}`;
        })
        .join("; ") +
      ". These formulations differ in composition, and direct comparative research is limited.";
  } else if (/formula|type|family|cytomax|cytogen/.test(q) || (/revilab/.test(q) && !/choose|pick|why|instead|prefer/.test(q))) {
    const kinds = records.map(r => `**${r.name}** is a ${r.family} (${r.formulaType.toLowerCase()})`).join("; ");
    const explained = /cytomax|cytogen/.test(q)
      ? "A Cytomax is a natural complex of peptides extracted from young animal tissue, while a Cytogen is a synthesized copy of one short peptide. "
      : "";
    summary = `${explained}${kinds}. These formulations differ in composition, and direct comparative research is limited.`;
  } else if (/research|evidence|study|studies|trial|clinical/.test(q)) {
    const claims: string[] = [];
    for (const r of records) {
      const claim = compareResearchClaims(r, research, { max: 3 }).find(
        c => !claims.some(prev => prev.match(/\[\d+\]/)?.[0] === c.match(/\[\d+\]/)?.[0])
      );
      if (claim && claims.length < 2) claims.push(claim);
    }
    summary =
      `The research behind ${namesList} comes mainly from laboratory studies and reviews of related short peptides. ` +
      (claims.length ? `${claims.join(" ")} ` : "") +
      `Most available research examines the associated peptide rather than these exact oral formulations.`;
  } else if (/overlap|same|duplicate|combin|stack/.test(q)) {
    if (overlap.confirmedSharedIngredients.length > 0) {
      const shared = overlap.confirmedSharedIngredients.map(s => s.ingredient).join(", ");
      summary = `Confirmed listed ingredient overlap across ${namesList}: ${shared}.`;
    } else if (overlap.potentialFocusOverlap.hasOverlap) {
      summary =
        `No identical peptide code is confirmed across ${namesList}. ` +
        `Potential formulation overlap: ${overlap.potentialFocusOverlap.note} ` +
        `Different code families (such as A, AC, and AA) are not confirmed to be equivalent.`;
    } else {
      summary = `No identical listed ingredients or shared tissue focus overlap are documented across ${namesList}.`;
    }
  } else if (/cost|price|budget|value|day|dose|pack/.test(q)) {
    summary =
      `Package pricing for ${namesList}: ` +
      products
        .map((p, idx) => {
          const cost = buildCompareCostSummary(records[idx], p.priceUSD, null);
          return `**${p.name}** starts at ${cost.packagePriceLabel}${cost.verifiedCourseEstimate ? ` (${cost.verifiedCourseEstimate})` : ""}`;
        })
        .join("; ") +
      ". Per-day cost is shown only where verified label directions and capsule count support a transparent calculation.";
  } else if (/unknown|gap|missing|unverified|caveat|limit/.test(q)) {
    summary =
      `No human trial has compared ${namesList} directly, and how much of each is absorbed when taken by mouth has not been established. Peptides from different code families (A, AC, AA) also can't be assumed to be the same.`;
  } else {
    const priority = extractComparePriority(message);
    const wantsResearch = research.length > 0 && /research|stud|evidence|human|clinical|mechanis/i.test(q);
    summary = buildPepitasTake(records, overlap, {
      lastQuestion: message,
      priority,
      includeInlineLinks: wantsResearch,
    });
    if (wantsResearch) {
      const takeSources = compareCitationSources(records);
      summary = normalizeCitationText(
        summary.replace(/\s?\[(\d+)\]/g, (_m, n: string) => {
          const at = research.findIndex(s => s.id === takeSources[Number(n) - 1]?.id);
          return at >= 0 ? ` [${at + 1}]` : "";
        }),
        research
      );
    }
  }

  sections.push({
    heading: "Side-by-side summary",
    body: records
      .map(r => {
        const codes = r.ingredients.map(i => i.code).filter(Boolean).join(", ");
        return `- **${r.name}** (${r.family}): ${r.formulaType}${codes ? ` — documented code(s): ${codes}` : ""}. Directions: ${r.labelDirections}`;
      })
      .join("\n"),
  });

  if (overlap.confirmedSharedIngredients.length > 0 || overlap.potentialFocusOverlap.hasOverlap) {
    const overlapLines: string[] = [];
    if (overlap.confirmedSharedIngredients.length > 0) {
      overlapLines.push(
        `- **Confirmed identical ingredients:** ${overlap.confirmedSharedIngredients.map(i => i.ingredient).join(", ")}`
      );
    }
    if (overlap.potentialFocusOverlap.hasOverlap) {
      overlapLines.push(
        `- **${overlap.potentialFocusOverlap.headline}:** ${overlap.potentialFocusOverlap.note}`
      );
      for (const pair of overlap.potentialFocusOverlap.pairs) {
        overlapLines.push(`- ${pair.reason}`);
      }
    }
    sections.push({
      heading: "Ingredient & focus overlap",
      body: overlapLines.join("\n"),
    });
  }

  return {
    mode: "fallback",
    level: "show",
    summary,
    sections,
    research,
    evidenceNote:
      "Related peptide research is largely preclinical and review-based; direct comparative human trials on finished oral formulations are limited.",
    followUps: buildCompareFollowUps(records, overlap),
    suggestions: [
      "Compare ingredients",
      "Explain formula types",
      "Compare available research",
      "Identify listed ingredient overlap",
    ],
    products: suggestions,
    showDisclaimer: true,
    topics: ["compare"],
  };
}

/** Verify an LLM comparison answer addresses every selected product by name. */
export function mentionsAllComparedProducts(
  response: PeppyResponse,
  compareProductIds: string[],
  catalog: Map<string, PeppyProduct>
): boolean {
  const haystack = [
    response.summary,
    ...response.sections.map(s => `${s.heading ?? ""} ${s.body}`),
    ...(response.learnMore ?? []).map(s => `${s.heading ?? ""} ${s.body}`),
  ]
    .join(" ")
    .toLowerCase();
  for (const id of compareProductIds) {
    const p = catalog.get(id);
    if (!p) continue;
    if (!haystack.includes(p.name.toLowerCase())) return false;
  }
  return true;
}
