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
import type { PeppySourceCard, ResearchSource } from "./peppy/types.js";
import { isVerifiedCitationSource } from "./peppy/citations.js";

export type IngredientCodeFamily = "A" | "AC" | "AA" | "IPH" | "other";

export interface IngredientIdentity {
  raw: string;
  code: string | null;
  codeFamily: IngredientCodeFamily | null;
  /** Canonical key used ONLY for exact-identity matching (never equates A, AC, AA). */
  sequence?: string;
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

/**
 * Verified amino-acid sequence shorthand mapped strictly from authoritative repo documentation
 * (shared/peppy/topics.ts & revilab.test.ts). Unverified codes (e.g. AA-5, AA-6) are intentionally omitted.
 */
export const VERIFIED_CODE_SEQUENCES: Readonly<Record<string, string>> = {
  "AC-2": "KED",
  "AC-3": "EDL",
  "AC-4": "AED",
  "AC-5": "EDR",
  "AC-6": "EDP",
  "AC-7": "EDG",
  "AA-1": "AEDG",
  "AA-2": "EDP",
  "AA-3": "KE",
  "AA-7": "KED",
  "AA-10": "EDL",
  "AA-14": "AEDL",
  "AA-15": "EDG",
};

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
      sequence: VERIFIED_CODE_SEQUENCES[code],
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
  if (lowerId === "retisil" || lowerId === "digemax") {
    return {
      family: category || "Dietary supplement",
      shortFamily: "Supplement",
      formulaType: "Nutritional formulation",
      shortFormulaType: "Nutritional formula",
      verifiedPackageLabel: "120 mL bottle",
      dosageForm: "Liquid",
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
  retisil: ["pmid:32106548", "pmid:40976557"],
  digemax: ["pmid:34386514"],
  chitomur: ["pmid:24640697", "pmid:28976156"],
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

  if (id === "retisil" || id === "digemax") {
    return {
      relatedResearchStatus: "General nutrient research",
      directOralEvidenceStatus: "Limited — no finished-product RCTs",
      exactOralFormulation: "No published human clinical trials evaluate this finished formula.",
      relatedIngredient: facts?.evidence ?? "",
      preclinical: "Related research concerns individual ingredients rather than this combination.",
      humanStudies: "No published human trials of the finished formula.",
      unestablished: "The effects and long-term safety of this combination in people remain unestablished.",
      sources,
    };
  }
  if (id === "chitomur") {
    return {
      relatedResearchStatus: "Small human & preclinical",
      directOralEvidenceStatus: "Small manufacturer studies only",
      exactOralFormulation: "Two Russian studies from the developers' institute examined Chitomur in older adults; they have not been independently replicated.",
      relatedIngredient: "A related injectable bladder polypeptide drug, Vesusten, has been reviewed separately.",
      preclinical: "Bladder peptide research also includes laboratory work from the originating research group.",
      humanStudies: "Two randomized Russian studies in older adults; sample sizes are not given in the abstracts.",
      unestablished: "Independent confirmation and long-term safety remain unestablished.",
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
  if (facts?.ingredientCautions?.length) cautions.push(...facts.ingredientCautions);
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
  | "ingredients"
  | "targeted"
  | "research"
  | "value"
  | "stacking"
  | "recommendation"
  | "simplicity"
  | "natural"
  | "synthetic"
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
  /** When true (e.g. inside CompareWithPepita UI), adds a cited research statement whose [n] indexes compareCitationSources(records). */
  includeInlineLinks?: boolean;
}

/**
 * Extract non-medical formulation preference signals from a customer's message.
 * Supports all 6 core contextual priorities plus origin/format preferences.
 */
export function extractComparePriority(text: string): ComparePriority | null {
  const s = text.trim().toLowerCase();
  if (!s) return null;
  if (/\b(take them together|take both|together|combine|combining|stack|stacking|overlap|both)\b/.test(s)) {
    return "stacking";
  }
  if (/\b(fewer ingredients|total ingredients|ingredient count|simple|simpler|single[- ]ingredient|minimal|less complex|focused formula)\b/.test(s)) {
    return "ingredients";
  }
  if (/\b(more targeted|targeted|more specific|specificity|sequence|defined peptide|tripeptide|exact peptide)\b/.test(s)) {
    return "targeted";
  }
  if (/\b(better value|value|budget|cheaper|less expensive|affordable|cost per serving|cost per capsule|price|more expensive)\b/.test(s)) {
    return "value";
  }
  if (/\b(more research|human research|clinical trial|studies|study|evidence|peer[- ]reviewed|pubmed|epigenetic|gene expression|mechanis)\b/.test(s)) {
    return "research";
  }
  if (/\b(recommend for me|would you recommend|best for me|which should i|which one for me)\b/.test(s)) {
    return "recommendation";
  }
  if (/\b(natural|naturally derived|animal[- ]derived|tissue extract|cytomax)\b/.test(s)) {
    return "natural";
  }
  if (/\b(synthetic|cytogen)\b/.test(s)) {
    return "synthetic";
  }
  if (/\b(combination|multi[- ]component|broader|all[- ]in[- ]one|with vitamins|with nutrients|added nutrients)\b/.test(s)) {
    return "multi-component";
  }
  return null;
}

function describeFormulationClearly(r: CompareProductRecord): string {
  if (r.id === "cerluten") return "a naturally derived complex of brain peptides";
  if (r.id === "pinealon") return "a defined synthetic tripeptide, EDR";
  if (r.id === "revilab-anti-age-serum-5") return "a topical peptide serum";
  const s = r.shortFormulaType.toLowerCase();
  const seq = r.ingredients.find(i => i.sequence)?.sequence;
  if (s.includes("natural")) return "a naturally derived tissue peptide complex";
  if (s.includes("synthetic short")) return seq ? `a defined synthetic peptide, ${seq}` : "a defined synthetic short-peptide formulation";
  if (s.includes("multi-peptide")) return "a multi-peptide formula with added nutrients";
  if (s.includes("sublingual")) return "a sublingual multi-peptide drop formula";
  if (s.includes("iph")) return "an IPH peptide and nutrient blend";
  if (s.includes("nutrient liquid")) return "a liquid peptide and nutrient formula";
  return "a nutritional supplement formula";
}

const FOCUS_PHRASES: Readonly<Record<string, string>> = {
  "bone marrow": "bone marrow",
  "cartilage/joints": "cartilage and joints",
  "heart muscle": "heart muscle",
  thymus: "the thymus",
  pineal: "the pineal gland",
  muscle: "muscle tissue",
  kidney: "the kidneys",
  "brain/cognitive": "brain and cognitive function",
  "skin/hair/nails/connective tissue": "skin, hair, nails and connective tissue",
  "joints/connective tissue": "joints and connective tissue",
  immune: "immune function",
  "antioxidant/general": "antioxidant support",
  "neuroendocrine/immune/liver": "neuroendocrine, immune and liver function",
  "hematopoietic/immune": "blood formation and immune function",
  "nervous system and eyes": "the nervous system and eyes",
  cardiovascular: "cardiovascular function",
  respiratory: "respiratory function",
  "gi/liver/pancreas": "digestion, the liver and the pancreas",
  "male reproductive/urinary": "male reproductive and urinary function",
  "female reproductive/neuroendocrine": "female reproductive and neuroendocrine function",
  musculoskeletal: "the musculoskeletal system",
  "minerals/vitamins": "everyday vitamin and mineral intake",
  "general/cardiovascular": "general and cardiovascular wellness",
  "immune/neuroendocrine": "immune and neuroendocrine function",
  "liver/pancreas/stomach": "the liver, pancreas and stomach",
  urinary: "urinary function",
  "male reproductive": "male reproductive function",
  testes: "the testes",
  "parathyroid glands": "the parathyroid glands",
  "brain & nervous system": "the brain and nervous system",
  "bladder & urinary": "the bladder and urinary function",
  "bronchi & lungs": "the bronchi and lungs",
  "adrenal glands": "the adrenal glands",
  prostate: "the prostate",
  liver: "the liver",
  "cerebral cortex peptides": "the brain",
  "cartilage and bone tissue": "cartilage and bone tissue",
  "digestive / gastric": "digestion and the stomach",
  "digestive / gastric · pancreas": "digestion and the pancreas",
  bronchi: "the bronchi",
  "ovarian / reproductive": "ovarian and reproductive function",
  "blood vessels": "blood vessels",
  eyes: "the eyes",
  topical: "the skin",
  "antioxidant/anti-glycation": "antioxidant support and healthy aging",
  "lungs & bronchi": "the lungs and bronchi",
  fiber: "digestion and fiber intake",
  digestive: "digestion",
  "antioxidant/detox": "antioxidant support",
  antioxidant: "antioxidant support",
  "immune/adaptogen": "immune function and adaptogenic support",
  "liver/detox": "the liver",
  "female reproductive": "female reproductive function",
  "choline-based": "choline intake",
  "general/skin": "general wellness and skin",
  "pancreas/metabolic": "the pancreas and metabolism",
  "iron/b vitamins": "iron and B vitamin intake",
  "liver/general": "the liver and general wellness",
  "protein shake": "protein intake",
  "mushroom complex": "immune function",
  "nervous system/mood": "the nervous system and mood",
  "energy metabolism": "energy metabolism",
  energy: "energy",
  "anti-stress/antioxidant": "stress resilience and antioxidant support",
  thyroid: "the thyroid",
  "female formula": "women's wellness",
  "male reproductive formula": "men's wellness",
};

/** The product's biological focus in plain words. */
function focusOf(r: CompareProductRecord): string {
  if (r.id === "zinsil-t") return "zinc and B6 intake";
  if (r.id === "mesotel-ultra") return "choline intake and the brain and blood vessels";
  const inner = r.biologicalAssociation.match(/\(([^)]+)\)/)?.[1]?.split(/[;,]/)[0].trim();
  const outer = r.biologicalAssociation.replace(/\s*\([^)]*\)/g, "").trim();
  const raw = (inner && !/\d/.test(inner) && inner.length < 32 ? inner : outer).toLowerCase();
  const known = FOCUS_PHRASES[raw];
  if (known) return known;
  const parts = raw.replace(/\s*&\s*/g, " and ").split(/\s*[/·]\s*/).map(p => p.trim()).filter(Boolean);
  if (!parts.length || /not disclosed/.test(raw)) return "general wellness";
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];
  return /\b(?:system|tissue|vessels|joints|cartilage|eyes|function|health|support)\b/.test(list) ? list : `${list} function`;
}

/** Formulation plus focus, e.g. "a defined synthetic peptide, EDR, associated with the brain". */
function describeWithFocus(r: CompareProductRecord): string {
  const formulation = describeFormulationClearly(r);
  return `${formulation}${formulation.includes(",") ? "," : ""} associated with ${focusOf(r)}`;
}

const isNatural = (r: CompareProductRecord) => r.shortFormulaType.toLowerCase().includes("natural");
const isSynthetic = (r: CompareProductRecord) => r.shortFormulaType.toLowerCase().includes("synthetic short");
const isBlend = (r: CompareProductRecord) => /multi|sublingual|iph|nutrient liquid/i.test(r.shortFormulaType);
const sharesFocus = (a: CompareProductRecord, b: CompareProductRecord) =>
  focusOf(a) === focusOf(b) || (a.biologicalSystems[0] !== undefined && a.biologicalSystems[0] === b.biologicalSystems[0]) || a.biologicalAssociation.split(/[ (/]/)[0] === b.biologicalAssociation.split(/[ (/]/)[0];

const COMPARE_REGISTRY = new Map(RESEARCH_REGISTRY.map(s => [s.id, s]));

/** Every verified study behind the compared products, in one shared order for citation markers. */
export function compareCitationSources(records: readonly CompareProductRecord[]): PeppySourceCard[] {
  const seen = new Set<string>();
  const out: PeppySourceCard[] = [];
  for (const r of records) {
    for (const src of r.evidence.sources) {
      if (seen.has(src.id)) continue;
      const full = COMPARE_REGISTRY.get(src.id);
      if (!full || !isVerifiedCitationSource(full)) continue;
      seen.add(src.id);
      out.push({ ...full, finding: full.finding ?? "", limitation: full.limitation ?? "" });
    }
  }
  return out;
}

/**
 * Claim-specific statements for comparison studies. Each restates only that study's
 * verified finding. `sequences` limits a statement to products with that verified sequence.
 */
const COMPARE_CLAIMS: Array<{ sourceId: string; sequences?: string[]; productIds?: string[]; claim: string }> = [
  {
    sourceId: "pmid:39518916",
    sequences: ["EDR"],
    claim: "EDR reduced age-related changes in neurons in a cell-culture study",
  },
  {
    sourceId: "pmid:39518916",
    sequences: ["KED"],
    claim: "KED reduced age-related changes in neurons in a cell-culture study",
  },
  {
    sourceId: "pmid:39518916",
    sequences: ["AEDG"],
    claim: "AEDG reduced age-related changes in neurons in a cell-culture study",
  },
  {
    sourceId: "pmid:21978084",
    sequences: ["EDR"],
    claim: "In cell cultures, Pinealon limited oxidative stress and cell death",
  },
  {
    sourceId: "pmid:33396470",
    sequences: ["EDR"],
    claim: "A review of cell and animal work suggests the EDR peptide supports neurons",
  },
  {
    sourceId: "pmid:34834147",
    claim: "A systematic review proposes that short peptides enter cell nuclei and influence gene expression",
  },
];

function isPeptideRecord(r: CompareProductRecord): boolean {
  return r.shortFormulaType !== "Nutritional formula";
}

/** Cited research statements that directly concern one compared product. */
export function compareResearchClaims(
  record: CompareProductRecord,
  sources: readonly PeppySourceCard[],
  options: { max?: number; includeGeneral?: boolean } = {}
): string[] {
  const { max = 2, includeGeneral = true } = options;
  const own = new Set(record.evidence.sources.map(s => s.id));
  const sequences = new Set(record.ingredients.map(i => i.sequence).filter(Boolean));
  const out: string[] = [];
  const used = new Set<string>();
  for (const c of COMPARE_CLAIMS) {
    if (out.length >= max) break;
    if (!own.has(c.sourceId) || used.has(c.sourceId)) continue;
    if (c.sequences && !c.sequences.some(s => sequences.has(s))) continue;
    if (c.productIds && !c.productIds.includes(record.id)) continue;
    if (!c.sequences && !c.productIds && (!includeGeneral || !isPeptideRecord(record))) continue;
    const index = sources.findIndex(s => s.id === c.sourceId);
    if (index < 0) continue;
    used.add(c.sourceId);
    out.push(`${c.claim} [${index + 1}].`);
  }
  return out;
}

/** One or two cited research statements for Pepita's Take, product-specific ones first. */
function takeResearchSentences(records: readonly CompareProductRecord[], max: number, includeGeneral: boolean): string {
  const sources = compareCitationSources(records);
  const picked: string[] = [];
  const usedMarkers = new Set<string>();
  const ordered = [...records].sort(
    (a, b) => Number(b.shortFormulaType.toLowerCase().includes("synthetic short")) - Number(a.shortFormulaType.toLowerCase().includes("synthetic short"))
  );
  for (const general of includeGeneral ? [false, true] : [false]) {
    for (const r of ordered) {
      const claim = compareResearchClaims(r, sources, { max: 3, includeGeneral: general }).find(
        c => !usedMarkers.has(c.match(/\[\d+\]/)?.[0] ?? "")
      );
      if (!claim || picked.length >= max) continue;
      usedMarkers.add(claim.match(/\[\d+\]/)?.[0] ?? "");
      picked.push(claim);
    }
    if (picked.length > 0 && picked.length < max) {
      for (const r of ordered) {
        for (const claim of compareResearchClaims(r, sources, { max: 3, includeGeneral: general })) {
          const marker = claim.match(/\[\d+\]/)?.[0] ?? "";
          if (picked.length >= max || usedMarkers.has(marker)) continue;
          usedMarkers.add(marker);
          picked.push(claim);
        }
      }
    }
    if (picked.length > 0) break;
  }
  return picked.join(" ");
}

/** What a product contains, in plain words for Pepita's Take. */
function contentsOf(r: CompareProductRecord): string {
  if (r.id === "cerluten") return "naturally derived brain peptides";
  if (r.id === "pinealon") return "a defined synthetic tripeptide";
  const seq = r.ingredients.find(i => i.sequence)?.sequence;
  const tissue = r.ingredients[0]?.raw.replace(/\s*peptide complex.*$/i, "").trim().toLowerCase();
  const named = tissue && tissue.length < 28 && !/\d/.test(tissue) ? tissue : "";
  if (isNatural(r)) return named ? `naturally derived ${named} peptides` : "a naturally derived tissue peptide complex";
  if (isSynthetic(r)) {
    const kind = seq?.length === 3 ? "tripeptide" : seq?.length === 2 ? "dipeptide" : seq?.length === 4 ? "tetrapeptide" : "short peptide";
    return `a defined synthetic ${kind}`;
  }
  return describeFormulationClearly(r);
}

/** The peptide tissues combined in a Revilab formula, e.g. "brain, retinal and vascular". */
function blendTissues(r: CompareProductRecord): string | null {
  const tissues = r.ingredients
    .filter(i => i.codeFamily === "AA")
    .map(i => i.raw.replace(/\s*peptide complex.*$/i, "").trim().toLowerCase())
    .map(t =>
      t
        .replace(/^epiphysis$|^pineal gland$/, "pineal")
        .replace(/^retina$/, "retinal")
        .replace(/^vascular wall$/, "vascular")
        .replace(/^t-link immune$/, "T-cell")
        .replace(/^b-link immune$|^b-cell immune$/, "B-cell")
        .replace(/^testes$/, "testicular")
        .replace(/^(?:cardiac|heart) muscle$/, "heart muscle")
        .replace(/^bronchi$/, "bronchial")
        .replace(/^lungs and stomach wall$/, "lung and stomach-wall")
    )
    .filter(t => t && t.length < 26 && !/\d/.test(t));
  if (tissues.length < 2) return null;
  return `${tissues.slice(0, -1).join(", ")} and ${tissues[tissues.length - 1]}`;
}

function blendDescription(r: CompareProductRecord): string {
  const tissues = blendTissues(r);
  if (!tissues) return `${r.name} is ${describeFormulationClearly(r)}.`;
  if (/sublingual/i.test(r.shortFormulaType)) return `${r.name} takes a broader approach, combining ${tissues} peptide complexes in an under-the-tongue liquid.`;
  return `${r.name} takes a broader approach, combining ${tissues} peptide complexes with additional nutrients.`;
}

/** Short relevance line for a compared product's card. */
export function compareCardLine(r: CompareProductRecord): string {
  const kind = isNatural(r) ? "Natural peptide complex" : isSynthetic(r) ? "Synthetic short peptide" : r.shortFormulaType;
  return `${kind} associated with ${focusOf(r)}.`;
}

const containsLine = (r: CompareProductRecord) =>
  isNatural(r) || isSynthetic(r) ? `${r.name} contains ${contentsOf(r)}` : `${r.name} is ${describeFormulationClearly(r)}`;


/**
 * Products in the same formula category are not the same formulation: each natural extract
 * carries its own tissue-specific peptide complex. Describe the shared category precisely.
 */
function sharedCategoryLead(records: CompareProductRecord[], sameFocus: boolean): string {
  const all = records.length === 3 ? "All three are" : `${records[0].name} and ${records[1].name} are both`;
  const type = records[0].shortFormulaType.toLowerCase();
  let category: string;
  let distinction: string;
  if (records.every(isNatural)) {
    category = "single-tissue natural peptide extracts";
    distinction = "with its own tissue-specific peptide complex";
  } else if (records.every(isSynthetic)) {
    category = "defined synthetic short-peptide products";
    distinction = "with its own peptide sequence";
  } else if (type.includes("multi-peptide")) {
    category = "multi-peptide formulas with added nutrients";
    distinction = "combining its own set of peptide complexes";
  } else if (type.includes("sublingual")) {
    category = "sublingual multi-peptide drop formulas";
    distinction = "combining its own set of peptide complexes";
  } else if (type.includes("iph")) {
    category = "IPH peptide and nutrient blends";
    distinction = "with its own blend of ingredients";
  } else if (type.includes("nutrient liquid")) {
    category = "liquid peptide and nutrient formulas";
    distinction = "with its own blend of ingredients";
  } else {
    category = "nutritional supplement formulas";
    distinction = "with its own ingredient list";
  }
  if (sameFocus) return `${all} ${category}, each ${distinction}.`;
  const separates = records.length === 3 ? "so their target tissue and biological focus separate them" : "so the main difference is their focus";
  return `${all} ${category}, each ${distinction}, ${separates}.`;
}

/**
 * Pepita's Take: the most meaningful differences in two to four sentences.
 * The comparison table carries the details, so the narrative doesn't repeat them.
 */
export function buildPepitasTake(
  records: CompareProductRecord[],
  overlap: CompareOverlapAnalysis,
  context?: CompareConversationContext
): string {
  if (records.length < 2) return "";

  const priority = context?.priority ?? (context?.lastQuestion ? extractComparePriority(context.lastQuestion) : null);
  const naturalRec = records.find(isNatural);
  const syntheticRec = records.find(isSynthetic);
  const multiRec = records.find(isBlend);
  const focusedRecs = records.filter(r => !isBlend(r));
  const names = (list: CompareProductRecord[], join = " and ") => list.map(r => r.name).join(join);

  if (priority === "ingredients" || priority === "simplicity") {
    if (multiRec && focusedRecs.length > 0) {
      const distinction =
        syntheticRec && naturalRec
          ? `Between them, ${syntheticRec.name} is ${describeFormulationClearly(syntheticRec)} and ${naturalRec.name} is ${describeFormulationClearly(naturalRec)}.`
          : "";
      return [`If fewer added ingredients matter most, ${names(focusedRecs)} ${focusedRecs.length > 1 ? "avoid" : "avoids"} the extra nutrients in ${multiRec.name}.`, distinction, "Check the complete ingredient lists below to compare everything each one contains."].filter(Boolean).join(" ");
    }
    const [a, b] = records;
    return `Their most meaningful difference is peptide composition rather than ingredient count. ${a.name} is ${describeFormulationClearly(a)}, while ${b.name} is ${describeFormulationClearly(b)}. If total ingredient count is your main concern, compare both complete ingredient lists below.`;
  }

  if (priority === "targeted" || priority === "synthetic") {
    const target = syntheticRec ?? focusedRecs[0] ?? records[0];
    const others = names(records.filter(r => r.id !== target.id));
    if (!syntheticRec)
      return `None of these is a defined synthetic short peptide. ${target.name} is the most focused option here, as ${describeFormulationClearly(target)}, compared with ${others}.`;
    return `${target.name} has the greatest compositional specificity here. It is ${describeFormulationClearly(target)}, so its peptide sequence is precisely identified, unlike the broader formulation of ${others}. Neither approach has been established as clinically superior.`;
  }

  if (priority === "research") {
    const cited = context?.includeInlineLinks ? takeResearchSentences(records, 2, true) : "";
    if (cited) {
      return `Most of the research behind ${names(records)} looks at individual peptides rather than the finished products. ${cited} These laboratory findings don't yet establish benefits in people.`;
    }
    return `Most of the research behind ${names(records)} looks at individual peptides rather than the finished products. Laboratory work explores how short peptides may influence gene expression, the process cells use to decide which proteins to make. Direct human evidence for these finished formulations is limited.`;
  }

  if (priority === "value" || priority === "budget") {
    const simpler = focusedRecs.length > 0 ? names(focusedRecs) : records[0].name;
    const multiPart = multiRec && focusedRecs.length > 0
      ? `${multiRec.name} combines several peptides with added nutrients, but more ingredients does not automatically make it a better fit.`
      : "A higher package price does not automatically translate to greater biological relevance.";
    return `To compare value, look at cost per serving alongside the verified label schedule, starting with ${simpler}. ${multiPart}`;
  }

  if (priority === "stacking") {
    const overlapNote = overlap.confirmedSharedIngredients.length
      ? "They list some of the same ingredients, so taking both would double up on those."
      : overlap.potentialFocusOverlap.hasOverlap
        ? "They share a related biological focus, though their peptide complexes are not confirmed to be the same ingredient."
        : "They target different biological systems, with no confirmed duplicate ingredients.";
    return `Before combining ${names(records)}, check for overlap. ${overlapNote} Available studies do not establish whether combining these formulations offers additional benefits.`;
  }

  if (priority === "recommendation") {
    const interest = context?.wellnessInterest ? ` around ${context.wellnessInterest}` : "";
    const lead = syntheticRec && naturalRec
      ? `${naturalRec.name} is a natural tissue complex, while ${syntheticRec.name} is a defined synthetic peptide.`
      : `${containsLine(records[0])}, while ${containsLine(records[1])}.`;
    const extra = multiRec && focusedRecs.length ? ` ${multiRec.name} adds nutrients in the same product.` : "";
    return `Without knowing more about what you're looking for${interest}, the useful distinction is how they're formulated. ${lead}${extra} None has been shown to work better than the others.`;
  }

  if (priority === "natural" && naturalRec) {
    const others = records.filter(r => r.id !== naturalRec.id);
    const otherPart = others.every(isSynthetic)
      ? `whereas ${names(others)} ${others.length > 1 ? "are" : "is"} synthesized`
      : `whereas ${names(others)} ${others.length > 1 ? "use" : "uses"} a different kind of formulation`;
    return `Of these, ${naturalRec.name} is the naturally derived option. It is ${describeFormulationClearly(naturalRec)}, ${otherPart}. Neither origin has been established as clinically superior.`;
  }

  if (priority === "multi-component" && multiRec) {
    const others = names(focusedRecs);
    return `${multiRec.name} is the multi-component formula here. It is ${describeFormulationClearly(multiRec)}${others ? `, whereas ${others} ${focusedRecs.length > 1 ? "keep" : "keeps"} to a narrower formulation` : ""}. A broader formula offers convenience rather than proven clinical superiority.`;
  }

  if (records.length === 2) {
    const [a, b] = records;
    if (isBlend(a) !== isBlend(b)) {
      const single = isBlend(a) ? b : a;
      const combo = isBlend(a) ? a : b;
      if (!single.biologicalSystems.some(s => combo.biologicalSystems.includes(s)))
        return `${single.name} is ${describeWithFocus(single)}, while ${combo.name} is ${describeWithFocus(combo)}. They differ both in focus and in how broad their formulations are.`;
      return `Their most meaningful difference is how broad each formulation is. ${containsLine(single)}. ${blendDescription(combo)}`;
    }
    if (naturalRec && syntheticRec) {
      if (!sharesFocus(naturalRec, syntheticRec))
        return `${naturalRec.name} is ${describeWithFocus(naturalRec)}, while ${syntheticRec.name} is ${describeWithFocus(syntheticRec)}. Their main difference is the body system each is associated with.`;
      const shared = focusOf(naturalRec) === focusOf(syntheticRec) ? focusOf(naturalRec) : focusOf(syntheticRec);
      const lead = naturalRec.id === "cerluten" && syntheticRec.id === "pinealon" ? "Their most meaningful difference is how they're formulated." : `Both focus on ${shared}, but they're formulated differently.`;
      return `${lead} ${containsLine(naturalRec)}, while ${containsLine(syntheticRec)}. Neither has been established as clinically superior to the other.`;
    }
    if (a.shortFormulaType === b.shortFormulaType) {
      if (focusOf(a) === focusOf(b))
        return `${sharedCategoryLead([a, b], true)} They are both associated with ${focusOf(a)}. Their ingredient lists below show where they differ.`;
      return `${sharedCategoryLead([a, b], false)} ${a.name} is associated with ${focusOf(a)}, and ${b.name} with ${focusOf(b)}.`;
    }
    return `${a.name} is ${describeWithFocus(a)}, while ${b.name} is ${describeWithFocus(b)}. They differ in both formulation and focus.`;
  }

  const [r1, r2, r3] = records;
  if (focusedRecs.length === 2 && multiRec) {
    const [f1, f2] = focusedRecs;
    return `Their most meaningful difference is how they're formulated. ${containsLine(f1)}, while ${containsLine(f2)}. ${blendDescription(multiRec)}`;
  }
  if (records.every(r => r.shortFormulaType === r1.shortFormulaType))
    return `${sharedCategoryLead(records, false)} ${r1.name} is associated with ${focusOf(r1)}, ${r2.name} with ${focusOf(r2)}, and ${r3.name} with ${focusOf(r3)}.`;
  return `Their most meaningful difference is how they're formulated. ${r1.name} is ${describeFormulationClearly(r1)}, ${r2.name} is ${describeFormulationClearly(r2)}, and ${r3.name} is ${describeFormulationClearly(r3)}.`;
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
    out.push("How do their formulations differ?");
  }

  out.push("Which has more direct human research?");

  return out.slice(0, 3);
}
