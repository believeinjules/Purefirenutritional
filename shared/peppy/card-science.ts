/**
 * The research shown inside an expanded product card: one ingredient-specific finding
 * from the curated research library, only when it relates to what the customer asked.
 * Products without such a finding show no research section.
 */
import { getProductFacts } from "../product-facts.js";
import { documentedSequences } from "./attribution.js";
import { normalizeCitationText } from "./citations.js";
import { isCompliantEvidenceNote } from "./claims.js";
import { pickSources, type Analysis } from "./engine.js";
import { isMedicalContext } from "./presentation.js";
import { verified } from "./product-data.js";
import type { PeppyProduct, PeppyProductSuggestion, PeppyResponse } from "./types.js";

interface CardFinding {
  sourceId: string;
  /** Documented peptide sequence the finding concerns. */
  sequence?: string;
  /** Verified ingredient the finding concerns. */
  ingredient?: RegExp;
  /** Products tied to a related preparation of the same tissue. */
  productIds?: readonly string[];
  /** Products where this ingredient's identity is unconfirmed or the match is incidental. */
  except?: readonly string[];
  /** The ingredient or preparation the research examined. */
  studied: string;
  claim: string;
  /** Customer questions this finding speaks to. */
  subject: RegExp;
  /** Shown only when no more direct finding applies. */
  secondary?: boolean;
  /**
   * Research on a related preparation or tissue-derived complex. It stays available under
   * "Explore the science" and is not shown inside the expanded product card.
   */
  related?: boolean;
}

const SKIN = /\b(?:skin|skincare|hydrat\w*|elastic\w*|firm\w*|wrinkl\w*|fine lines|complexion|beauty)\b/i;
const BRAIN = /\b(?:brain|neuron\w*|memory|focus|cognit\w*|nervous|mental clarity)\b/i;
const IMMUNE = /\b(?:immun\w*|thymus|t[- ]cells?)\b/i;
const VESSELS = /\b(?:vascular|blood vessels?|vessels?|circulation|cardio\w*)\b/i;
const HEART = /\b(?:heart|cardiac|cardio\w*)\b/i;
const SLEEP = /\b(?:sleep\w*|melatonin|circadian|rhythm)\b/i;
const ANTIOXIDANT = /\b(?:antioxidant\w*|oxidative|oxidant|free radicals?)\b/i;
const ENERGY = /\b(?:energy|fatigue|tired\w*|vitality)\b/i;
const KIDNEY = /\b(?:kidneys?|renal)\b/i;
const GENES = /\b(?:genes?|gene expression|dna|chromatin|epigenetic\w*)\b/i;
const RESPIRATORY = /\b(?:lungs?|respiratory|bronch\w*|airways?|breathing)\b/i;
const BONES = /\b(?:bones?|bone density|joints?|cartilage|skeletal)\b/i;

const UNCONFIRMED_AEDG = ["revilab-sl-03", "revilab-sl-09", "revilab-sl-10"];
const UNCONFIRMED_KE = ["revilab-sl-07"];
/** AA-6 shares the KE sequence, so immune findings on Vilon aren't applied to retina products. */
const RETINA_KE = ["revilab-ml-03", "revilab-sl-02", "pinalex-tab", "revilab-sl-07"];
/** Glycine appears in these only as one of several amino acids inside a peptide complex. */
const GLY_IDS = ["zinsil-t", "revilab-pro-elements", "likam"];
const SL_BASE = Array.from({ length: 10 }, (_, i) => "revilab-sl-" + String(i + 1).padStart(2, "0"));

/** Ordered from most to least specific; the first relevant finding is shown. */
export const CARD_FINDINGS: readonly CardFinding[] = [
  // Cosmetic and skin
  { sourceId: "pmid:27259496", sequence: "AEDG", except: UNCONFIRMED_AEDG, studied: "the AEDG peptide", subject: SKIN,
    claim: "In human skin fibroblasts aged in culture, the AEDG peptide reduced MMP-9, an enzyme that breaks down the skin's supporting matrix" },
  { sourceId: "pmid:27259496", sequence: "AED", studied: "the AED peptide", subject: SKIN,
    claim: "In human skin fibroblasts aged in culture, the AED peptide reduced MMP-9, an enzyme that breaks down the skin's supporting matrix" },
  { sourceId: "pmid:33742704", ingredient: /collagen/i, studied: "hydrolysed collagen", subject: SKIN,
    claim: "A meta-analysis of 19 trials found that hydrolysed collagen improved skin hydration and elasticity compared with placebo" },
  // Brain
  { sourceId: "pmid:39518916", sequence: "EDR", studied: "the EDR peptide", subject: BRAIN,
    claim: "In neurons made from older donors' cells, the EDR peptide increased dendritic branching and reduced oxidative DNA damage" },
  { sourceId: "pmid:21978084", sequence: "EDR", studied: "the EDR peptide", subject: ANTIOXIDANT,
    claim: "In cell cultures, the EDR peptide limited oxidative stress from reactive oxygen species and reduced cell death" },
  { sourceId: "pmid:24909721", sequence: "EDR", studied: "the EDR peptide", subject: /\b(?:serotonin|mood)\b/i,
    claim: "In ageing brain-cell cultures, the EDR peptide increased serotonin expression" },
  { sourceId: "pmid:39518916", sequence: "KED", studied: "the KED peptide", subject: BRAIN,
    claim: "In neurons made from older donors' cells, the KED peptide increased dendritic branching" },
  { sourceId: "pmid:39518916", sequence: "AEDG", except: UNCONFIRMED_AEDG, studied: "the AEDG peptide", subject: BRAIN,
    claim: "In neurons made from older donors' cells, the AEDG peptide increased dendritic branching" },
  // Sleep and pineal
  { related: true, sourceId: "pmid:17969590", productIds: ["endoluten"], studied: "the related pineal preparations Epithalamin and Epitalon", subject: /\b(?:sleep\w*|melatonin|circadian|rhythm|pineal|ag(?:e)?ing|longevity)\b/i,
    claim: "In a study of old monkeys and older adults, the related pineal preparations Epithalamin and Epitalon restored night-time melatonin release" },
  { sourceId: "pmid:17969590", sequence: "AEDG", except: UNCONFIRMED_AEDG, studied: "Epitalon, which shares the AEDG sequence", subject: SLEEP,
    claim: "In a study of old monkeys and older adults, Epitalon, a peptide with the AEDG sequence, restored night-time melatonin release" },
  { sourceId: "pmid:42687500", productIds: GLY_IDS, studied: "glycine", subject: SLEEP,
    claim: "A scoping review found that all three trials of supplemental glycine reported a benefit on at least one sleep-related outcome" },
  // Heart and vessels
  { sourceId: "pmid:20210190", sequence: "AEDR", studied: "Cardiogen", subject: HEART,
    claim: "In rat heart-muscle tissue cultures, the synthetic tetrapeptide Cardiogen stimulated cell proliferation" },
  { sourceId: "pmid:25408528", sequence: "KED", studied: "the KED peptide", subject: VESSELS,
    claim: "In ageing vascular cell cultures, the KED peptide increased cell-renewal markers and lowered an adhesion molecule" },
  { related: true, sourceId: "pmid:27383168", productIds: ["ventfort"], studied: "the related vascular peptide preparation Slavinorm", subject: VESSELS,
    claim: "In old rats, the related vascular peptide preparation Slavinorm increased microvessel density in the brain cortex" },
  // Immune
  { related: true, sourceId: "pmid:33237528", productIds: ["vladonix"], studied: "the related thymus preparation Thymalin", subject: IMMUNE,
    claim: "In laboratory research, the related thymus preparation Thymalin moved human blood stem cells toward mature T-cell markers" },
  { sourceId: "pmid:28976144", sequence: "EDP", studied: "the EDP peptide", subject: IMMUNE,
    claim: "In research on the ageing spleen, the EDP peptide activated B cells of the immune system" },
  { sourceId: "pmid:28976144", sequence: "KE", except: RETINA_KE, studied: "the KE peptide", subject: IMMUNE,
    claim: "In research on the ageing spleen, the KE peptide activated helper T cells by reducing their cell death" },
  { sourceId: "pmid:35408963", sequence: "EDG", studied: "the EDG peptide", subject: /\b(?:immun\w*|inflamm\w*|lungs?|respiratory|bronch\w*|airways?)\b/i,
    secondary: true,
    claim: "In a human immune cell line, the EDG peptide reduced the release of inflammatory signalling molecules" },
  // Respiratory
  { sourceId: "pmid:22808515", sequence: "AEDL", studied: "the AEDL peptide", subject: RESPIRATORY,
    claim: "In ageing human bronchial cell cultures, the AEDL peptide raised differentiation markers" },
  { related: true, sourceId: "pmid:26468022", sequence: "AEDL", studied: "the related bronchial peptide Bronchogen", subject: RESPIRATORY,
    claim: "In a rat model of lung damage, the related bronchial peptide Bronchogen improved the structure of the bronchial lining" },
  // Kidney, pancreas, thyroid
  { related: true, sourceId: "pmid:24958378", productIds: ["pielotax"], studied: "a calf kidney polypeptide complex", subject: KIDNEY,
    claim: "In ageing kidney-cell cultures, a calf kidney polypeptide complex activated cell-renewal markers" },
  { sourceId: "pmid:24958378", sequence: "AED", studied: "the AED peptide", subject: KIDNEY,
    claim: "In ageing kidney-cell cultures, the AED peptide activated cell-renewal markers" },
  { sourceId: "pmid:30607912", sequence: "EDL", studied: "the EDL peptide", subject: KIDNEY,
    claim: "In old rats, the EDL peptide changed markers of kidney function and raised antioxidant enzyme activity" },
  { sourceId: "pmid:22808515", sequence: "KEDW", studied: "the KEDW peptide", subject: /\b(?:pancrea\w*|digest\w*|metaboli\w*)\b/i,
    claim: "In ageing human pancreatic cell cultures, the KEDW peptide raised differentiation markers" },
  { related: true, sourceId: "pmid:16075681", productIds: ["thyreogen"], studied: "the related thyroid peptide preparation Thyramin", subject: /\b(?:thyroid|hypothyroid\w*)\b/i,
    claim: "A controlled study examined the related thyroid peptide preparation Thyramin in older residents with reduced thyroid function" },
  // Bone, joints, muscle
  { sourceId: "pmid:18306703", sequence: "AED", studied: "the AED peptide", subject: BONES,
    claim: "In rats, the AED peptide limited bone-density loss after ovary removal" },
  { related: true, sourceId: "pmid:18306703", productIds: ["sigumir"], studied: "a cartilage tissue extract", subject: BONES,
    claim: "In rats, a cartilage tissue extract limited bone-density loss after ovary removal" },
  { sourceId: "pmid:39153379", ingredient: /carnosine|\bAA-17\b/i, studied: "carnosine", subject: /\b(?:muscles?|recovery|exercise|ag(?:e)?ing|longevity|antioxidant\w*)\b/i,
    claim: "A research review describes carnosine as a dipeptide with antioxidant and anti-glycation properties studied for muscle function and ageing" },
  // Aging and genes
  { sourceId: "pmid:32399807", sequence: "AED", studied: "the AED peptide", subject: /\b(?:genes?|stem cells?|ag(?:e)?ing|longevity)\b/i,
    claim: "In human bone-marrow stem cells, the AED peptide changed the expression of ageing-related genes" },
  { sourceId: "pmid:32399807", sequence: "KED", studied: "the KED peptide", subject: /\b(?:genes?|stem cells?|ag(?:e)?ing|longevity)\b/i,
    claim: "In human bone-marrow stem cells, the KED peptide changed the expression of ageing-related genes" },
  { sourceId: "pmid:32399807", sequence: "KE", except: UNCONFIRMED_KE, studied: "the KE peptide", subject: /\b(?:genes?|stem cells?|ag(?:e)?ing|longevity|with age)\b/i,
    claim: "In human bone-marrow stem cells, the KE peptide changed the expression of ageing-related genes" },
  { sourceId: "pmid:15085253", sequence: "KEDP", studied: "Prostamax", subject: /\b(?:chromatin|genes?|epigenetic\w*|ag(?:e)?ing|longevity)\b/i,
    claim: "In white blood cells from older adults, the Prostamax peptide loosened densely packed chromatin and activated ribosomal genes" },
  { sourceId: "pmid:27909961", sequence: "EDL", studied: "the EDL peptide", subject: GENES,
    claim: "Molecular docking models suggest the EDL peptide could bind a specific DNA sequence" },
  { related: true, sourceId: "pmid:2629662", productIds: ["bonomarlot"], studied: "the related bone marrow peptide preparation haemalin", subject: /\b(?:bone marrow|blood|hematopoie\w*|haematopoie\w*)\b/i,
    claim: "In an animal model of suppressed blood formation, the related bone marrow peptide preparation haemalin stimulated granulocyte production" },
  { related: true, sourceId: "pmid:28243903", productIds: ["gotratix"], studied: "a related muscle polypeptide complex", subject: /\b(?:muscles?|recovery|exercise)\b/i,
    claim: "In animal tissue cultures, a related muscle polypeptide complex stimulated muscle cell renewal" },
  { related: true, sourceId: "pmid:28243903", productIds: ["testoluten"], studied: "a related testicular polypeptide complex", subject: /\b(?:testic\w*|testes|male|men'?s)\b/i,
    claim: "In animal tissue cultures, a related testicular polypeptide complex stimulated cell renewal in testicular tissue" },
  { related: true, sourceId: "pmid:28243903", productIds: ["zhenoluten"], studied: "a related ovarian polypeptide complex", subject: /\b(?:ovar\w*|women'?s?|female)\b/i,
    claim: "In animal tissue cultures, a related ovarian polypeptide complex stimulated cell renewal in ovarian tissue" },
  { related: true, sourceId: "pmid:28243903", productIds: ["taxorest"], studied: "a related bronchial polypeptide complex", subject: RESPIRATORY,
    claim: "In animal tissue cultures, a related bronchial polypeptide complex stimulated bronchial cell renewal" },
  { related: true, sourceId: "pmid:26390619", productIds: ["cerluten"], studied: "the related brain polypeptide preparation Cortexin", subject: BRAIN,
    claim: "In rat brain cortex cultures, the related brain polypeptide preparation Cortexin stimulated tissue growth" },
  { related: true, sourceId: "pmid:26390619", productIds: ["libidon"], studied: "the related prostate polypeptide preparation Prostatilen", subject: /\b(?:prostate|male|men'?s)\b/i,
    claim: "In rat prostate tissue cultures, the related prostate polypeptide preparation Prostatilen stimulated tissue growth" },
  { related: true, sourceId: "pmid:26390619", productIds: ["svetinorm"], studied: "the related liver polypeptide preparation Ventvil", subject: /\b(?:liver|hepatic)\b/i,
    claim: "In rat liver tissue cultures, the related liver polypeptide preparation Ventvil stimulated tissue growth" },
  { related: true, sourceId: "pmid:23486591", productIds: ["suprefort"], studied: "the synthetic Pancragen peptide", subject: /\b(?:pancrea\w*|glucose|metaboli\w*)\b/i,
    claim: "In pancreatic cell cultures, the synthetic Pancragen peptide stimulated differentiation factors of pancreatic cells" },
  { related: true, sourceId: "pmid:16206518", productIds: ["stamakort"], studied: "injected gastric cytomedines", subject: /\b(?:stomach|gastric|digest\w*)\b/i,
    claim: "In rats under acute stress, injected gastric cytomedines sped up repair of the stomach lining" },
  // Nutrients
  { sourceId: "pmid:32106548", productIds: ["retisil"], studied: "a standardized bilberry extract", subject: /\b(?:eyes?|vision|visual|retina\w*|screens?)\b/i,
    claim: "In a 12-week randomized trial, a standardized bilberry extract improved a measure of the eye's focusing muscle after screen work" },
  { sourceId: "pmid:34386514", productIds: ["digemax"], studied: "lactulose", subject: /\b(?:digest\w*|gut|microbiome|regularity)\b/i,
    claim: "A research review describes how low amounts of lactulose act as a prebiotic that encourages beneficial gut bacteria" },
  { sourceId: "pmid:24389208", productIds: ["ensil", "complex-3r"], studied: "coenzyme Q10", subject: /\b(?:energy|fatigue|tired\w*|vitality|mitochondri\w*|antioxidant\w*|heart|metaboli\w*)\b/i,
    claim: "A research review describes coenzyme Q10's role in mitochondrial energy production and its antioxidant activity" },
  { sourceId: "pmid:29624410", ingredient: /panax ginseng/i, studied: "ginseng", subject: ENERGY,
    claim: "A systematic review of 10 studies found modest evidence that ginseng reduces fatigue" },
  { sourceId: "pmid:22777991", productIds: ["revimite"], studied: "iron", subject: ENERGY,
    claim: "In a trial of 198 women with fatigue and low iron stores, 12 weeks of iron reduced fatigue more than placebo" },
  { sourceId: "pmid:41596351", ingredient: /astaxanthin/i, studied: "astaxanthin", subject: /\b(?:antioxidant\w*|oxidative|ag(?:e)?ing|longevity|skin)\b/i,
    claim: "A systematic review of 15 human studies found that astaxanthin generally lowered oxidative-stress and inflammation markers" },
  { sourceId: "pmid:42891800", ingredient: /resveratrol/i, studied: "resveratrol", subject: /\b(?:antioxidant\w*|oxidative|inflamm\w*|ag(?:e)?ing|longevity)\b/i,
    claim: "A meta-analysis of randomized trials linked resveratrol to a modest reduction in CRP, an inflammation marker" },
  { sourceId: "pmid:41958938", ingredient: /dihydroquercetin|taxifolin/i, except: SL_BASE, studied: "dihydroquercetin", subject: ANTIOXIDANT,
    claim: "A research review describes dihydroquercetin (taxifolin) as a flavonoid that scavenges free radicals" },
  { sourceId: "pmid:42821252", ingredient: /lipoic acid/i, studied: "alpha-lipoic acid", subject: /\b(?:antioxidant\w*|oxidative|energy|mitochondri\w*|metaboli\w*)\b/i,
    claim: "A research review describes alpha-lipoic acid as a mitochondrial cofactor in energy metabolism with antioxidant activity" },
  { sourceId: "pmid:42313687", ingredient: /\btaurine\b/i, studied: "taurine", subject: /\b(?:antioxidant\w*|metaboli\w*|liver|bile)\b/i,
    claim: "A research review describes taurine's roles in bile-acid conjugation, antioxidant defence and mitochondrial support" },
  { sourceId: "pmid:40527450", productIds: GLY_IDS, studied: "glycine", subject: /\b(?:glycine|glutathione|antioxidant\w*|nutrition|liver)\b/i,
    claim: "A research review describes glycine's role in the body's synthesis of glutathione, collagen and nucleotides" },
];

function ingredientText(p: PeppyProduct): string {
  const facts = getProductFacts(p.id);
  return [verified(p.id, "ingredients") ?? "", ...(facts?.composition ?? []), ...(facts?.pdp?.ingredients ?? []), ...p.ingredients].join("; ");
}

/** Every ingredient-specific finding that applies to a product. */
export function cardFindingsFor(p: PeppyProduct): CardFinding[] {
  const sequences = documentedSequences(p);
  const ingredients = ingredientText(p);
  return CARD_FINDINGS.filter(f => {
    if (f.related) return false;
    if (f.except?.includes(p.id)) return false;
    if (f.productIds) return f.productIds.includes(p.id);
    if (f.sequence) return sequences.has(f.sequence);
    return !!f.ingredient?.test(ingredients);
  });
}

function scopeOf(f: CardFinding): string {
  return "Studied: " + f.studied + ", not this finished product.";
}

function mechanismFor(card: PeppyProductSuggestion, question: string, named: boolean, answer: string, cited: ReadonlySet<string>, shown: ReadonlySet<string>): PeppyProductSuggestion["mechanism"] {
  const facts = getProductFacts(card.product.id);
  const purposes = [...(facts?.pdp?.formulatedFor ?? []), ...(facts?.pdp?.tags ?? [])];
  const purpose = [facts?.biologicalTarget ?? "", ...purposes].join(" ");
  const primary = (facts?.biologicalTarget ?? "") + " " + (purposes[0] ?? "");
  const available = cardFindingsFor(card.product);
  // A plain product question whose answer already cites this product's research needs no second finding.
  if (named && available.some(f => cited.has(f.sourceId))) return undefined;
  const findings = available
    // Don't repeat a study the answer already cites.
    .filter(f => !cited.has(f.sourceId) && !shown.has(f.claim) && !answer.includes(f.claim))
    .filter(f => (named ? f.subject.test(purpose) : f.subject.test(question)))
    // A general metabolism question isn't a question about fatigue.
    .filter(f => !(f.subject === ENERGY && /\b(?:metaboli\w*|cellular|mitochondri\w*)\b/i.test(question) && !/\b(?:fatigue|tired\w*)\b/i.test(question)));
  // Findings that also match the product's own documented purpose come first.
  const fit = (f: CardFinding) => (f.subject.test(primary) ? 2 : 0) + (f.subject.test(purpose) ? 1 : 0) - (f.secondary ? 4 : 0);
  findings.sort((x, y) => fit(y) - fit(x));
  for (const f of findings) {
    const [source] = pickSources([f.sourceId]);
    if (!source || !isCompliantEvidenceNote(f.claim)) continue;
    if (!normalizeCitationText(f.claim + " [1].", [source]).includes("[1]")) continue;
    return { claim: f.claim, source, scope: scopeOf(f) };
  }
  return undefined;
}

/** Replaces each card's research list with at most one relevant, cited finding. */
export function withCardScience(response: PeppyResponse, a: Analysis): PeppyResponse {
  if (!response.products.length) return response;
  const prior = a.continuation ? [...a.history].reverse().find(h => h.role === "user")?.content ?? "" : "";
  const question = a.message + " " + prior;
  const answer = [response.summary, ...(response.learnMore ?? []).map(s => s.body)].join(" ");
  const cited = new Set(response.research.map(s => s.id));
  const shown = new Set<string>();
  return {
    ...response,
    products: response.products.map(({ research: _research, ...card }) => {
      // Only a plain "what is this product" question gets research that the question doesn't name.
      const asked = question.replace(new RegExp(card.product.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), " ");
      const named = a.mentioned.some(p => p.id === card.product.id) && (a.intent === "info" || a.intent === "general") &&
        !isMedicalContext(a) && !CARD_FINDINGS.some(f => f.subject.test(asked));
      const mechanism = mechanismFor(card, asked, named, answer, cited, shown);
      if (mechanism) shown.add(mechanism.claim);
      return mechanism ? { ...card, mechanism } : card;
    }),
  };
}
