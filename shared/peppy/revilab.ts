/**
 * Revilab line knowledge for Pepita: the AA-1..AA-17 peptide-complex glossary, line-level
 * answers (what Revilab is, ML vs SL, women's/men's formulas, vegan / animal origin) and
 * per-product dietary notes.
 *
 * Source: Research Director's verified Revilab pack (December 17, 2026). Writing rules:
 *  - Structure/function, cosmetic and educational framing only; no disease claims.
 *  - Evidence is single-ingredient or peptide-class work; no finished Revilab product has a
 *    PubMed-indexed study.
 *  - Unconfirmed label conflicts are stated as unconfirmed, never resolved by guessing.
 *  - No third-party store names or links.
 */

export interface AaComplex {
  code: string;
  /** Manufacturer tissue association, as printed on the Revilab specs. */
  tissue: string;
  sequence: string;
  length: string;
  aminoAcids: string;
  related: string;
  skus: string[];
  sourceIds: string[];
  /** Unconfirmed label conflicts or literature caveats, stated honestly. */
  note?: string;
}

export const AA_COMPLEXES: AaComplex[] = [
  {
    code: "AA-1",
    tissue: "pineal gland",
    sequence: "Ala-Glu-Asp-Gly (AEDG)",
    length: "tetrapeptide, 4 amino acids",
    aminoAcids: "alanine, glutamic acid, aspartic acid and glycine",
    related:
      "the same sequence as synthetic Epitalon; AEDG was identified inside the natural pineal polypeptide complex used in Endoluten (PMID 29124531)",
    skus: ["Revilab ML 01", "Revilab ML 04", "Revilab ML 07", "Revilab ML 08", "Revilab SL 03", "Revilab SL 09", "Revilab SL 10", "Revilab Evolution Anti-A.G.E. Serum №5"],
    sourceIds: ["pmid:29124531", "pmid:34834147"],
    note: "Unconfirmed label conflict: the ML 01, ML 04, ML 07 and ML 08 specs list AA-1 as Ala-Glu-Asp-Gly, but the SL 03 and SL 10 specs print lysine instead of glycine. That looks like a copy typo, but it hasn't been confirmed on the physical SL 03 and SL 10 cartons. One SL 09 ingredient listing also leaves AA-1 out, while other manufacturer listings include it.",
  },
  {
    code: "AA-2",
    tissue: "thymus (T-cell immune)",
    sequence: "Glu-Asp-Pro (EDP)",
    length: "tripeptide, 3 amino acids",
    aminoAcids: "glutamic acid, aspartic acid and proline",
    related: "the same sequence as Crystagen (AC-6); the natural thymus extract is Vladonix (A-6)",
    skus: ["Revilab ML 02", "Revilab ML 05", "Revilab SL 03", "Revilab SL 08"],
    sourceIds: ["pmid:35408963", "pmid:28976144"],
  },
  {
    code: "AA-3",
    tissue: "B-cell immune",
    sequence: "Lys-Glu (KE)",
    length: "dipeptide, 2 amino acids",
    aminoAcids: "lysine and glutamic acid",
    related: "the same sequence as synthetic Vilon",
    skus: ["Revilab ML 01", "Revilab ML 02", "Revilab ML 09", "Revilab SL 03", "Revilab SL 04", "Revilab SL 06", "Revilab SL 07"],
    sourceIds: ["pmid:15085253", "pmid:35408963"],
    note: "Two unconfirmed points: the SL 07 spec prints AA-3 as Glu-Asp-Pro (the AA-2 sequence), while six other Revilab specs list Lys-Glu, so the SL 07 carton needs checking. And AA-6 (retina) is also listed as Lys-Glu; the manufacturer hasn't published whether the two raw materials differ.",
  },
  {
    code: "AA-4",
    tissue: "bone marrow",
    sequence: "Ser-Ala-Glu-Glu-Lys-Glu-Ala (SAEEKEA)",
    length: "heptapeptide, 7 amino acids",
    aminoAcids: "serine, alanine, glutamic acid, glutamic acid, lysine, glutamic acid and alanine",
    related: "a different chemical form from Bonomarlot (A-20), the natural bone-marrow extract; the two aren't shown to be equivalent",
    skus: ["Revilab ML 02", "Revilab SL 07"],
    sourceIds: [],
    note: "No PubMed-indexed studies were found for this sequence.",
  },
  {
    code: "AA-5",
    tissue: "brain and nervous system",
    sequence: "Glu-Asp-Arg (EDR)",
    length: "tripeptide, 3 amino acids",
    aminoAcids: "glutamic acid, aspartic acid and arginine",
    related: "the same sequence as Pinealon (AC-5); the natural brain extract is Cerluten (A-5)",
    skus: ["Revilab ML 03", "Revilab SL 02"],
    sourceIds: ["pmid:21978084", "pmid:39518916"],
  },
  {
    code: "AA-6",
    tissue: "retina",
    sequence: "Lys-Glu (KE)",
    length: "dipeptide, 2 amino acids",
    aminoAcids: "lysine and glutamic acid",
    related: "the natural eye-tissue extract is Visoluten (A-11)",
    skus: ["Revilab ML 03", "Revilab SL 02"],
    sourceIds: ["pmid:30859383", "pmid:34834147"],
    note: "AA-6 (retina) and AA-3 (B-cell immune) are both listed as Lys-Glu. The manufacturer hasn't published whether the two raw materials differ, so they shouldn't be described as proven distinct or as interchangeable. Note that the heart-muscle complex is AA-8, not AA-6.",
  },
  {
    code: "AA-7",
    tissue: "vascular wall (blood vessels)",
    sequence: "Lys-Glu-Asp (KED)",
    length: "tripeptide, 3 amino acids",
    aminoAcids: "lysine, glutamic acid and aspartic acid",
    related: "the same sequence as Vesugen (AC-2); the natural vessel extract is Ventfort (A-3)",
    skus: ["Revilab ML 03", "Revilab ML 04", "Revilab ML 07", "Revilab ML 08", "Revilab ML 09", "Revilab SL 01", "Revilab SL 02", "Revilab SL 07", "Revilab SL 08", "Revilab SL 10"],
    sourceIds: ["pmid:36611900", "pmid:32399807"],
  },
  {
    code: "AA-8",
    tissue: "heart muscle",
    sequence: "Ala-Glu-Asp-Arg (AEDR)",
    length: "tetrapeptide, 4 amino acids",
    aminoAcids: "alanine, glutamic acid, aspartic acid and arginine",
    related: "the same sequence as synthetic Cardiogen; the natural heart-muscle extract is Chelohart (A-14)",
    skus: ["Revilab ML 04", "Revilab SL 01"],
    sourceIds: ["pmid:20210190", "pmid:36611900"],
  },
  {
    code: "AA-9",
    tissue: "cartilage",
    sequence: "Ala-Glu-Asp (AED)",
    length: "tripeptide, 3 amino acids",
    aminoAcids: "alanine, glutamic acid and aspartic acid",
    related: "the same sequence as Cartalax (AC-4); the natural cartilage extract is Sigumir (A-4)",
    skus: ["Revilab ML 08", "Revilab ML 09", "Revilab SL 04"],
    sourceIds: ["pmid:32399807", "pmid:18306703"],
  },
  {
    code: "AA-10",
    tissue: "liver",
    sequence: "Glu-Asp-Leu (EDL)",
    length: "tripeptide, 3 amino acids",
    aminoAcids: "glutamic acid, aspartic acid and leucine",
    related: "the same sequence as Ovagen (AC-3); the natural liver extract is Svetinorm (A-7)",
    skus: ["Revilab ML 01", "Revilab ML 02", "Revilab ML 06", "Revilab SL 05"],
    sourceIds: ["pmid:26515176", "pmid:34834147"],
  },
  {
    code: "AA-11",
    tissue: "pancreas",
    sequence: "Lys-Glu-Asp-Trp (KEDW)",
    length: "tetrapeptide, 4 amino acids",
    aminoAcids: "lysine, glutamic acid, aspartic acid and tryptophan",
    related: "the same sequence as synthetic Pancragen; the natural pancreas extract is Suprefort (A-1)",
    skus: ["Revilab ML 06", "Revilab SL 05"],
    sourceIds: ["pmid:27909961", "pmid:34834147"],
  },
  {
    code: "AA-12",
    tissue: "testes",
    sequence: "Lys-Glu-Asp-Gly (KEDG)",
    length: "tetrapeptide, 4 amino acids",
    aminoAcids: "lysine, glutamic acid, aspartic acid and glycine",
    related: "the same sequence as synthetic Testagen; the natural testicular extract is Testoluten (A-13)",
    skus: ["Revilab ML 07", "Revilab SL 09"],
    sourceIds: ["pmid:19024016", "pmid:34834147"],
  },
  {
    code: "AA-13",
    tissue: "urinary bladder",
    sequence: "Glu-Asp (ED)",
    length: "dipeptide, 2 amino acids",
    aminoAcids: "glutamic acid and aspartic acid",
    related: "the natural bladder extract is Chitomur (A-12)",
    skus: ["Revilab ML 07", "Revilab ML 08", "Revilab SL 08", "Revilab SL 09", "Revilab SL 10"],
    sourceIds: ["pmid:34834147", "pmid:36979488"],
    note: "Little published research looks at this dipeptide specifically; it appears mainly in general reviews of ultrashort-peptide transport.",
  },
  {
    code: "AA-14",
    tissue: "bronchi",
    sequence: "Ala-Glu-Asp-Leu (AEDL)",
    length: "tetrapeptide, 4 amino acids",
    aminoAcids: "alanine, glutamic acid, aspartic acid and leucine",
    related: "related to Bronchogen; the natural bronchial extract is Taxorest (A-19)",
    skus: ["Revilab ML 05", "Revilab SL 06"],
    sourceIds: ["pmid:21240358", "pmid:22808515"],
    note: "One published paper writes the Bronchogen sequence as Ala-Asp-Glu-Leu, while the Revilab specs print Ala-Glu-Asp-Leu.",
  },
  {
    code: "AA-15",
    tissue: "lungs and stomach wall",
    sequence: "Glu-Asp-Gly (EDG)",
    length: "tripeptide, 3 amino acids",
    aminoAcids: "glutamic acid, aspartic acid and glycine",
    related: "the same sequence as Chonluten (AC-7); the natural gastric-mucosa extract is Stamakort (A-10)",
    skus: ["Revilab ML 05", "Revilab ML 06", "Revilab SL 05", "Revilab SL 06"],
    sourceIds: ["pmid:22803085", "pmid:35408963"],
  },
  {
    code: "AA-16",
    tissue: "prostate",
    sequence: "Lys-Glu-Asp-Pro (KEDP)",
    length: "tetrapeptide, 4 amino acids",
    aminoAcids: "lysine, glutamic acid, aspartic acid and proline",
    related: "the same sequence as synthetic Prostamax; the natural prostate extract is Libidon (A-16)",
    skus: ["Revilab SL 09"],
    sourceIds: ["pmid:15085253", "pmid:36979488"],
  },
  {
    code: "AA-17",
    tissue: "muscles",
    sequence: "beta-alanyl-L-histidine (L-carnosine)",
    length: "dipeptide, 2 amino acids",
    aminoAcids: "beta-alanine and L-histidine",
    related: "carnosine itself; a different chemical form from Gotratix (A-18), the natural muscle-tissue extract",
    skus: ["Revilab SL 04", "Revilab Anti-A.G.E."],
    sourceIds: ["pmid:39153379"],
    note: "SL 04 calls AA-17 a \"muscle peptide complex\" and Anti-A.G.E. calls it carnosine; the manufacturer specs confirm both are the same dipeptide, carnosine.",
  },
];

export const AA_BY_NUMBER = new Map(AA_COMPLEXES.map(a => [Number(a.code.slice(3)), a]));

/** AA codes named in a message ("AA-1", "AA 07", "aa17"). */
export function aaCodesIn(message: string): AaComplex[] {
  const out: AaComplex[] = [];
  const re = /\baa[\s-]?0?(\d{1,2})\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(message)) !== null) {
    const a = AA_BY_NUMBER.get(Number(m[1]));
    if (a && !out.includes(a)) out.push(a);
  }
  return out;
}

export function aaLine(a: AaComplex): string {
  return `${a.code}: ${a.tissue}, ${a.sequence}`;
}

export function aaDetail(a: AaComplex): string {
  const evidence = a.sourceIds.length
    ? "Published research on this sequence is mainly cell and animal work on the peptide itself, not on a finished Revilab product."
    : "No PubMed-indexed studies were found for this sequence.";
  return [
    `${a.code} is the Revilab peptide complex associated with the ${a.tissue}. It is ${a.sequence}, a ${a.length} made of ${a.aminoAcids}, and it is a synthesized short peptide, not an animal-tissue extract.`,
    `Related preparations: ${a.related}.`,
    `In our catalog it is listed in: ${a.skus.join(", ")}.`,
    evidence,
    a.note ?? "",
  ]
    .filter(Boolean)
    .join(" ");
}

export const AA_GLOSSARY_LIST = AA_COMPLEXES.map(a => `- ${aaLine(a)}`).join("\n");

export const AA_CONFLICTS_NOTE =
  "Most codes are confirmed across the manufacturer specs, but a few label conflicts are still unconfirmed: SL 03 and SL 10 print lysine instead of glycine for AA-1; SL 07 prints AA-3 as Glu-Asp-Pro instead of Lys-Glu; and AA-3 and AA-6 are both listed as Lys-Glu without a published explanation of any difference. These need checking on the physical cartons.";

/** Dietary / origin notes per Revilab product, from the verified pack. */
export const REVILAB_DIETARY: Record<string, string> = {
  ...Object.fromEntries(
    ["01", "02", "03", "04", "05", "06", "07", "08"].map(n => [
      `revilab-ml-${n}`,
      "Its AA peptides are synthesized, not animal-tissue extracts, but the capsule contains lactose (from milk) and omega-3 fatty acids (labelled as from fish oil on several ML formulas), so it isn't vegan. Current EU specs use a plant-based HPMC capsule shell, but some older batches used gelatin.",
    ])
  ),
  "revilab-ml-09":
    "Its AA peptides are synthesized, not animal-tissue extracts, but the capsule contains lactose (from milk), omega-3 fatty acids labelled as from fish oil, and chondroitin sulfate, whose animal source isn't stated on the label, so it isn't vegan. Current EU specs use a plant-based HPMC capsule shell, but some older batches used gelatin.",
  ...Object.fromEntries(
    ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10"].map(n => [
      `revilab-sl-${n}`,
      "Its AA peptides are synthesized, not animal-tissue extracts, and the drops contain no gelatin, lactose or fish oil. They do contain bee propolis, so they aren't vegan.",
    ])
  ),
  "revilab-anti-age":
    "Its carnosine (AA-17) is a synthesized dipeptide, but the capsule has a gelatin shell and contains lactose (from milk), so it isn't vegan.",
  "revilab-pro-elements":
    "It contains no peptides, gelatin, lactose or animal-tissue extracts. Its vitamin D3 (cholecalciferol) isn't certified vegan, though, as D3 is typically made from lanolin (sheep's wool).",
  "revilab-anti-age-serum-5":
    "It is a topical cosmetic serum with synthesized AA-1 and plant-based oils and extracts, including sweet almond oil (a tree-nut allergen). A formal vegan certification hasn't been confirmed without the full ingredient list on the box.",
};

export const DIETARY_QUESTION =
  /\b(vegan|vegetarian|animal[- ]?(?:derived|based|origin|tissue|products?|ingredients?|sources?)|from animals?|gelatin|gelatine|lactose|dairy|fish oil|propolis)\b/i;
