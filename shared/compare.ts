/**
 * Verified product comparison & evidence projection layer (Phase 2).
 *
 * Built directly on top of shared/product-facts.json + shared/peppy/research-registry.ts
 * + shared/peppy/topics.ts. Never duplicates the product catalog, never equates A / AC / AA
 * codes, never invents dosages or cost-per-dose, and never exposes third-party store URLs.
 */
import { getProductFacts, type ProductFacts } from "./product-facts.js";
import { isHiddenProduct } from "./hidden-products.js";
import { RESEARCH_REGISTRY } from "./peppy/research-registry.js";
import type { ResearchSource } from "./peppy/types.js";

export type IngredientCodeFamily = "A" | "AC" | "AA" | "IPH" | "other";

export interface IngredientIdentity {
  raw: string;
  code: string | null;
  codeFamily: IngredientCodeFamily | null;
  /** Canonical key used ONLY for exact-identity matching (never equates A, AC, AA). */
  exactKey: string;
}

export interface CompareSourceLink {
  id: string;
  title: string;
  url: string;
  studyType: string;
  year?: string;
  journal?: string;
  finding?: string;
  limitation?: string;
}

export interface CompareEvidenceRecord {
  relatedResearchStatus: "Lab & review literature" | "Small human & preclinical" | "General nutrient research" | "Limited";
  directOralEvidenceStatus: "Limited — no finished-product RCTs" | "Small manufacturer studies only" | "Not disclosed";
  exactOralFormulation: string;
  relatedIngredient: string;
  preclinical: string | null;
  humanStudies: string | null;
  unestablished: string;
  sources: CompareSourceLink[];
}

export interface CompareProductInput {
  id: string;
  name: string;
  category?: string;
  image?: string;
  priceUSD?: number;
  inStock?: boolean;
  ingredients?: string[];
  description?: string;
  variants?: Array<{
    id: string;
    name: string;
    priceUSD: number;
    inStock?: boolean;
    image?: string;
  }>;
}

export interface CompareProductRecord {
  id: string;
  name: string;
  family: string;
  shortFamily: string;
  formulaType: string;
  shortFormulaType: string;
  verifiedPackageLabel: string;
  manufacturer: string;
  dosageForm: string;
  ingredients: IngredientIdentity[];
  biologicalAssociation: string;
  biologicalSystems: string[];
  labelDirections: string;
  labelDirectionsVerified: boolean;
  /** Verified exact capsules/day ONLY when label states an unambiguous single daily count. */
  verifiedDailyUnits: number | null;
  cautionsAndUnknowns: string[];
  evidence: CompareEvidenceRecord;
  batchPassportPath: string;
  authenticityPath: string;
}

export interface ConfirmedOverlapItem {
  ingredient: string;
  exactKey: string;
  productIds: string[];
}

export interface PotentialOverlapPair {
  productIdA: string;
  productIdB: string;
  sharedSystems: string[];
  codesA: string[];
  codesB: string[];
  reason: string;
}

export interface CompareOverlapAnalysis {
  kind: "confirmed-identical" | "potential-related-focus" | "distinct";
  confirmedSharedIngredients: ConfirmedOverlapItem[];
  potentialFocusOverlap: {
    hasOverlap: boolean;
    sharedSystems: string[];
    headline: string;
    note: string;
    pairs: PotentialOverlapPair[];
  };
}

export interface CompareCostSummary {
  packagePriceLabel: string;
  variantLabel: string | null;
  perDoseNote: string;
  /** Populated ONLY when verified label directions & capsule count support a transparent calculation. */
  verifiedCourseEstimate: string | null;
}

/** Authoritative scientific/regulatory domains allowed as customer-facing research links. */
const ALLOWED_SOURCE_HOSTS = new Set([
  "pubmed.ncbi.nlm.nih.gov",
  "pmc.ncbi.nlm.nih.gov",
  "doi.org",
  "www.doi.org",
  "ods.od.nih.gov",
  "www.fda.gov",
  "www.nccih.nih.gov",
  "www.ncbi.nlm.nih.gov",
  "clinicaltrials.gov",
]);

export function isAllowedResearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && ALLOWED_SOURCE_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/** Extract documented peptide code (A-5, AC-5, AA-5, IPH AGAP) without ever equating families. */
export function parseIngredientIdentity(raw: string): IngredientIdentity {
  const cleaned = raw.trim();
  const codeMatch = cleaned.match(/\b(AA-\d+|AC-\d+|A-\d+|IPH\s+[A-Z0-9]+)\b/i);
  if (codeMatch) {
    const code = codeMatch[1].toUpperCase().replace(/\s+/g, " ");
    let codeFamily: IngredientCodeFamily = "other";
    if (code.startsWith("AA-")) codeFamily = "AA";
    else if (code.startsWith("AC-")) codeFamily = "AC";
    else if (code.startsWith("A-")) codeFamily = "A";
    else if (code.startsWith("IPH ")) codeFamily = "IPH";
    return {
      raw: cleaned,
      code,
      codeFamily,
      exactKey: `code:${code}`,
    };
  }
  const norm = cleaned
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return {
    raw: cleaned,
    code: null,
    codeFamily: null,
    exactKey: `name:${norm}`,
  };
}

/** Detect Cyrillic text so raw Russian audit notes never leak into shopper-facing English UI. */
function hasCyrillic(s: string | null | undefined): boolean {
  return typeof s === "string" && /[\u0400-\u04FF]/.test(s);
}

/** Clean English biological-association normalization for records with raw Russian text. */
function normalizeBiologicalAssociation(id: string, facts: ProductFacts | null, ingredients: IngredientIdentity[]): {
  label: string;
  systems: string[];
} {
  const raw = facts?.biologicalTarget?.trim() ?? "";
  const joined = `${id} ${raw} ${ingredients.map(i => i.raw).join(" ")}`.toLowerCase();

  const systems: string[] = [];
  if (/brain|nervous|cortex|мозг|нервн|cerluten|pinealon|aa-5|ac-5|\ba-5\b/.test(joined)) {
    systems.push("Brain & nervous system");
  }
  if (/retina|eye|visual|зрен|сетчат|visoluten|aa-6|\ba-11\b/.test(joined)) {
    systems.push("Retina & visual system");
  }
  if (/vascular|vessel|blood vessel|сосуд|ventfort|vesugen|aa-7|\ba-3\b|\bac-2\b/.test(joined)) {
    systems.push("Vascular system");
  }
  if (/pineal|melatonin|эпифиз|endoluten|aa-1|\ba-8\b/.test(joined)) {
    systems.push("Pineal & neuroendocrine");
  }
  if (/thymus|immune|иммун|vladonix|crystagen|aa-2|\ba-6\b/.test(joined)) {
    systems.push("Immune system");
  }
  if (/cartilage|joint|сустав|хрящ|sigumir|cartalax|aa-9|\ba-4\b/.test(joined)) {
    systems.push("Joints & cartilage");
  }
  if (/heart|cardio|сердц|chelohart|\ba-14\b/.test(joined)) {
    systems.push("Cardiovascular");
  }
  if (/liver|печен|svetinorm|ovagen|aa-10|\ba-7\b/.test(joined)) {
    systems.push("Liver");
  }
  if (/thyroid|щитовид|thyreogen|\ba-2\b/.test(joined)) {
    systems.push("Thyroid");
  }
  if (/ovary|ovarian|яичник|zhenoluten|\ba-15\b/.test(joined)) {
    systems.push("Ovarian / reproductive");
  }
  if (/testes|testicular|семенник|testoluten|\ba-13\b/.test(joined)) {
    systems.push("Testicular / reproductive");
  }
  if (/kidney|почк|pielotax|\ba-9\b/.test(joined)) {
    systems.push("Kidneys");
  }
  if (/bladder|мочев|chitomur|\ba-12\b/.test(joined)) {
    systems.push("Bladder & urinary");
  }
  if (/lung|bronch|легк|бронх|chonluten|taxorest|bronchogen|\ba-19\b|\bac-7\b/.test(joined)) {
    systems.push("Respiratory");
  }
  if (/stomach|gastric|желуд|stamakort|\ba-10\b/.test(joined)) {
    systems.push("Digestive / gastric");
  }
  if (/pancreas|поджелуд|suprefort|\ba-1\b/.test(joined)) {
    systems.push("Pancreas");
  }
  if (/muscle|мышц|gotratix|\ba-18\b/.test(joined)) {
    systems.push("Musculoskeletal");
  }
  if (/bone marrow|hematopo|костн|bonomarlot|\ba-20\b/.test(joined)) {
    systems.push("Bone marrow & blood formation");
  }
  if (/adrenal|надпочеч|glandokort|\ba-17\b/.test(joined)) {
    systems.push("Adrenal");
  }
  if (/prostate|предстат|libidon|\ba-16\b/.test(joined)) {
    systems.push("Prostate");
  }

  if (raw && !hasCyrillic(raw)) {
    const clean = raw.charAt(0).toUpperCase() + raw.slice(1);
    return {
      label: clean,
      systems: systems.length ? systems : [clean],
    };
  }
  if (systems.length) {
    return { label: systems.join(" · "), systems };
  }
  return { label: "Not disclosed by manufacturer", systems: [] };
}

function classifyFamilyAndType(
  id: string,
  name: string,
  ingredients: IngredientIdentity[],
  category?: string
): { family: string; shortFamily: string; formulaType: string; shortFormulaType: string; verifiedPackageLabel: string; dosageForm: string; manufacturer: string } {
  const lowerId = id.toLowerCase();
  const lowerName = name.toLowerCase();
  const hasA = ingredients.some(i => i.codeFamily === "A");
  const hasAC = ingredients.some(i => i.codeFamily === "AC");
  const hasAA = ingredients.some(i => i.codeFamily === "AA");
  const hasIPH = ingredients.some(i => i.codeFamily === "IPH");

  if (lowerId.startsWith("revilab-ml")) {
    return {
      family: "Revilab ML",
      shortFamily: "Revilab ML",
      formulaType: "Multi-component synthetic peptide + nutrient capsule",
      shortFormulaType: "Multi-peptide + nutrients",
      verifiedPackageLabel: "30 Capsules",
      dosageForm: "Capsules (30 count)",
      manufacturer: "Peptides (St. Petersburg Institute of Bioregulation and Gerontology)",
    };
  }
  if (lowerId.startsWith("revilab-sl")) {
    return {
      family: "Revilab SL",
      shortFamily: "Revilab SL",
      formulaType: "Multi-component sublingual synthetic peptide drops",
      shortFormulaType: "Sublingual peptide drops",
      verifiedPackageLabel: "10 ml Drops",
      dosageForm: "Sublingual liquid drops",
      manufacturer: "Peptides (St. Petersburg Institute of Bioregulation and Gerontology)",
    };
  }
  if (lowerId.startsWith("prime-peptide") || hasIPH) {
    return {
      family: "Prime Peptide",
      shortFamily: "Prime Peptide",
      formulaType: "IPH peptide complex + supportive nutrients",
      shortFormulaType: "IPH peptide + nutrients",
      verifiedPackageLabel: "Standard package",
      dosageForm: "Capsules",
      manufacturer: "Prime Peptide / Ideal Pharma Peptide",
    };
  }
  if (hasAC || ["pinealon", "vesugen", "cartalax", "chonluten", "crystagen", "ovagen", "bronchogen", "honluten"].includes(lowerId)) {
    return {
      family: "Khavinson Cytogen",
      shortFamily: "Cytogen",
      formulaType: "Single-tissue synthesized short peptide complex",
      shortFormulaType: "Synthetic short peptide",
      verifiedPackageLabel: "20 or 60 Capsules",
      dosageForm: "Capsules (20 or 60 count)",
      manufacturer: "Peptides (St. Petersburg Institute of Bioregulation and Gerontology)",
    };
  }
  if (hasA || lowerName.includes("lingual")) {
    const isLingual = lowerName.includes("lingual") || lowerId.includes("lingual");
    return {
      family: isLingual ? "Khavinson Cytomax Lingual" : "Khavinson Cytomax",
      shortFamily: isLingual ? "Cytomax Lingual" : "Cytomax",
      formulaType: "Single-tissue natural animal-derived peptide extract",
      shortFormulaType: "Natural tissue extract",
      verifiedPackageLabel: isLingual ? "10 ml Drops" : "20 or 60 Capsules",
      dosageForm: isLingual ? "Sublingual drops" : "Capsules (20 or 60 count)",
      manufacturer: "Peptides (St. Petersburg Institute of Bioregulation and Gerontology)",
    };
  }
  if (hasAA || lowerId.startsWith("mesotel")) {
    return {
      family: lowerId.startsWith("mesotel") ? "Mesotel" : "Revilab / Multi-component",
      shortFamily: lowerId.startsWith("mesotel") ? "Mesotel" : "Multi-component",
      formulaType: "Multi-ingredient peptide & nutrient formula",
      shortFormulaType: "Peptide + nutrient liquid",
      verifiedPackageLabel: "Standard package",
      dosageForm: lowerId.startsWith("mesotel") ? "Liquid" : "Capsules",
      manufacturer: "Peptides",
    };
  }
  return {
    family: category || "Dietary supplement",
    shortFamily: "Supplement",
    formulaType: "Nutritional formulation",
    shortFormulaType: "Nutritional formula",
    verifiedPackageLabel: "Standard package",
    dosageForm: "See product label",
    manufacturer: "See product label",
  };
}

/** Curated PubMed/authority source IDs mapped conservatively by product or system. */
const PRODUCT_SOURCE_IDS: Record<string, string[]> = {
  cerluten: ["pmid:34834147", "pmid:39518916", "pmid:24738258"],
  pinealon: ["pmid:39518916", "pmid:33396470", "pmid:21978084"],
  "revilab-ml-03": ["pmid:34834147", "pmid:39518916", "pmid:24738258"],
  "revilab-ml-01": ["pmid:34834147", "pmid:19830585"],
  endoluten: ["pmid:14523363", "pmid:34834147"],
  vladonix: ["pmid:14523363", "pmid:34834147"],
  vesugen: ["pmid:34834147", "pmid:19830585"],
  ventfort: ["pmid:34834147", "pmid:19830585"],
  sigumir: ["pmid:34834147"],
  cartalax: ["pmid:34834147"],
  visoluten: ["pmid:34834147"],
};

function resolveResearchSources(productId: string, systems: string[]): CompareSourceLink[] {
  const byId = new Map<string, ResearchSource>(RESEARCH_REGISTRY.map(s => [s.id, s]));
  let ids = PRODUCT_SOURCE_IDS[productId] ?? [];
  if (ids.length === 0) {
    if (systems.includes("Brain & nervous system")) {
      ids = ["pmid:39518916", "pmid:34834147"];
    } else {
      ids = ["pmid:34834147"];
    }
  }
  const out: CompareSourceLink[] = [];
  for (const sid of ids) {
    const src = byId.get(sid);
    if (!src || !isAllowedResearchUrl(src.url)) continue;
    out.push({
      id: src.id,
      title: src.title,
      url: src.url,
      studyType: src.studyType,
      year: src.year,
      journal: src.journal,
      finding: src.finding,
      limitation: src.limitation,
    });
  }
  return out;
}

function buildEvidenceRecord(
  id: string,
  facts: ProductFacts | null,
  systems: string[]
): CompareEvidenceRecord {
  const sources = resolveResearchSources(id, systems);
  const isBrain = systems.includes("Brain & nervous system");

  if (id === "cerluten") {
    return {
      relatedResearchStatus: "Lab & review literature",
      directOralEvidenceStatus: "Limited — no finished-product RCTs",
      exactOralFormulation:
        "No independent published randomized human clinical trials evaluate Cerluten as a finished oral supplement. Most available research examines the associated peptide rather than this exact oral formulation.",
      relatedIngredient:
        "Organ-specific brain peptide extracts (Cytomax A-5) are discussed primarily in preclinical models and reviews from the originating St. Petersburg research group.",
      preclinical: "Cell and animal studies explore tissue-specific peptide signaling in nervous-system models.",
      humanStudies: "No independent finished-product oral clinical trials published.",
      unestablished:
        "Oral bioavailability, optimal human dosing, and clinical equivalence to synthetic AC-5 or AA-5 complexes remain unestablished.",
      sources,
    };
  }

  if (id === "pinealon") {
    return {
      relatedResearchStatus: "Lab & review literature",
      directOralEvidenceStatus: "Limited — no finished-product RCTs",
      exactOralFormulation:
        "No published randomized human trials evaluate Pinealon as a finished oral product. Most available research examines the associated peptide rather than this exact oral formulation.",
      relatedIngredient:
        "Synthesized brain peptide complex AC-5 (arginine, glutamic acid, aspartic acid). Preclinical literature discusses the EDR tripeptide (Glu-Asp-Arg) in cell and animal neuroprotection models; the product label does not print a peptide sequence.",
      preclinical: "Cell and animal work investigates oxidative stress and neuroprotective pathways.",
      humanStudies: "Limited small observational/comparative Russian reports; no independent finished-product oral RCTs.",
      unestablished:
        "Direct oral efficacy in humans and equivalence to natural A-5 extracts or Revilab AA-5 complexes remain unestablished.",
      sources,
    };
  }

  if (id === "revilab-ml-03") {
    return {
      relatedResearchStatus: "Lab & review literature",
      directOralEvidenceStatus: "Limited — no finished-product RCTs",
      exactOralFormulation:
        "No published human clinical trials evaluate the finished Revilab ML 03 multi-ingredient capsule. Most available research examines the associated peptide rather than this exact oral formulation.",
      relatedIngredient:
        "Combines synthetic peptide complexes (AA-5, AA-6, AA-7) with better-studied nutritional ingredients (astaxanthin, lutein/zeaxanthin, choline bitartrate, omega-3s, vitamins B1/B2/B6).",
      preclinical: "Short-peptide research is primarily preclinical/in-vitro; carotenoids and B vitamins have broader general nutrition literature.",
      humanStudies: "No published human clinical trials on the combined Revilab ML 03 formula.",
      unestablished:
        "Whether combining AA-5/AA-6/AA-7 with nutrients produces additive effects, or how AA-5 compares to A-5 or AC-5, has not been established in direct comparative trials.",
      sources,
    };
  }

  return {
    relatedResearchStatus: isBrain ? "Lab & review literature" : "Limited",
    directOralEvidenceStatus: "Limited — no finished-product RCTs",
    exactOralFormulation:
      facts?.limitations ||
      "Direct published human clinical evidence on this finished oral formulation is limited. Most available research examines the associated peptide rather than this exact oral formulation.",
    relatedIngredient:
      facts?.evidence ||
      "Related peptide bioregulator research consists primarily of preclinical studies and reviews from the originating research group.",
    preclinical: "Preclinical and mechanistic literature exists for related short-peptide classes.",
    humanStudies: "Independent finished-product oral human trials are limited or unavailable.",
    unestablished:
      "Oral bioavailability, comparative efficacy against other peptide families, and long-term human clinical outcomes remain unestablished.",
    sources,
  };
}

/**
 * Parse an unambiguous single daily capsule count ONLY from verified label directions.
 * Returns null for ranges ("1–2 capsules 1–2 times a day") or unverified directions.
 */
function parseVerifiedExactDailyUnits(directionsText: string | null, verified: boolean): number | null {
  if (!verified || !directionsText) return null;
  if (/\b1\s*[–-]\s*2\b/.test(directionsText)) return null;
  const onceMatch = directionsText.match(/\b(\d+)\s+capsule(?:s)?\s+(?:once\s+a\s+day|daily|per\s+day)\b/i);
  if (onceMatch) {
    const n = Number(onceMatch[1]);
    return Number.isFinite(n) && n > 0 && n <= 6 ? n : null;
  }
  const timesMatch = directionsText.match(/\b(\d+)\s+capsule(?:s)?\s+(\d+)\s+times?\s+(?:a\s+day|daily)\b/i);
  if (timesMatch) {
    const per = Number(timesMatch[1]);
    const times = Number(timesMatch[2]);
    const total = per * times;
    return Number.isFinite(total) && total > 0 && total <= 12 ? total : null;
  }
  return null;
}

export function buildCompareRecord(product: CompareProductInput): CompareProductRecord {
  const facts = getProductFacts(product.id) ?? null;
  const rawIngredients =
    (facts?.composition && facts.composition.length > 0 ? facts.composition : product.ingredients) ?? [];
  const ingredients = rawIngredients.map(parseIngredientIdentity);
  const { family, shortFamily, formulaType, shortFormulaType, verifiedPackageLabel, dosageForm, manufacturer } = classifyFamilyAndType(
    product.id,
    product.name,
    ingredients,
    product.category
  );
  const bio = normalizeBiologicalAssociation(product.id, facts, ingredients);

  const dirStatus = facts?.manufacturerDirections?.status;
  const verifiedDir =
    dirStatus === "verified" && facts?.manufacturerDirections?.text
      ? facts.manufacturerDirections.text
      : null;
  const labelDirectionsVerified = Boolean(verifiedDir);
  const labelDirections = verifiedDir ?? "See product label for directions.";
  const verifiedDailyUnits = parseVerifiedExactDailyUnits(verifiedDir, labelDirectionsVerified);

  const cautions: string[] = [];
  if (facts?.contraindications && !hasCyrillic(facts.contraindications)) {
    cautions.push(facts.contraindications);
  } else if (facts?.contraindications && hasCyrillic(facts.contraindications)) {
    cautions.push(
      "Manufacturer notes possible sensitivity to capsule gelatin or lactose; consult a physician during pregnancy or breastfeeding."
    );
  } else {
    cautions.push("See product label for full warnings, excipients, and allergen information.");
  }
  if (!labelDirectionsVerified) {
    cautions.push("Label schedule varies by packaging edition; follow the insert on your bottle.");
  }
  if (ingredients.some(i => i.codeFamily === "A")) {
    cautions.push("Animal-derived peptide extract (not vegetarian/vegan).");
  }
  cautions.push("Like other dietary supplements, it is not subject to FDA premarket approval for effectiveness.");

  return {
    id: product.id,
    name: product.name,
    family,
    shortFamily,
    formulaType,
    shortFormulaType,
    verifiedPackageLabel,
    manufacturer,
    dosageForm,
    ingredients,
    biologicalAssociation: bio.label,
    biologicalSystems: bio.systems,
    labelDirections,
    labelDirectionsVerified,
    verifiedDailyUnits,
    cautionsAndUnknowns: cautions,
    evidence: buildEvidenceRecord(product.id, facts, bio.systems),
    batchPassportPath: "/batch-passport",
    authenticityPath: "/about/authorized-retailer",
  };
}

/**
 * Deterministic overlap analyzer across 2–3 compared products.
 * - Confirmed overlap: ONLY identical canonical ingredient keys (e.g. exact same AA-5 or Choline).
 * - Potential formulation overlap: shared biological system across DIFFERENT peptide codes
 *   (e.g. A-5 vs AC-5 vs AA-5) — explicitly NEVER equated as identical ingredients.
 */
export function analyzeCompareOverlap(records: CompareProductRecord[]): CompareOverlapAnalysis {
  const byIngredient = new Map<string, { label: string; productIds: Set<string> }>();
  for (const r of records) {
    for (const ing of r.ingredients) {
      const entry = byIngredient.get(ing.exactKey) ?? {
        label: ing.code ? `${ing.code} (${ing.raw})` : ing.raw,
        productIds: new Set<string>(),
      };
      entry.productIds.add(r.id);
      byIngredient.set(ing.exactKey, entry);
    }
  }

  const confirmedSharedIngredients: ConfirmedOverlapItem[] = [];
  for (const [exactKey, entry] of Array.from(byIngredient.entries())) {
    if (entry.productIds.size >= 2) {
      confirmedSharedIngredients.push({
        ingredient: entry.label,
        exactKey,
        productIds: Array.from(entry.productIds),
      });
    }
  }

  const pairs: PotentialOverlapPair[] = [];
  const sharedSystemSet = new Set<string>();
  for (let i = 0; i < records.length; i++) {
    for (let j = i + 1; j < records.length; j++) {
      const a = records[i];
      const b = records[j];
      const shared = a.biologicalSystems.filter(s => b.biologicalSystems.includes(s));
      if (shared.length === 0) continue;
      const codesA = a.ingredients.map(x => x.code).filter((c): c is string => Boolean(c));
      const codesB = b.ingredients.map(x => x.code).filter((c): c is string => Boolean(c));
      const identicalCode = codesA.some(c => codesB.includes(c));
      if (!identicalCode) {
        shared.forEach(s => sharedSystemSet.add(s));
        pairs.push({
          productIdA: a.id,
          productIdB: b.id,
          sharedSystems: shared,
          codesA,
          codesB,
          reason:
            codesA.length && codesB.length
              ? `${a.name} (${codesA.join(", ")}) and ${b.name} (${codesB.join(", ")}) share ${shared.join(" / ").toLowerCase()} focus, but use different documented peptide code families.`
              : `${a.name} and ${b.name} share ${shared.join(" / ").toLowerCase()} focus without confirmed ingredient equivalence.`,
        });
      }
    }
  }

  const hasPotential = pairs.length > 0;
  const kind: CompareOverlapAnalysis["kind"] =
    confirmedSharedIngredients.length > 0
      ? "confirmed-identical"
      : hasPotential
      ? "potential-related-focus"
      : "distinct";

  return {
    kind,
    confirmedSharedIngredients,
    potentialFocusOverlap: {
      hasOverlap: hasPotential,
      sharedSystems: Array.from(sharedSystemSet),
      headline: "Potential formulation overlap",
      note: "Shared biological focus, but not confirmed ingredient equivalence.",
      pairs,
    },
  };
}

/** Parse numeric capsule/unit count from a variant name or dosageForm string. */
export function parsePackageUnitCount(variantLabel?: string | null, dosageForm?: string): number | null {
  const source = variantLabel || dosageForm || "";
  const m = source.match(/\b(\d{2,3})\s*(?:caps?|capsules?|count)\b/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Transparent package cost calculation.
 * Never invents cost-per-dose when label directions or capsule counts are unverified or variable.
 */
export function buildCompareCostSummary(
  record: CompareProductRecord,
  priceUSD: number | undefined,
  variantLabel?: string | null
): CompareCostSummary {
  const priceStr = typeof priceUSD === "number" && Number.isFinite(priceUSD) ? `$${priceUSD}` : "See product page";
  const label = variantLabel ?? null;
  const packagePriceLabel = label ? `${priceStr} (${label})` : priceStr;

  const units = parsePackageUnitCount(label, record.dosageForm);
  if (
    typeof priceUSD === "number" &&
    Number.isFinite(priceUSD) &&
    units &&
    record.labelDirectionsVerified &&
    record.verifiedDailyUnits
  ) {
    const days = Math.round(units / record.verifiedDailyUnits);
    const perDay = (priceUSD / days).toFixed(2);
    return {
      packagePriceLabel,
      variantLabel: label,
      perDoseNote: `~$${perDay}/day over ${days} days (based on verified label: ${record.verifiedDailyUnits} capsule/day).`,
      verifiedCourseEstimate: `~$${perDay}/day (${days}-day package at label rate)`,
    };
  }

  return {
    packagePriceLabel,
    variantLabel: label,
    perDoseNote: "Package price shown; per-day cost depends on the schedule on your bottle label.",
    verifiedCourseEstimate: null,
  };
}

/** Filter and deduplicate canonical compare product IDs (max 3, no hidden products). */
export function sanitizeCompareIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    if (typeof raw !== "string") continue;
    const id = raw.trim().toLowerCase();
    if (!/^[a-z0-9-]{1,80}$/.test(id)) continue;
    if (isHiddenProduct({ id }) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= 3) break;
  }
  return out;
}

export const BRAIN_PILOT_COMPARE_IDS = ["cerluten", "pinealon", "revilab-ml-03"] as const;

export type ComparePriority =
  | "simplicity"
  | "natural"
  | "synthetic"
  | "research"
  | "budget"
  | "multi-component";

/**
 * Privacy-safe, in-memory conversation context passed from Pepita chat into Compare with Pepita.
 * Never persisted to localStorage or transmitted to analytics.
 */
export interface CompareConversationContext {
  lastQuestion?: string;
  priority?: ComparePriority | null;
  wellnessInterest?: string;
  discussedProductIds?: string[];
}

/**
 * Extract non-medical formulation preference signals from a customer's message.
 * Never infers preferences that weren't expressed and never stores medical history.
 */
export function extractComparePriority(text: string): ComparePriority | null {
  const s = text.trim().toLowerCase();
  if (!s) return null;
  if (/\b(fewer ingredients|simple|simpler|single[- ]ingredient|minimal|less complex|focused formula)\b/.test(s)) {
    return "simplicity";
  }
  if (/\b(natural|naturally derived|animal[- ]derived|tissue extract|cytomax)\b/.test(s)) {
    return "natural";
  }
  if (/\b(synthetic|defined peptide|tripeptide|sequence|cytogen)\b/.test(s)) {
    return "synthetic";
  }
  if (/\b(human research|clinical trial|studies|study|evidence|peer[- ]reviewed|pubmed|most research)\b/.test(s)) {
    return "research";
  }
  if (/\b(budget|cheaper|less expensive|affordable|cost per serving|price|more expensive)\b/.test(s)) {
    return "budget";
  }
  if (/\b(combination|multi[- ]component|broader|all[- ]in[- ]one|with vitamins|with nutrients|added nutrients)\b/.test(s)) {
    return "multi-component";
  }
  return null;
}

function describeFormulationClearly(r: CompareProductRecord): string {
  if (r.id === "cerluten") return "a naturally derived brain peptide complex";
  if (r.id === "pinealon") return "a defined synthetic tripeptide formulation";
  if (r.id === "revilab-ml-03") return "a multi-peptide combination with added carotenoids, choline, omega-3s, and B vitamins";
  const s = r.shortFormulaType.toLowerCase();
  if (s.includes("natural")) return "a naturally derived tissue peptide complex";
  if (s.includes("synthetic short")) return "a defined synthetic short-peptide formulation";
  if (s.includes("multi-peptide")) return "a multi-peptide formula with additional nutrients";
  if (s.includes("sublingual")) return "a sublingual multi-peptide drop";
  if (s.includes("iph")) return "an IPH peptide and nutrient blend";
  return r.formulaType.toLowerCase();
}

/**
 * Context-aware ~45–90 word interpretive reasoning ("Pepita's Take") built from
 * the currently visible comparison records and optional live conversation context.
 * Answers: "What does this difference actually mean when I'm deciding between these products?"
 */
export function buildPepitasTake(
  records: CompareProductRecord[],
  overlap: CompareOverlapAnalysis,
  context?: CompareConversationContext
): string {
  if (records.length < 2) return "";

  const priority = context?.priority ?? (context?.lastQuestion ? extractComparePriority(context.lastQuestion) : null);
  const naturalRec = records.find(r => r.shortFormulaType.toLowerCase().includes("natural"));
  const syntheticRec = records.find(r => r.shortFormulaType.toLowerCase().includes("synthetic short"));
  const multiRec = records.find(r => r.shortFormulaType.toLowerCase().includes("multi"));
  const focusedRecs = records.filter(r => !r.shortFormulaType.toLowerCase().includes("multi"));

  // Priority-adapted interpretive guidance (when customer expressed a clear preference)
  if (priority === "simplicity") {
    if (multiRec && focusedRecs.length > 0) {
      const focusedNames = focusedRecs.map(r => r.name).join(" and ");
      const distinction =
        syntheticRec && naturalRec
          ? `Between them, ${syntheticRec.name} uses a defined synthetic tripeptide while ${naturalRec.name} uses a naturally derived peptide complex.`
          : `Review their full ingredient lists below to compare exact excipients.`;
      return `If you prefer fewer added ingredients, ${focusedNames} avoid the extra vitamins and nutrients included in ${multiRec.name}. ${distinction} Check the complete ingredient lists below if total ingredient count is your deciding factor.`;
    }
    const [a, b] = records;
    const definedPick = syntheticRec ? syntheticRec.name : b.name;
    return `Their most meaningful difference is peptide composition rather than ingredient count. ${a.name} contains ${describeFormulationClearly(a)}, while ${b.name} contains ${describeFormulationClearly(b)}. If you prefer a more compositionally specific peptide, I'd lean toward ${definedPick}. If you're concerned about total ingredients, compare their complete ingredient lists below.`;
  }

  if (priority === "natural" && naturalRec) {
    const otherNames = records.filter(r => r.id !== naturalRec.id).map(r => r.name).join(" and ");
    return `Given your preference for natural formulations, ${naturalRec.name} is the main option to explore here. It contains ${describeFormulationClearly(naturalRec)}, whereas ${otherNames} rely on synthesized peptide complexes. Neither approach has been shown clinically superior to the other, so choosing based on natural versus synthetic origin is a practical distinction.`;
  }

  if (priority === "synthetic" && syntheticRec) {
    const otherNames = records.filter(r => r.id !== syntheticRec.id).map(r => r.name).join(" and ");
    return `If you prefer a defined synthetic formulation, I'd lean toward ${syntheticRec.name}. It provides ${describeFormulationClearly(syntheticRec)}, giving you a more compositionally specific profile than ${otherNames}. Direct comparative clinical studies haven't established one formulation type as more effective, so compositional specificity is the clearest reason to favor it.`;
  }

  if (priority === "research") {
    const names = records.map(r => r.name).join(", ");
    return `If research is your deciding factor across ${names}, look beyond paper counts to what was actually studied. Most published work examines individual peptides in laboratory or small observational models rather than finished oral supplements. None of these products has independent finished-product randomized human trials, so compare them by formulation type and ingredient transparency.`;
  }

  if (priority === "budget") {
    const simpler = focusedRecs.length > 0 ? focusedRecs.map(r => r.name).join(" and ") : records[0].name;
    const multiPart = multiRec
      ? `${multiRec.name} includes additional peptides and nutrients, which raises package complexity, but more ingredients doesn't automatically make it a better fit.`
      : `Higher price or a larger ingredient list doesn't automatically mean stronger results.`;
    return `Given a focus on budget, I'd compare the simpler formulations first (${simpler}). ${multiPart} Check the verified package sizes and bottle label schedules side by side before deciding whether extra components matter to you.`;
  }

  if (priority === "multi-component" && multiRec) {
    const others = focusedRecs.map(r => r.name).join(" or ");
    return `If you're looking for a broader multi-component formula, ${multiRec.name} is the most relevant option here. It pairs multiple synthetic peptide complexes with added nutritional ingredients, whereas ${others || "the simpler formulas"} stay focused on a single peptide complex. Direct studies haven't shown that combining components delivers greater benefits, so choose it for convenience and scope.`;
  }

  // General catalog comparison (no prior customer preference)
  if (records.length === 2) {
    const [a, b] = records;
    const isOneCombo =
      a.shortFormulaType.toLowerCase().includes("multi") !==
      b.shortFormulaType.toLowerCase().includes("multi");

    if (isOneCombo) {
      const single = a.shortFormulaType.toLowerCase().includes("multi") ? b : a;
      const combo = a.shortFormulaType.toLowerCase().includes("multi") ? a : b;
      return `What sets ${a.name} and ${b.name} apart is formulation scope. ${single.name} provides ${describeFormulationClearly(single)}, while ${combo.name} offers ${describeFormulationClearly(combo)}. If you want a focused formulation without added vitamins and nutrients, start with ${single.name}; if you prefer a broader combination in one capsule, explore ${combo.name}. Comparative clinical superiority has not been established.`;
    }

    return `The most meaningful difference between ${a.name} and ${b.name} is peptide composition. ${a.name} contains ${describeFormulationClearly(a)}, while ${b.name} contains ${describeFormulationClearly(b)}. If you prefer a defined synthetic formulation, lean toward ${syntheticRec ? syntheticRec.name : b.name}; if you prefer a natural peptide complex, ${naturalRec ? naturalRec.name : a.name} is worth exploring. Direct comparative human research remains limited.`;
  }

  // 3 products (desktop)
  const [r1, r2, r3] = records;
  const focusedPart =
    focusedRecs.length === 2
      ? `If you prefer a simpler formulation without added vitamins and nutrients, focus on ${focusedRecs[0].name} or ${focusedRecs[1].name}; if you want a multi-component formula, ${multiRec ? multiRec.name : r3.name} is worth exploring.`
      : `Decide first whether you prefer a natural tissue complex, a defined synthetic peptide, or a broader combination formula.`;

  return `What sets these three apart is their formulation approach. ${r1.name} offers ${describeFormulationClearly(r1)}, ${r2.name} provides ${describeFormulationClearly(r2)}, and ${r3.name} delivers ${describeFormulationClearly(r3)}. ${focusedPart} Direct comparative clinical research has not established one as superior.`;
}

/**
 * Generate 2–3 context-aware follow-up questions tailored to the currently compared products.
 */
export function buildCompareFollowUps(
  records: CompareProductRecord[],
  overlap: CompareOverlapAnalysis
): string[] {
  if (records.length < 2) return [];
  const out: string[] = [];
  const hasCytomax = records.some(r => r.shortFamily.toLowerCase().includes("cytomax"));
  const hasCytogen = records.some(r => r.shortFamily.toLowerCase().includes("cytogen"));
  const revilab = records.find(r => r.id === "revilab-ml-03" || r.shortFamily.toLowerCase().includes("revilab"));

  if (hasCytomax && hasCytogen) {
    out.push("What is the difference between a Cytomax and a Cytogen?");
  } else if (overlap.potentialFocusOverlap.hasOverlap) {
    out.push("How do their peptide compositions differ?");
  }

  if (revilab) {
    out.push(`What additional ingredients are in ${revilab.name}?`);
  } else {
    out.push("Which has a more compositionally specific formulation?");
  }

  out.push("Which has more direct human research?");

  return out.slice(0, 3);
}
