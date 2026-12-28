/**
 * Keeps research on individual peptides apart from commercial formulations.
 * A finished product is only said to contain a peptide sequence its documented composition
 * lists, and a study finding is only credited to a product that study actually examined.
 */
import { getProductFacts } from "../product-facts.js";
import { parseIngredientIdentity } from "../compare.js";
import { AA_COMPLEXES } from "./revilab.js";
import { stripCitationMarkers } from "./citations.js";
import { sentenceChunks } from "./text.js";
import type { PeppyProduct, PeppySourceCard } from "./types.js";

/** Named research peptides and the sequences they stand for. */
const PEPTIDES: Array<[string, RegExp]> = [
  ["EDR", /\b(?:EDR|Glu-Asp-Arg)\b/],
  ["AEDG", /\b(?:AEDG|Ala-Glu-Asp-Gly|[Ee]pi(?:t|th)alon)\b/],
  ["KED", /\b(?:KED|Lys-Glu-Asp)\b/],
  ["AED", /\b(?:AED|Ala-Glu-Asp)\b(?!-)/],
  ["EDL", /\b(?:EDL|Glu-Asp-Leu)\b/],
  ["EDG", /\b(?:EDG|Glu-Asp-Gly)\b/],
  ["EDP", /\b(?:EDP|Glu-Asp-Pro)\b/],
  ["AEDL", /\b(?:AEDL|Ala-Glu-Asp-Leu)\b/],
  ["KE", /\b(?:KE|Lys-Glu|[Vv]ilon)\b/],
  ["Epithalamin", /\b[Ee]pithalamine?\b/],
  ["Thymalin", /\b[Tt]hymalin\b/],
  ["Cortexin", /\b[Cc]ortexin\b/],
  ["Cortagen", /\b[Cc]ortagen\b/],
  ["KEDW", /\b(?:KEDW|Lys-Glu-Asp-Trp|[Pp]ancragen)\b/],
  ["Retinalamin", /\b[Rr]etinalamin\b/],
  ["AEDR", /\b(?:AEDR|Ala-Glu-Asp-Arg|[Cc]ardiogen)\b/],
  ["Livagen", /\b[Ll]ivagen\b/],
  ["KEDP", /\b(?:KEDP|Lys-Glu-Asp-Pro|[Pp]rostamax)\b/],
  ["KEDG", /\b(?:KEDG|Lys-Glu-Asp-Gly|[Tt]estagen)\b/],
];

/** Cytogens are the defined synthetic peptide itself. */
const CYTOGEN_SEQUENCE: Record<string, string> = {
  pinealon: "EDR",
  vesugen: "KED",
  cartalax: "AED",
  ovagen: "EDL",
  chonluten: "EDG",
  crystagen: "EDP",
};

type ProductRef = Pick<PeppyProduct, "id" | "name" | "ingredients">;

const AA_SEQUENCE = new Map(
  AA_COMPLEXES.flatMap(c => {
    const short = c.sequence.match(/\(([A-Z]{2,7})\)/)?.[1];
    return short ? [[c.code, short] as [string, string]] : [];
  })
);

export function documentedSequences(p: Pick<PeppyProduct, "id" | "ingredients">): Set<string> {
  const facts = getProductFacts(p.id);
  const list = [...(facts?.composition ?? []), ...p.ingredients, ...(facts?.pdp?.overview ?? [])];
  const out = new Set<string>();
  if (CYTOGEN_SEQUENCE[p.id]) out.add(CYTOGEN_SEQUENCE[p.id]);
  for (const raw of list) {
    for (const code of raw.match(/\b(?:AA|AC)-\d+\b/g) ?? []) {
      const seq = parseIngredientIdentity(code).sequence ?? AA_SEQUENCE.get(code);
      if (seq) out.add(seq);
    }
  }
  return out;
}

function peptidesIn(text: string): string[] {
  return PEPTIDES.filter(([, re]) => re.test(text)).map(([k]) => k);
}

const escape = (s: string) => s.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");
const nameRe = (name: string) => new RegExp("(?:^|[^\\w])" + escape(name) + "(?![\\w])", "i");

const CONTAINS =
  /\b(?:contains?|containing|includes?|including|in which|made (?:of|from|with)|consists? of|composed of|built around|based on|identified|detected|found|isolated|present|inside|within|same as|equivalent to|identical to|another name for|form of|version of|source of|delivers?|provides?)\b|\bwith (?:the )?(?:[A-Z]{2,4}|[Ee]pi)/i;
const DISTINGUISHED =
  /\b(?:related|rather than|instead of|unlike|distinct from|different from|differs? from|not (?:the same|established|confirmed|shown|known|identified|detected|been)|isn't|is not|hasn't|has not|haven't|have not|no evidence|whether|uncertain|unclear|separate|counterpart|same tradition|not (?:in|on|of)|compared (?:with|to)|versus|vs\.?|whereas|while)\b/i;

/** True when a statement puts an undocumented peptide inside a commercial product. */
export function misattributesPeptide(text: string, product: Pick<PeppyProduct, "id" | "ingredients">): boolean {
  const found = peptidesIn(text);
  if (!found.length) return false;
  const known = documentedSequences(product);
  if (found.every(k => known.has(k))) return false;
  if (DISTINGUISHED.test(text)) return false;
  return CONTAINS.test(text);
}

const FINDING_VERB =
  "reduc\\w*|increas\\w*|improv\\w*|restor\\w*|limit\\w*|activat\\w*|stimulat\\w*|regulat\\w*|modulat\\w*|influenc\\w*|alter\\w*|chang\\w*|bind\\w*|binds|enter\\w*|penetrat\\w*|inhibit\\w*|suppress\\w*|enhanc\\w*|protect\\w*|promot\\w*|induc\\w*|lower\\w*|rais\\w*|normali[sz]\\w*|affect\\w*|acts? on|works? by|boost\\w*";
const MECHANISM_OBJECT =
  /\b(?:genes?|gene expression|dna|chromatin|epigenetic\w*|telomer\w*|melatonin|oxidative|free radicals?|neurons?|cells?|cellular|protein synthesis|proliferat\w*|differentiat\w*|mitochondri\w*|receptors?|enzymes?|inflamm\w*|collagen (?:production|synthesis)|serotonin|cortisol|markers?|fibroblasts?)\b/i;
const HEDGED_PURPOSE =
  /\b(?:formulated|designed|developed|intended|positioned|described|proposed|the idea|believed|marketed|not (?:been )?(?:established|shown|tested|studied|demonstrated)|hasn't|has not|haven't|no (?:published|direct|human)|isn't established|unknown|whether|manufacturer)\b/i;

function studyNames(source: PeppySourceCard, product: Pick<PeppyProduct, "id" | "name">): boolean {
  const text = source.title + " " + source.finding;
  if (nameRe(product.name).test(text)) return true;
  const seq = CYTOGEN_SEQUENCE[product.id];
  return !!seq && peptidesIn(text).includes(seq);
}

/**
 * A research finding or molecular mechanism credited to a commercial formulation that no
 * cited study examined. Statements that name the studied peptide separately pass.
 */
export function misattributesFinding(sentence: string, product: ProductRef, sources: readonly PeppySourceCard[]): boolean {
  const text = stripCitationMarkers(sentence).replace(/[’‘]/g, "'");
  if (sources.some(s => studyNames(s, product))) return false;
  if (CYTOGEN_SEQUENCE[product.id] && sources.length === 0) return false;
  if (HEDGED_PURPOSE.test(text) || DISTINGUISHED.test(text)) return false;
  if (!MECHANISM_OBJECT.test(text)) return false;
  const name = escape(product.name);
  const subject = new RegExp(
    "\\b" + name + "\\s+(?:(?:itself|also|may|might|can|could|has been shown to|was shown to|is shown to|helps?|appears to|seems to|is thought to|directly)\\s+)*(?:" + FINDING_VERB + ")\\b",
    "i"
  );
  const credited = new RegExp(
    "\\b(?:" + name + "\\s+(?:has|have|was|were|is)\\s+(?:been\\s+)?(?:studied|shown|found|investigated|tested|observed|reported)|(?:effects?|action|mechanism|activity) of " + name + "|" + name + "'s (?:effects?|action|mechanism|activity))\\b",
    "i"
  );
  return subject.test(text) || credited.test(text);
}

const PRONOUN = /^(?:It|Its|This (?:product|formula|formulation|complex|supplement)|The (?:product|formula|formulation|complex))\b/;

/** Removes sentences that attribute an undocumented peptide or an unstudied finding to a product. */
export function withoutMisattribution(
  text: string,
  products: readonly ProductRef[],
  sources: readonly (PeppySourceCard | undefined)[]
): { text: string; removed: number } {
  if (!products.length) return { text, removed: 0 };
  let removed = 0;
  let focus: ProductRef | null = null;
  const out = text
    .split(/\n{2,}/)
    .map(para =>
      para
        .split("\n")
        .map(line =>
          sentenceChunks(line)
            .filter(sentence => {
              const named = products.filter(p => nameRe(p.name).test(sentence));
              const trimmed = sentence.trim();
              const pronoun = named.length === 0 && !!focus && PRONOUN.test(trimmed);
              const subjects: ProductRef[] = named.length ? named : pronoun && focus ? [focus] : [];
              if (named.length === 1) focus = named[0];
              else if (named.length > 1 || (!pronoun && peptidesIn(trimmed).length)) focus = null;
              const cited = Array.from(sentence.matchAll(/\[(\d+)\]/g))
                .map(m => sources[Number(m[1]) - 1])
                .filter((s): s is PeppySourceCard => !!s);
              for (const p of subjects) {
                const probe = pronoun ? trimmed.replace(PRONOUN, m => (m === "Its" ? p.name + "'s" : p.name)) : sentence;
                if (misattributesPeptide(probe, p) || misattributesFinding(probe, p, cited)) {
                  removed++;
                  return false;
                }
              }
              return true;
            })
            .join(" ")
        )
        .filter(l => l.trim())
        .join("\n")
    )
    .filter(p => p.trim())
    .join("\n\n");
  return { text: removed ? out : text, removed };
}

/** Card copy describes what a product is, never an undocumented peptide or a clinical effect. */
const CARD_EFFICACY =
  /\b(?:clinically|effective|efficacy|proven|improv(?:es|ed)|boost(?:s|ed)|reduc(?:es|ed)|increas(?:es|ed)|reliev(?:es|ed)|enhanc(?:es|ed)|stimulat(?:es|ed)|activat(?:es|ed)|regulat(?:es|ed)|modulat(?:es|ed)|slows? (?:down )?ag(?:e)?ing|gene expression|dna|chromatin|identified|detected|shown to|studied in (?:humans|people))\b/i;

export function isSoundCardCopy(why: string, product: ProductRef): boolean {
  if (CARD_EFFICACY.test(why) || /\b(?:research discussed|question|discussed (?:above|here))\b/i.test(why)) return false;
  const known = documentedSequences(product);
  return peptidesIn(why).every(k => known.has(k)) || /\banalog(?:ue)? of\b|\brelated to\b/i.test(why);
}
