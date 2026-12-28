/**
 * Short, direct product answers for Pepita's built-in mode.
 *
 * Each answer says what the product is and why it is of interest, gives at most one cited
 * research finding, and notes the main limitation. Composition details and further
 * research go under "Explore the science".
 */
import { buildCompareRecord, type CompareProductRecord } from "../compare.js";
import { isCompliantProductCopy } from "./claims.js";
import { normalizeCitationText } from "./citations.js";
import { answerWordCount } from "./disclosure.js";
import { sentenceChunks, toInlinePhrase } from "./text.js";
import type { AnswerSection, PeppyProduct, PeppySourceCard } from "./types.js";

interface ProductClaim {
  sourceId: string;
  /** Products this statement directly concerns. */
  productIds?: readonly string[];
  /** Verified peptide sequences this statement concerns. */
  sequences?: readonly string[];
  claim: string;
}

/** Statements that restate one verified study's finding. Product-specific ones come first. */
const PRODUCT_CLAIMS: readonly ProductClaim[] = [
  { sourceId: "pmid:39518916", productIds: ["pinealon"], claim: "Researchers have studied Pinealon's potential role in protecting brain cells from age-related changes" },
  { sourceId: "pmid:21978084", productIds: ["pinealon"], claim: "In cell cultures, Pinealon limited oxidative stress and cell death" },
  { sourceId: "pmid:17969590", productIds: ["endoluten"], claim: "In a study of old monkeys and older adults, the related pineal preparations Epithalamin and Epitalon restored night-time melatonin release" },
  { sourceId: "pmid:29124531", productIds: ["endoluten"], claim: "Mass spectrometry has detected the AEDG sequence inside a pineal polypeptide complex studied in the laboratory" },
  { sourceId: "pmid:33237528", productIds: ["vladonix"], claim: "In laboratory research, the related thymus preparation Thymalin moved human blood stem cells toward mature T-cell markers" },
  { sourceId: "pmid:28976144", productIds: ["crystagen"], claim: "In research on the ageing spleen, the EDP peptide activated B cells of the immune system" },
  { sourceId: "pmid:35408963", productIds: ["vladonix"], claim: "In a human immune cell line, the related thymus preparation Thymalin reduced inflammatory signalling molecules" },
  { sourceId: "pmid:32399807", productIds: ["cartalax"], claim: "In laboratory research, AED changed the expression of ageing-related genes in human bone-marrow stem cells" },
  { sourceId: "pmid:18306703", productIds: ["cartalax"], claim: "In rats, the AED peptide limited bone-density loss after ovary removal" },
  { sourceId: "pmid:25408528", productIds: ["vesugen"], claim: "In ageing vascular cell cultures, the KED peptide increased cell-renewal markers and lowered an adhesion molecule" },
  { sourceId: "pmid:32399807", productIds: ["vesugen"], claim: "In laboratory research, KED changed the expression of ageing-related genes in human bone-marrow stem cells" },
  { sourceId: "pmid:30859383", productIds: ["visoluten"], claim: "A research overview describes how retinal peptides are proposed to act on gene expression in the retina" },
  { sourceId: "pmid:27383168", productIds: ["ventfort"], claim: "In old rats, the related vascular peptide preparation Slavinorm increased microvessel density in the brain cortex" },
  { sourceId: "pmid:24958378", productIds: ["pielotax"], claim: "In ageing kidney-cell cultures, a kidney polypeptide complex activated cell-renewal markers" },
  { sourceId: "pmid:16075681", productIds: ["thyreogen"], claim: "A controlled study examined the related thyroid peptide preparation Thyramin in older residents with reduced thyroid function" },
  { sourceId: "pmid:18306703", productIds: ["sigumir", "revilab-ml-08", "revilab-ml-09", "revilab-sl-04"], claim: "In rats, a cartilage tissue extract and the AED peptide limited bone-density loss after ovary removal" },
  { sourceId: "pmid:35408963", productIds: ["chonluten"], claim: "In a human immune cell line, the EDG peptide reduced the release of inflammatory signalling molecules" },
  { sourceId: "pmid:22808515", productIds: ["revilab-ml-05", "revilab-sl-06"], claim: "In ageing human bronchial cell cultures, the AEDL peptide raised differentiation markers" },
  { sourceId: "pmid:22808515", productIds: ["revilab-ml-06", "revilab-sl-05"], claim: "In ageing human pancreatic cell cultures, the KEDW peptide raised differentiation markers" },
  { sourceId: "pmid:39518916", productIds: ["revilab-ml-03", "revilab-sl-02"], claim: "In neurons made from older donors' cells, the EDR peptide increased dendritic branching and reduced oxidative DNA damage" },
  { sourceId: "pmid:25408528", productIds: ["revilab-ml-07", "revilab-sl-08"], claim: "In ageing vascular cell cultures, the KED peptide increased cell-renewal markers and lowered an adhesion molecule" },
  { sourceId: "pmid:29624410", productIds: ["panaxod"], claim: "A systematic review of 10 studies found modest evidence that ginseng reduces fatigue" },
  { sourceId: "pmid:33742704", productIds: ["prime-peptide-collagen"], claim: "A meta-analysis of 19 trials found that hydrolysed collagen improved skin hydration and elasticity compared with placebo" },
  { sourceId: "pmid:39518916", sequences: ["KED"], claim: "In neurons made from older donors' cells, the KED peptide increased dendritic branching" },
  { sourceId: "pmid:39518916", sequences: ["AEDG"], claim: "In neurons made from older donors' cells, the AEDG peptide increased dendritic branching" },
  { sourceId: "pmid:32399807", sequences: ["AED"], claim: "In laboratory research, the AED peptide changed the expression of ageing-related genes in human bone-marrow stem cells" },
  { sourceId: "pmid:32399807", sequences: ["KE"], claim: "In laboratory research, the KE peptide changed the expression of ageing-related genes in human bone-marrow stem cells" },
  { sourceId: "pmid:32399807", sequences: ["KED"], claim: "In laboratory research, the KED peptide changed the expression of ageing-related genes in human bone-marrow stem cells" },
  { sourceId: "pmid:28976144", sequences: ["EDP"], claim: "In research on the ageing spleen, the EDP peptide activated B cells of the immune system" },
  { sourceId: "pmid:22808515", sequences: ["AEDL"], claim: "In ageing human bronchial cell cultures, the AEDL peptide raised differentiation markers" },
  { sourceId: "pmid:27909961", sequences: ["EDL"], claim: "Molecular docking models suggest the EDL peptide could bind a specific DNA sequence" },
  { sourceId: "pmid:20210190", productIds: ["revilab-ml-04", "revilab-sl-01"], claim: "In rat heart-muscle tissue cultures, the synthetic tetrapeptide Cardiogen stimulated cell proliferation" },
  { sourceId: "pmid:15085253", productIds: ["revilab-sl-09"], claim: "In white blood cells from older adults, the Prostamax peptide loosened densely packed chromatin and activated ribosomal genes" },
  { sourceId: "pmid:39153379", productIds: ["revilab-anti-age"], claim: "A research review describes carnosine as a dipeptide with antioxidant and anti-glycation properties studied for muscle function and ageing" },
  { sourceId: "pmid:40527450", productIds: ["revilab-pro-elements"], claim: "A research review describes glycine's role in the body's synthesis of glutathione, collagen and nucleotides" },
  { sourceId: "pmid:27259496", productIds: ["revilab-anti-age-serum-5"], claim: "In human skin fibroblasts aged in culture, the AEDG peptide reduced MMP-9, an enzyme that breaks down the skin's supporting matrix" },
  { sourceId: "pmid:24640697", productIds: ["chitomur"], claim: "In a randomized placebo-controlled study of older men, the bladder peptide bioregulator Chitomur improved urination measures and quality of life" },
  { sourceId: "pmid:28976156", productIds: ["chitomur"], claim: "In a randomized blind study of older women, Chitomur reduced urinary urgency and improved quality of life" },
  { sourceId: "pmid:2629662", productIds: ["bonomarlot"], claim: "In an animal model of suppressed blood formation, the related bone marrow peptide preparation haemalin stimulated granulocyte production" },
  { sourceId: "pmid:28243903", productIds: ["gotratix"], claim: "In animal tissue cultures, a related muscle polypeptide complex stimulated muscle cell renewal" },
  { sourceId: "pmid:28243903", productIds: ["testoluten"], claim: "In animal tissue cultures, a related testicular polypeptide complex stimulated cell renewal in testicular tissue" },
  { sourceId: "pmid:28243903", productIds: ["zhenoluten"], claim: "In animal tissue cultures, a related ovarian polypeptide complex stimulated cell renewal in ovarian tissue" },
  { sourceId: "pmid:28243903", productIds: ["taxorest"], claim: "In animal tissue cultures, a related bronchial polypeptide complex stimulated bronchial cell renewal" },
  { sourceId: "pmid:1421259", productIds: ["taxorest"], claim: "Oligopeptides isolated from airway tissue sped up relaxation of constricted rat airway strips" },
  { sourceId: "pmid:25015171", productIds: ["taxorest"], claim: "In human bronchial cell cultures, the synthetic ADEL peptide regulated proteins linked to cell renewal" },
  { sourceId: "pmid:26390619", productIds: ["cerluten"], claim: "In rat brain cortex cultures, the related brain polypeptide preparation Cortexin stimulated tissue growth" },
  { sourceId: "pmid:25257443", productIds: ["cerluten"], claim: "In rat brain cortex cultures, Cortexin stimulated expression of serotonin and the cell-renewal marker Ki-67" },
  { sourceId: "pmid:26390619", productIds: ["libidon"], claim: "In rat prostate tissue cultures, the related prostate polypeptide preparation Prostatilen stimulated tissue growth" },
  { sourceId: "pmid:26390619", productIds: ["svetinorm"], claim: "In rat liver tissue cultures, the related liver polypeptide preparation Ventvil stimulated tissue growth" },
  { sourceId: "pmid:32362099", productIds: ["svetinorm"], claim: "A review describes how the liver polypeptide complex Ventvil supported liver function and antioxidant status in animal and laboratory models" },
  { sourceId: "pmid:25946838", productIds: ["ovagen"], claim: "In ageing kidney cell cultures, the EDL peptide increased cell proliferation and lowered markers of cellular ageing" },
  { sourceId: "pmid:27909961", productIds: ["ovagen"], claim: "Molecular docking models suggest the EDL peptide could bind a specific DNA sequence" },
  { sourceId: "pmid:23486591", productIds: ["suprefort"], claim: "In pancreatic cell cultures, the synthetic Pancragen peptide stimulated differentiation factors of pancreatic cells" },
  { sourceId: "pmid:16206518", productIds: ["stamakort"], claim: "In rats under acute stress, injected gastric cytomedines sped up repair of the stomach lining" },
  { sourceId: "pmid:32106548", productIds: ["retisil"], claim: "In a 12-week randomized trial, a standardized bilberry extract improved a measure of the eye's focusing muscle after screen work" },
  { sourceId: "pmid:40976557", productIds: ["retisil"], claim: "A research review describes zinc's high concentration in the retina and its role in retinal structure and function" },
  { sourceId: "pmid:34386514", productIds: ["digemax"], claim: "A research review describes how low amounts of lactulose act as a prebiotic that encourages beneficial gut bacteria" },
];

/** General mechanism statement, used only for peptide products with no product-specific finding. */
const GENERAL_CLAIM: ProductClaim = {
  sourceId: "pmid:34834147",
  claim: "Khavinson's research suggests that short peptides may enter cell nuclei and influence gene expression",
};

export const GENERAL_PEPTIDE_SOURCE = GENERAL_CLAIM.sourceId;

export function productRecord(p: PeppyProduct): CompareProductRecord {
  return buildCompareRecord({ id: p.id, name: p.name, category: p.category, ingredients: p.ingredients, description: p.summary });
}

export function isKhavinsonPeptide(r: CompareProductRecord): boolean {
  return /cytomax|cytogen/i.test(r.shortFamily);
}

/** Studies behind the curated statements written for a product. */
export function productClaimSources(id: string): string[] {
  return PRODUCT_CLAIMS.filter(c => c.productIds?.includes(id)).map(c => c.sourceId);
}

/** Cited findings for a product, as "statement [n]." strings indexed into `sources`. */
export function productFindings(record: CompareProductRecord, sources: readonly PeppySourceCard[], max = 1): string[] {
  const sequences = new Set(record.ingredients.map(i => i.sequence).filter(Boolean));
  const out: string[] = [];
  const used = new Set<string>();
  const add = (c: ProductClaim) => {
    if (out.length >= max || used.has(c.sourceId)) return;
    const at = sources.findIndex(s => s.id === c.sourceId);
    if (at < 0) return;
    const text = normalizeCitationText(`${c.claim} [${at + 1}].`, sources);
    if (!text.includes(`[${at + 1}]`)) return;
    used.add(c.sourceId);
    out.push(text);
  };
  for (const c of PRODUCT_CLAIMS) if (c.productIds?.includes(record.id)) add(c);
  for (const c of PRODUCT_CLAIMS) if (c.sequences?.some(s => sequences.has(s))) add(c);
  if (!out.length && isKhavinsonPeptide(record)) add(GENERAL_CLAIM);
  return out;
}

/** The tissue a Khavinson bioregulator is associated with. */
export function khavinsonTissue(id: string): string | undefined {
  return KHAVINSON_TISSUE[id]?.tissue;
}

/** Tissue and intended purpose for each Khavinson bioregulator, from the catalog. */
const KHAVINSON_TISSUE: Record<string, { tissue: string; purpose: string; why: string }> = {
  bonomarlot: { tissue: "bone marrow", purpose: "support blood formation", why: "Bone marrow is where new blood cells are made." },
  bonothyrk: { tissue: "parathyroid gland", purpose: "support parathyroid function", why: "The parathyroid glands help keep calcium balanced in the body." },
  cartalax: { tissue: "cartilage", purpose: "support cartilage and joints", why: "Cartilage is the cushioning tissue in joints, and it renews itself slowly." },
  cerluten: { tissue: "brain", purpose: "support brain and nervous system health", why: "It contains a mixture of peptides rather than one defined sequence." },
  chelohart: { tissue: "heart muscle", purpose: "support heart health", why: "Heart muscle works continuously, which makes its upkeep a focus of aging research." },
  chitomur: { tissue: "bladder", purpose: "support bladder function", why: "The bladder's lining and muscle work together to store and release urine." },
  chonluten: { tissue: "bronchial", purpose: "support respiratory health", why: "The bronchi are the airways that carry air into the lungs." },
  crystagen: { tissue: "thymus", purpose: "support immune function", why: "The thymus is where T cells, a key part of the immune system, mature." },
  endoluten: { tissue: "pineal gland", purpose: "support the body's daily rhythm", why: "The pineal gland releases melatonin at night to help set the body clock." },
  glandokort: { tissue: "adrenal gland", purpose: "support the body's stress response", why: "The adrenal glands release hormones that coordinate the stress response." },
  gotratix: { tissue: "muscle", purpose: "support muscle function", why: "Muscle tissue continually rebuilds itself in response to activity." },
  libidon: { tissue: "prostate", purpose: "support prostate health", why: "The prostate produces fluid that supports sperm." },
  ovagen: { tissue: "liver", purpose: "support the liver and digestive tract", why: "The liver processes nutrients and clears many substances from the blood." },
  pielotax: { tissue: "kidney", purpose: "support kidney function", why: "The kidneys filter waste from the blood and balance fluids." },
  sigumir: { tissue: "cartilage and bone", purpose: "support joint health", why: "Cartilage cushions the joints and renews itself slowly." },
  stamakort: { tissue: "stomach", purpose: "support stomach function", why: "The stomach lining is renewed frequently as it handles digestion." },
  suprefort: { tissue: "pancreas", purpose: "support pancreatic function", why: "The pancreas makes digestive enzymes and hormones such as insulin." },
  svetinorm: { tissue: "liver", purpose: "support liver function", why: "The liver processes nutrients and clears many substances from the blood." },
  taxorest: { tissue: "bronchial", purpose: "support respiratory health", why: "The bronchi are the airways that carry air into the lungs." },
  testoluten: { tissue: "testicular", purpose: "support male reproductive function", why: "The testes produce testosterone and sperm." },
  thyreogen: { tissue: "thyroid gland", purpose: "support thyroid function", why: "The thyroid's hormones set the pace of the body's energy use." },
  ventfort: { tissue: "blood vessel", purpose: "support circulation", why: "The lining of blood vessels helps regulate blood flow." },
  vesugen: { tissue: "vascular", purpose: "support blood vessel health", why: "The lining of blood vessels helps regulate blood flow." },
  visoluten: { tissue: "eye tissue", purpose: "support eye health", why: "The retina is the light-sensing layer at the back of the eye." },
  vladonix: { tissue: "thymus", purpose: "support immune function", why: "The thymus is where T cells, a key part of the immune system, mature." },
  zhenoluten: { tissue: "ovarian", purpose: "support ovarian function", why: "The ovaries produce hormones that shape the menstrual cycle." },
};

const IDENTITY_OVERRIDES: Record<string, string> = {
  pinealon: "Pinealon is a short synthetic peptide developed to support brain health. It consists of three amino acids and belongs to the Khavinson peptide bioregulator family.",
  "revilab-anti-age-serum-5": "Revilab Evolution Anti-A.G.E. Serum №5 is a topical facial serum that combines a synthesized pineal peptide complex with cosmetic peptides, botanical actives and hyaluronic acid.",
  "revilab-anti-age": "Revilab Anti-A.G.E. is an antioxidant formula that combines carnosine, taurine, alpha-lipoic acid, astaxanthin and rosemary extract.",
  "prime-peptide-brain": "Prime Peptide Brain is a formula for focus and memory support that pairs the IPH AGAP peptide with magnesium, choline, GABA and zinc.",
  "prime-peptide-joints": "Prime Peptide Joints is a joint support formula that pairs IPH peptide complexes with glucosamine, MSM and PEA.",
  "prime-peptide-omega": "Prime Peptide Omega is an immune support formula that pairs a thymus-focused peptide with omega 3-6-9 fatty acids.",
  "prime-peptide-protect": "Prime Peptide Protect is an antioxidant formula that pairs IPH peptides with broccoli extract and mushrooms.",
  ensil: "Ensil is a formula for energy metabolism that combines CoQ10, L-carnitine and B vitamins.",
  revimite: "Revimite is a formula that combines iron and B vitamins with plant extracts such as pomegranate and green tea.",
  getrufline: "Getrufline is a chewable bitter herbal formula intended for digestive comfort.",
  felicita: "Felicita is a mood-support formula with magnesium, holy basil and B vitamins intended for a balanced mood and stress resilience.",
  "zinsil-t": "Zinsil-T is a formula that combines zinc, glycine and vitamin B6.",
  "gpl-femme": "GPL Femme is a women's formula that combines pineal, brain, vascular, liver, thyroid and ovarian peptide complexes.",
  "gpl-man": "GPL Man is a men's formula that combines pineal, brain, vascular, liver, pancreas and testes peptide complexes.",
  "mesotel-ultra": "Mesotel Ultra is a choline-based liquid that also contains alpha-lipoic acid and brain and vascular peptide complexes.",
  mesotel: "Mesotel is a choline-based formula intended for brain, liver and cardiovascular function.",
  "mesotel-neo": "Mesotel Neo is a choline-based antioxidant formula with gotu kola, goji, zinc, vitamins and resveratrol.",
  "mesotel-beauty": "Mesotel Beauty is a choline-based antioxidant formula for skin with gotu kola, goji, zinc and vitamins.",
  "pinalex-tab": "Pinalex Tab is an eye-focused tablet that combines lutein, astaxanthin, blueberry and taurine with a retinal peptide complex.",
  "alvenorm-forte": "Alvenorm Forte is an herbal liquid with thyme, Iceland moss, licorice root and plantain, traditionally used for the airways.",
  volustom: "Volustom is a dietary fiber formula intended for digestive comfort and regularity.",
  imusil: "Imusil is a formula with echinacea, vitamin C and probiotic cultures intended to support immune function and skin.",
  "complex-3d": "Complex 3D is an antioxidant blend with vitamins C, E and A, selenium, cysteine and dihydroquercetin.",
  "complex-3r": "Complex 3R is an antioxidant formula that combines dihydroquercetin, resveratrol and coenzyme Q10.",
  levain: "Levain is a blend of nine plant adaptogens intended for stress resilience.",
  likam: "Likam is a formula with glycine, arginine, astragalus and resveratrol intended to support liver function and bile flow.",
  mamiton: "Mamiton is an herbal formula with motherwort, hops, nettle and resveratrol, designed around the female reproductive system.",
  pangluin: "Pangluin is a pancreas-focused herbal liquid intended for healthy carbohydrate metabolism.",
  reviplant: "Reviplant is a botanical formula intended for liver and immune function.",
  "reviform-cocktail": "Reviform Cocktail is a protein, vitamin and mineral shake.",
  revifort: "Revifort is a formula that combines four mushrooms: shiitake, reishi, maitake and cordyceps.",
  renefort: "Renefort is an herbal formula with cowberry leaf, horsetail and magnesium, intended for kidney function.",
  "anti-age-nb-activity": "Anti-Age Complex NB Activity is a liquid concentrate with peptide complexes, ginseng and alpha-lipoic acid for everyday vitality.",
  "anti-age-nb-health": "Anti-Age Complex NB Health is positioned by its maker as a protector against glycation, a process in which sugars attach to proteins.",
};

const sentence = (t: string) => (/[.!?]$/.test(t) ? t : `${t}.`);

function article(phrase: string): string {
  if (/^(?:a|an|the)\s/i.test(phrase)) return phrase;
  return `${/^[aeiou]/i.test(phrase) ? "an" : "a"} ${phrase}`;
}

/** Drops parenthetical codes and sequences from a long composition line. */
function withoutCodes(lineage: string): string {
  return lineage.replace(/\s*\((?:AA|AC|A)-\d+[^)]*\)/g, "");
}

/** Shortens a long composition line on a clause boundary. */
export function conciseLineage(lineage: string, maxWords = 24): string {
  if (answerWordCount(lineage) <= maxWords) return lineage;
  const plain = withoutCodes(lineage);
  if (answerWordCount(plain) <= maxWords && !/combining synthesized .+? short peptides/.test(plain)) return plain;
  const head = plain.split(/\s+(?:combining|providing|paired with|with)\s+/)[0];
  const peptides = plain.match(/combining synthesized (.+?) short peptides/);
  if (peptides) {
    const tissues = peptides[1].replace(/,? and /, ", ").split(", ");
    const list = tissues.length > 1 ? `${tissues.slice(0, -1).join(", ")} and ${tissues[tissues.length - 1]}` : tissues[0];
    const rest = /sublingual/.test(head) ? "" : " with added nutrients";
    return `${head} that combines synthesized ${list} peptides${rest}`;
  }
  const items = plain.slice(head.length).replace(/^\s+(?:combining|providing|paired with|with)\s+/, "").split(/,\s*/);
  if (head !== plain && items.length > 2) return `${head} that includes ${items[0]}, ${items[1]} and other ingredients`;
  return plain;
}

const AMINO_COUNT: Record<number, string> = { 2: "two", 3: "three", 4: "four" };

/** What a Khavinson bioregulator is and why its tissue is of interest. */
function khavinsonIdentity(p: PeppyProduct, record: CompareProductRecord): string | null {
  const t = KHAVINSON_TISSUE[p.id];
  if (!t || !isKhavinsonPeptide(record)) return null;
  if (/cytogen/i.test(record.shortFamily)) {
    const seq = record.ingredients.find(i => i.sequence)?.sequence;
    const count = seq ? AMINO_COUNT[seq.length] : undefined;
    const length = count ? ` It consists of ${count} amino acids and belongs to the Khavinson peptide bioregulator family.` : " It belongs to the Khavinson peptide bioregulator family.";
    return `${p.name} is a short synthetic ${t.tissue} peptide developed to ${t.purpose}.${length}`;
  }
  return `${p.name} is a natural ${t.tissue} peptide complex from the Khavinson bioregulator family, developed to ${t.purpose}. ${t.why}`;
}

/** One clean sentence saying what a product is. */
export function productIdentity(p: PeppyProduct, lineage?: string): string {
  if (IDENTITY_OVERRIDES[p.id]) return IDENTITY_OVERRIDES[p.id];
  const record = productRecord(p);
  const khavinson = khavinsonIdentity(p, record);
  if (khavinson) return khavinson;
  if (lineage) {
    const short = conciseLineage(lineage);
    const revilab = short.match(/^a (multi-peptide oral|sublingual liquid) formula( for (?:men|women))? that combines synthesized (.+?) peptides( with added nutrients)?$/);
    if (revilab) {
      const form = revilab[1].startsWith("sublingual") ? "an under-the-tongue liquid formula" : "a multi-peptide formula";
      return `${p.name} is ${form}${revilab[2] ?? ""} that combines synthesized ${revilab[3]} peptide complexes${revilab[4] ? " with additional nutrients" : ""}.`;
    }
    return sentence(`${p.name} is ${short}`);
  }
  const summary = (p.summary ?? "").replace(/\s+/g, " ").trim();
  if (!summary) return `${p.name} is in our catalog.`;
  const esc = p.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const first = sentenceChunks(summary)[0]
    .replace(new RegExp(`^${esc}\\s*[—–-]\\s*`, "i"), "")
    .replace(new RegExp(`^${esc}\\s+is\\s+`, "i"), "")
    .replace(/,? developed at the St\. Petersburg Institute of Bioregulation and Gerontology/i, "")
    .replace(/[.…]+$/, "")
    .trim();
  if (/^(?:enriched|built|formulated|designed)\b/i.test(first)) return sentence(`${p.name} is ${toInlinePhrase(first)}`);
  if (/^(?:supports|contains|combines|provides)\b/i.test(first)) return sentence(`${p.name} ${toInlinePhrase(first)}`);
  if (/^(?:a|an|the)\s/i.test(first)) return sentence(`${p.name} is ${toInlinePhrase(first)}`);
  if (/^\w+'s\s/.test(first)) return sentence(`${p.name} is ${first}`);
  if (/\b(?:formula|complex|concentrate|protector|nutraceutical|shake|liquid|bioregulator)\b/i.test(first.split(/\s+(?:for|from|with|based|combining|designed|of)\s+/)[0]))
    return sentence(`${p.name} is ${article(toInlinePhrase(first))}`);
  return sentence(`${p.name}: ${first}`);
}

const LIMITATIONS: Record<string, string> = {
  chitomur: "This evidence comes from two Russian studies by the developers' institute that have not been independently replicated.",
  bonomarlot: "This was early animal research on a related preparation, and Bonomarlot has no published human trials.",
  gotratix: "This is laboratory research, and there are no published trials of Gotratix itself.",
  testoluten: "This is laboratory research on a related preparation, and Testoluten itself has no published human trials.",
  zhenoluten: "This is laboratory research on a related preparation, and Zhenoluten itself has no published human trials.",
  taxorest: "This is laboratory research on related preparations, and Taxorest itself has no published human trials.",
  cerluten: "This research used Cortexin, a related preparation, and Cerluten itself has no published human trials.",
  libidon: "This research used Prostatilen, a related preparation, and Libidon itself has no published human trials.",
  svetinorm: "This research used Ventvil, a related preparation, and Svetinorm itself has no published human trials.",
  ovagen: "Most published EDL research concerns kidney cells, and Ovagen itself has no published human trials.",
  suprefort: "Pancragen is a different, synthetic peptide, and Suprefort itself has no published human trials.",
  stamakort: "This was an injected preparation studied in rats, and Stamakort itself has no published human trials.",
  bonothyrk: "This is a general proposed mechanism; no published research has examined a parathyroid peptide complex or Bonothyrk itself.",
  glandokort: "This is a general proposed mechanism; no published research has examined an adrenal peptide complex on its own or Glandokort itself.",
  retisil: "That research is on individual ingredients, and the finished Retisil formula has not been tested in published trials.",
  digemax: "That research is on lactulose alone, and the finished Digemax formula has not been tested in published trials.",
};

/** One short closing line on what is not established. */
export function productLimitation(p: PeppyProduct, note?: string): string {
  if (p.id === "pinealon") return "Most of this evidence comes from laboratory research.";
  if (p.id === "thyreogen") return "Thyreogen itself hasn't been tested in published trials, and it is not a substitute for thyroid medicine.";
  if (p.id === "endoluten") return "Most of this research used injectable preparations, and Endoluten itself has no published human trials.";
  if (p.id === "vladonix") return "This research used injectable Thymalin and laboratory models rather than Vladonix itself.";
  if (p.id === "visoluten") return "Related human studies used injectable retinal preparations rather than Visoluten itself.";
  if (LIMITATIONS[p.id]) return LIMITATIONS[p.id];
  if (p.id === "prime-peptide-collagen") return "That research is on collagen in general rather than this finished formula.";
  if (p.id === "revilab-anti-age-serum-5") return "The finished serum has not been tested in published clinical trials.";
  if (p.id === "revilab-pro-elements") return "The finished formula itself has not been tested in published trials.";
  if (!note) {
    return isKhavinsonPeptide(productRecord(p))
      ? "This is a proposed mechanism, and this exact product has not been tested in published research."
      : "The finished formula itself has not been tested in published research.";
  }
  const first = sentenceChunks(note.replace(/\s+/g, " ").trim())[0] ?? note;
  if (/as a finished formula has no PubMed-indexed trials/.test(first)) return "The finished formula itself has not been tested in published trials.";
  if (/isn't indexed in PubMed/.test(first)) return "Most of this evidence comes from laboratory research rather than trials of the finished product.";
  if (/no published human trials; .*research is (?:in cells|cell and rat work)/.test(first)) return "Most of this evidence comes from laboratory research.";
  if (answerWordCount(first) <= 24) return first.replace("We found no PubMed-indexed human trials", "There are no published human trials");
  const clause = first.split(/;\s*/)[0].replace(/[.,]$/, "");
  if (answerWordCount(clause) >= 6) return sentence(clause);
  return "Its effects in people have not been established.";
}

/** Deeper material for the collapsed "Explore the science" section. */
export function productScience(
  p: PeppyProduct,
  record: CompareProductRecord,
  sources: readonly PeppySourceCard[],
  evidence: { lineage: string; productNote: string } | undefined,
  shown: string
): AnswerSection[] {
  const out: AnswerSection[] = [];
  const more = productFindings(record, sources, 3).filter(f => !shown.includes(f));
  if (more.length) out.push({ heading: "Further research", body: more.join(" ") });
  const tissue = KHAVINSON_TISSUE[p.id];
  const seq = record.ingredients.find(i => i.sequence)?.sequence;
  if (p.id === "pinealon" || (tissue && /cytogen/i.test(record.shortFamily))) {
    const why = tissue?.why ?? "Brain cells become more vulnerable to stress with age, which is why researchers study peptides associated with the brain.";
    out.push({
      heading: "Why researchers study it",
      body: `${why}${seq ? ` Its amino-acid sequence is known as ${seq}.` : ""} Synthetic bioregulators like this are called Cytogens.`,
    });
  } else if (tissue && /cytomax/i.test(record.shortFamily)) {
    out.push({
      heading: "How it's made",
      body: `${p.name} is a Cytomax, a natural complex of peptides extracted from the tissue of young animals. The idea behind it is that these peptides may act as signals to the tissue they came from.`,
    });
  }
  if (evidence) {
    if (!tissue && !shown.includes(evidence.lineage) && (conciseLineage(evidence.lineage) !== evidence.lineage || /^revilab-/.test(p.id)))
      out.push({ heading: "Composition", body: sentence(`${p.name} is ${evidence.lineage}`) });
    const note = evidence.productNote.replace(/\s*Note: EU web page prints[^.]*\.?/, "").trim();
    if (!shown.includes(note) && answerWordCount(note) >= 14) out.push({ heading: "Limits of the evidence", body: note });
  }
  return out;
}

export function ingredientAnswer(p: PeppyProduct, lineage?: string): string | null {
  if (lineage && /combining|providing/.test(lineage)) return sentence(`${p.name} is ${lineage}`);
  const list = p.ingredients.filter(i => i.trim());
  if (!list.length) return null;
  const text = `${p.name} contains ${list.join(", ")}.`;
  return isCompliantProductCopy(text) ? text : null;
}
