/**
 * Claim-specific research citations for Pepita.
 *
 * A citation is a single numbered marker placed right after one scientific statement and
 * points at exactly one verified study. Legacy grouped markers ([[phrase|1,2]], [1, 2],
 * [1][2]) are reduced to the most directly relevant study, or split across the separate
 * statements they support. Markers that no study actually supports are dropped.
 */
import { protectAbbreviations, protectQuotes, restoreAbbreviations } from "./text.js";
import type { PeppySourceCard, ResearchSource, StudyType } from "./types.js";

export type CitationSource = Pick<ResearchSource, "id" | "title" | "url" | "studyType"> &
  Partial<Pick<ResearchSource, "finding" | "limitation" | "origin" | "kind" | "pmid">>;

const LEGACY_LINK = /\[\[([^|\]]+)\|\s*(\d+(?:\s*,\s*\d+)*)\s*\]\]/g;
const MARKER_GROUP = /\s*\[\d+(?:\s*,\s*\d+)*\](?:\s*\[\d+(?:\s*,\s*\d+)*\])*/g;
const ANY_MARKER = /\[\[[^|\]]+\|\s*\d|\[\d+(?:\s*,\s*\d+)*\]/;

export function hasCitationMarkers(text: string): boolean {
  return ANY_MARKER.test(text);
}

/** Removes every citation marker, keeping the cited wording. */
export function stripCitationMarkers(text: string): string {
  if (!text || !text.includes("[")) return text;
  return text
    .replace(LEGACY_LINK, "$1")
    .replace(MARKER_GROUP, "")
    .replace(/\[\[([^|\]]*)(?:\|[^\]]*)?\]?$/, "$1");
}

const VERIFIED_HOSTS = new Set([
  "pubmed.ncbi.nlm.nih.gov",
  "pmc.ncbi.nlm.nih.gov",
  "www.ncbi.nlm.nih.gov",
  "doi.org",
  "www.doi.org",
  "ods.od.nih.gov",
  "www.fda.gov",
  "www.nccih.nih.gov",
  "medlineplus.gov",
  "www.nei.nih.gov",
  "www.niams.nih.gov",
  "clinicaltrials.gov",
]);

/** Only real, summarised studies from authoritative hosts may back an inline citation. */
export function isVerifiedCitationSource(source: CitationSource | undefined | null): source is CitationSource {
  if (!source || !source.id || !source.title?.trim() || !source.finding?.trim()) return false;
  if (/hasn't summarised this paper|has not summarised/i.test(source.finding)) return false;
  if (source.origin && source.origin !== "curated" && source.origin !== "pubmed-live") return false;
  try {
    const url = new URL(source.url);
    return url.protocol === "https:" && VERIFIED_HOSTS.has(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

// ── Concept matching ─────────────────────────────────────────────────────────

/** Named peptides and ingredients. Aliases collapse to one key. */
const ENTITIES: Array<[string, string, RegExp]> = [
  ["edr", "EDR", /\b(?:edr|pinealon|glu-asp-arg)\b/i],
  ["aedg", "AEDG", /\b(?:aedg|epitalon|epithalon|ala-glu-asp-gly)\b/i],
  ["ked", "KED", /\b(?:ked|vesugen)\b/i],
  ["aed", "AED", /\b(?:aed|cartalax)\b/i],
  ["edl", "EDL", /\b(?:edl|ovagen)\b/i],
  ["edg", "EDG", /\b(?:edg|chonluten)\b/i],
  ["edp", "EDP", /\b(?:edp|crystagen)\b/i],
  ["ke", "KE", /\b(?:KE|vilon|Vilon)\b/],
  ["epithalamin", "Epithalamin", /\bepithalamine?\b/i],
  ["thymalin", "Thymalin", /\bthymalin\b/i],
  ["cortexin", "Cortexin", /\bcortexin\b/i],
  ["cortagen", "Cortagen", /\bcortagen\b/i],
  ["pineamin", "Pineamin", /\bpineamin\b/i],
  ["pancragen", "Pancragen", /\bpancragen\b/i],
  ["retinalamin", "Retinalamin", /\bretinalamin\b/i],
  ["lutein", "lutein", /\blutein|zeaxanthin\b/i],
  ["omega3", "omega-3", /\bomega-?3|fish oil\b/i],
  ["astaxanthin", "astaxanthin", /\bastaxanthin\b/i],
  ["choline", "choline", /\bcholine\b/i],
  ["collagen", "collagen", /\bcollagen\b/i],
  ["glucosamine", "glucosamine", /\bglucosamine\b/i],
  ["chondroitin", "chondroitin", /\bchondroitin\b/i],
  ["ginseng", "ginseng", /\bginseng\b/i],
  ["iron", "iron", /\b(?:iron|ferritin)\b/i],
  ["coq10", "coenzyme Q10", /\b(?:coq10|coenzyme q10)\b/i],
  ["glycine", "glycine", /\bglycine\b/i],
  ["taxifolin", "taxifolin", /\b(?:taxifolin|dihydroquercetin)\b/i],
  ["licorice", "licorice", /\b(?:licorice|liquorice)\b/i],
  ["resveratrol", "resveratrol", /\bresveratrol\b/i],
  ["magnesium", "magnesium", /\bmagnesium\b/i],
  ["vitamin-d", "vitamin D", /\bvitamin d\b/i],
];

/** Biological topics, each with a readable label used in the relevance line. */
const TOPICS: Array<[string, string, RegExp]> = [
  ["gene", "gene expression", /\bgene(?:s|tic)?\b|\btranscri|\bepigenetic/i],
  ["dna", "DNA interactions", /\bdna\b|\bchromatin\b/i],
  ["nuclei", "entry into cell nuclei", /\bnucle(?:us|i|ar)\b/i],
  ["oxidative", "oxidative stress", /\boxidative\b|\bfree radicals?\b|\bantioxidant/i],
  ["neuron", "neurons", /\bneuron|\bneuroprotect|\bnerve cells?\b|\bbrain[- ]cells?\b/i],
  ["aging", "age-related changes", /\bage-related\b|\bag(?:e)?ing\b|\bsenescen|\bgeroprotect/i],
  ["melatonin", "melatonin", /\bmelatonin\b/i],
  ["cortisol", "cortisol", /\bcortisol\b/i],
  ["pineal", "the pineal gland", /\bpineal\b/i],
  ["telomere", "telomerase activity", /\btelomer/i],
  ["mass-spec", "peptide identification by mass spectrometry", /\bmass spectrometr/i],
  ["serotonin", "serotonin", /\bserotonin\b/i],
  ["retina", "retinal function", /\bretin|\bmacular\b|\bvision\b/i],
  ["vascular", "vascular cells", /\bvascular\b|\bvessels?\b|\bendotheli|\bmicrovessel|\bcardiovascular\b|\bblood flow\b/i],
  ["inflammation", "inflammation", /\binflamm/i],
  ["immune", "immune cells", /\bimmune\b|\bthym(?:us|ic)\b|\bt-cells?\b|\bhematopoietic\b/i],
  ["stem", "stem cells", /\bstem cells?\b/i],
  ["differentiation", "cell differentiation", /\bdifferentiat/i],
  ["proliferation", "cell renewal", /\bproliferat|\bcell[- ]renewal\b|\brenewal markers?\b/i],
  ["cartilage", "cartilage", /\bcartilage\b|\bchondro/i],
  ["bone", "bone tissue", /\bbone\b(?![- ]marrow)|\bosteo(?!arthritis)/i],
  ["kidney", "kidney function", /\bkidney|\brenal\b/i],
  ["liver", "the liver", /\bliver\b|\bhepat/i],
  ["pancreas", "the pancreas", /\bpancrea/i],
  ["glucose", "glucose metabolism", /\bglucose\b|\binsulin\b|\bblood sugar\b/i],
  ["thyroid", "thyroid function", /\bthyroid\b/i],
  ["skin", "skin", /\bskin\b(?! cells)|\bcosmetic/i],
  ["sleep", "sleep", /\bsleep\b|\binsomnia\b|\bcircadian\b/i],
  ["fatigue", "fatigue", /\bfatigue\b|\btiredness\b/i],
  ["transport", "peptide transport into cells", /\b(?:pot|lat|pept1|pept2)\b|\btransport|\bcarried into cells\b|\babsorbed\b|\babsorption\b/i],
  ["protein", "protein synthesis", /\bprotein synthesis\b/i],
  ["mitochondria", "mitochondrial function", /\bmitochondri|\bcellular energy\b/i],
  ["fibroblast", "fibroblasts", /\bfibroblast/i],
  ["modelling", "computer modelling", /\bcomputer[- ]model|\bmolecular docking\b/i],
  ["hydration", "skin hydration", /\bhydration\b|\belasticity\b/i],
  ["joint", "joint symptoms", /\bjoints?\b|\barthritis\b|\bosteoarthritis\b/i],
  ["muscle", "muscle", /\bmuscle/i],
  ["stomach", "the stomach", /\bstomach\b|\bgastric\b/i],
  ["fda", "FDA regulation", /\bfda\b/i],
  ["interaction", "interactions with medicines", /\binteract(?:s|ion|ions)? with\b|\bwarfarin\b|\bblood thinners?\b/i],
];

/** Broad context words that rarely identify one study on their own. */
const BROAD_TOPICS = new Set(["aging", "pineal", "skin", "sleep", "vascular", "neuron", "immune", "joint", "muscle"]);

const STOP = new Set(
  "the and for with that this these those from into onto over under about after before while where which what when their there they them have has had were was are is been being also than then such some most more less very only other others each both between within without across through during among upon its it's can could may might would should will does did done not but our your you who whom whose how why whether because since although though however instead rather using used use uses study studies studied research researchers researcher reviewed review reviews reported report reports found finding findings showed shown shows show suggest suggests suggested suggesting proposed proposes proposing propose examined examines examine investigated investigates investigate explored explores explore looked looks looking work works worked peptide peptides short regulatory bioregulator bioregulators bioregulation cell cells cellular model models laboratory lab effect effects activity level levels group groups people human humans animal animals trial trials clinical evidence limited small several including include included related associated mainly primarily mostly mainly product products formulation formulations formula complex complexes preparation preparations ingredient ingredients support supports supported supporting role roles function functions normal naturally natural synthetic synthesized defined extract extracts tissue tissues organ specific body system systems one two three four five first new early later long term based like often usually generally typically known called described describes describe discussed discusses discuss covered covers covering summary summarises summarizes summarise summarize overview analysis data results result outcome outcomes observed observation observations changes change changed increased increase increases reduced reduce reduces lowered lower raised raise improved improve improves limited limit limits".split(" ")
);

function stem(word: string): string {
  return word
    .replace(/ageing/g, "aging")
    .replace(/is(e|ed|es|ing|ation)$/, "iz$1")
    .replace(/(?:ations?|ments?|ings?|ies|ied|ed|es|s|ly)$/, "")
    .slice(0, 8);
}

function words(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().match(/[a-z][a-z0-9-]{3,}/g) ?? []) {
    for (const part of raw.split("-")) {
      if (part.length < 4 || STOP.has(part)) continue;
      const s = stem(part);
      if (s.length >= 4) out.add(s);
    }
  }
  return out;
}

function keysOf(text: string, table: Array<[string, string, RegExp]>): Set<string> {
  const out = new Set<string>();
  for (const [key, , re] of table) if (re.test(text)) out.add(key);
  return out;
}

interface Profile {
  entities: Set<string>;
  topics: Set<string>;
  words: Set<string>;
  title: string;
}

const profileCache = new WeakMap<object, Profile>();
function profileOf(source: CitationSource): Profile {
  const cached = profileCache.get(source);
  if (cached) return cached;
  const text = `${source.title} ${source.finding ?? ""}`;
  const profile = {
    entities: keysOf(text, ENTITIES),
    topics: keysOf(text, TOPICS),
    words: words(text),
    title: source.title.replace(/^\[|\]\.?$|\.$/g, "").toLowerCase().trim(),
  };
  profileCache.set(source, profile);
  return profile;
}

const HUMAN_TYPES = new Set<StudyType>(["rct", "clinical", "observational", "systematic-review"]);
const PRECLINICAL_TYPES = new Set<StudyType>(["in-vitro", "animal"]);

const ABSENCE =
  /\b(?:no|not|never|without|lacks?|missing|unestablished|unknown)\b[^.]*\b(?:trials?|studies|study|research|evidence|established|shown|tested|proven|evaluated)\b|\b(?:do(?:es)? not|don't|doesn't|cannot|can't|hasn't|haven't|isn't|aren't)\s+(?:establish|show|prove|been)|\b(?:remains?|is|are)\s+(?:limited|unestablished|unknown|missing|unclear)\b|\bnobody can say\b|\bneither\b[^.]*\bestablished\b/i;

const COMPOSITION =
  /\b(?:contains?|provides?|is a|is an|are a|combines?|pairs?|comes in|sold|capsules?|per serving|price|costs?|\$\d|label)\b/i;

const RESEARCH_CUE =
  /\b(?:research|researchers?|stud(?:y|ies|ied)|investigat\w*|examin\w*|explor\w*|observ\w*|report\w*|review\w*|trial\w*|found|shown|showed|detected|measured|tested|model\w*|culture\w*|in vitro|in-vitro|rats?|mice|monkeys?|rodents?|cells?|neurons?|gene|dna|mechanism\w*|express\w*|regulat\w*|signal\w*|synthes\w*|metabol\w*|pathway\w*|activity|markers?|levels?|rhythm|stress|spectrometr\w*)\b/i;

const HUMAN_OUTCOME =
  /\b(?:in (?:people|humans|patients|adults|older adults|women|men)|clinical(?:ly)? (?:improv|benefit|outcome|effect)|patients)\b/i;

export interface CitationMatch {
  score: number;
  entities: string[];
  topics: string[];
  titleQuoted: boolean;
  overlap?: number;
}

/** How directly a study's verified title and finding support one statement. */
export function scoreCitation(claim: string, source: CitationSource): CitationMatch {
  const none: CitationMatch = { score: 0, entities: [], topics: [], titleQuoted: false };
  if (!isVerifiedCitationSource(source)) return none;
  const text = stripCitationMarkers(claim).replace(/\*\*/g, "");
  if (text.trim().length < 12) return none;
  const profile = profileOf(source);
  const lower = text.toLowerCase();
  const titleQuoted = profile.title.length > 18 && lower.includes(profile.title);

  const claimEntities = keysOf(text, ENTITIES);
  const claimTopics = keysOf(text, TOPICS);
  const entities = Array.from(claimEntities).filter(k => profile.entities.has(k));
  const topics = Array.from(claimTopics).filter(k => profile.topics.has(k));

  // A statement about one named peptide or ingredient is not supported by a study of another.
  if (!titleQuoted && claimEntities.size > 0 && profile.entities.size > 0 && entities.length === 0) return none;
  // Nor by a study that never mentions the named substance, unless the shared topic is the point
  // and the study is a broad review of that topic. Keep this strict: require the entity.
  if (!titleQuoted && claimEntities.size > 0 && entities.length === 0 && profile.entities.size === 0) {
    if (topics.length < 2) return none;
  }

  // Preclinical work cannot substantiate an outcome observed in people.
  if (!titleQuoted && PRECLINICAL_TYPES.has(source.studyType) && HUMAN_OUTCOME.test(text) && !/\b(?:cells?|culture|donors?|derived|fibroblast|laborator|in vitro|in-vitro)\b/i.test(text)) {
    return none;
  }

  const claimWords = words(text);
  let overlap = 0;
  for (const w of Array.from(claimWords)) if (profile.words.has(w)) overlap++;

  const specificTopics = topics.filter(t => !BROAD_TOPICS.has(t)).length;
  let score = entities.length * 3 + specificTopics * 2.5 + (topics.length - specificTopics) * 1.2 + Math.min(overlap, 6) * 0.6;
  if (titleQuoted) score += 10;
  if (entities.length && profile.entities.size === 1) score += 0.8;
  if (topics.length && profile.topics.size <= 3) score += 0.4;
  if (HUMAN_OUTCOME.test(text) && HUMAN_TYPES.has(source.studyType)) score += 1;
  if (source.studyType === "guidance" && !topics.includes("fda") && !topics.includes("interaction")) score -= 1.5;

  // A shared name alone is not support for a scientific statement.
  if (!titleQuoted && topics.length === 0 && overlap < 3) return none;
  return { score: Math.max(0, score), entities, topics, titleQuoted, overlap };
}

/** Whether a statement is the kind of scientific claim a study can support. */
export function isCitableClaim(claim: string): boolean {
  const text = stripCitationMarkers(claim).replace(/\*\*/g, "").trim();
  if (text.length < 20 || text.endsWith("?")) return false;
  if (ABSENCE.test(text)) return false;
  if (!RESEARCH_CUE.test(text)) return false;
  return true;
}

const EXPLICIT_MIN = 3;
const AUTO_MIN = 4;

/** Wording that presents a statement as something research has looked at. */
const STUDY_CUE =
  /\b(?:researchers?|investigat\w*|stud(?:y|ies|ied)|examin\w*|explor\w*|observ\w*|report\w*|review\w*|trials?|found|shown|showed|detected|measured|tested|lab work|laboratory|in vitro|in-vitro|cultures?|in (?:ageing |aging |old )?(?:rats|mice|monkeys|rodents)|cell work|animal work|meta-analys\w*|computer[- ]model\w*)\b/i;

/** Identity or composition statements ("X is a synthetic peptide") are label facts. */
const IDENTITY = /^[^,;:]{1,60}\b(?:is|are)\s+(?:a|an|the|its|their)\b/i;

/**
 * Picks the single most directly relevant verified study for a statement.
 * `preferred` are the sources the author attached; another source in the same answer
 * replaces them only when it is clearly more direct.
 */
export function selectCitation<T extends CitationSource>(
  claim: string,
  sources: readonly T[],
  preferred: readonly T[] = [],
  mode: "explicit" | "auto" = "explicit"
): { source: T; match: CitationMatch } | null {
  if (!isCitableClaim(claim)) return null;
  if (mode === "auto") {
    if (!STUDY_CUE.test(claim)) return null;
    if (IDENTITY.test(claim) && !/\b(?:studied|investigated|detected|examined|tested)\b/i.test(claim)) return null;
    if (COMPOSITION.test(claim) && !/\b(?:research|stud|investigat|detected|found|shown|reported|observed|review)/i.test(claim)) return null;
  }
  let best: { source: T; match: CitationMatch; rank: number } | null = null;
  for (const source of sources) {
    const match = scoreCitation(claim, source);
    if (match.score <= 0) continue;
    const isPreferred = preferred.some(p => p.id === source.id);
    if (mode === "auto") {
      const specificCount = match.topics.filter(t => !BROAD_TOPICS.has(t)).length;
      const specific =
        match.titleQuoted ||
        (match.entities.length >= 1 && (specificCount >= 1 || match.topics.length >= 2)) ||
        specificCount >= 2 ||
        (specificCount >= 1 && match.topics.length >= 2 && match.score >= 4) ||
        (match.topics.length >= 1 && (match.overlap ?? 0) >= 3 && match.score >= 4);
      if (!specific || match.score < AUTO_MIN) continue;
    } else {
      const floor = isPreferred || preferred.length === 0 ? EXPLICIT_MIN : AUTO_MIN;
      if (match.score < floor) continue;
      // Sharing only a broad organ or system is not direct support.
      const broadOnly = !match.titleQuoted && match.entities.length === 0 && match.topics.every(t => BROAD_TOPICS.has(t));
      if (broadOnly && (match.overlap ?? 0) < 3) continue;
    }
    const rank = match.score + (isPreferred ? 1.5 : 0);
    if (!best || rank > best.rank) best = { source, match, rank };
  }
  return best ? { source: best.source, match: best.match } : null;
}

// ── Statement segmentation ───────────────────────────────────────────────────

interface Statement {
  text: string;
  /** Trailing whitespace kept so the paragraph can be rebuilt exactly. */
  gap: string;
  candidates: number[];
  /** The legacy linked phrase, when the marker came from [[phrase|n]]. */
  focus: string;
  cited: boolean;
}

const SENTINEL = "\u0002";

function parseNumbers(group: string): number[] {
  return (group.match(/\d+/g) ?? []).map(Number).filter(n => Number.isInteger(n) && n >= 1);
}

/** Splits one line into statements (sentences, and semicolon-separated clauses). */
function splitStatements(line: string): Array<{ text: string; gap: string }> {
  const protectedLine = protectQuotes(protectAbbreviations(line));
  const out: Array<{ text: string; gap: string }> = [];
  const re = /(?:[.!?]+["”’')\]]*|;)(\s+|$)/g;
  let last = 0;
  for (const m of Array.from(protectedLine.matchAll(re))) {
    const end = (m.index ?? 0) + m[0].length - m[1].length;
    out.push({ text: restoreAbbreviations(protectedLine.slice(last, end)), gap: m[1] });
    last = end + m[1].length;
  }
  if (last < protectedLine.length) out.push({ text: restoreAbbreviations(protectedLine.slice(last)), gap: "" });
  return out;
}

/** Clause boundaries that often join two separate scientific claims in one sentence. */
const CLAUSE_BREAK = /,\s+(?=(?:and|while|whereas|but)\s)/g;

function toStatements(line: string): Statement[] {
  const groups: Array<{ nums: number[]; focus: string }> = [];
  let marked = line.replace(LEGACY_LINK, (_m, phrase: string, nums: string) => {
    groups.push({ nums: parseNumbers(nums), focus: phrase });
    return `${phrase}${SENTINEL}${groups.length - 1}${SENTINEL}`;
  });
  // "claim. [1]" belongs to the claim before it.
  marked = marked.replace(/([.!?]+["”’')]*)\s*((?:\[\d+(?:\s*,\s*\d+)*\]\s*)+)/g, (_m, punct: string, group: string) => {
    groups.push({ nums: parseNumbers(group), focus: "" });
    const trailing = /\s$/.test(group) ? " " : "";
    return `${SENTINEL}${groups.length - 1}${SENTINEL}${punct}${trailing}`;
  });
  marked = marked.replace(MARKER_GROUP, group => {
    groups.push({ nums: parseNumbers(group), focus: "" });
    return `${SENTINEL}${groups.length - 1}${SENTINEL}`;
  });

  const statements: Statement[] = [];
  for (const part of splitStatements(marked)) {
    const found = Array.from(part.text.matchAll(/\u0002(\d+)\u0002/g)).map(m => ({
      at: m.index ?? 0,
      len: m[0].length,
      group: groups[Number(m[1])],
    }));
    if (found.length <= 1) {
      const g = found[0]?.group;
      statements.push({
        text: part.text.replace(/\u0002\d+\u0002/g, ""),
        gap: part.gap,
        candidates: g ? Array.from(new Set(g.nums)) : [],
        focus: g?.focus ?? "",
        cited: !!g,
      });
      continue;
    }
    // Several citations inside one sentence: each covers the clause that precedes it.
    let cursor = 0;
    found.forEach((f, i) => {
      const isLast = i === found.length - 1;
      let end = isLast ? part.text.length : f.at;
      if (!isLast) {
        const rest = part.text.slice(f.at + f.len);
        const comma = rest.match(/^\s*,/);
        if (comma) end = f.at + f.len + comma[0].length;
      }
      const chunk = part.text.slice(cursor, Math.max(end, f.at + f.len)).replace(/\u0002\d+\u0002/g, "");
      const next = isLast ? part.text.length : Math.max(end, f.at + f.len);
      const following = isLast ? part.gap : (part.text.slice(next).match(/^\s*/)?.[0] ?? "");
      statements.push({
        text: chunk,
        gap: following,
        candidates: Array.from(new Set(f.group.nums)),
        focus: f.group.focus,
        cited: true,
      });
      cursor = next + (isLast ? 0 : following.length);
    });
  }
  return statements;
}

export interface ResolvedCitation<T extends CitationSource = PeppySourceCard> {
  source: T;
  claim: string;
  number: number;
}

export type CitationSegment<T extends CitationSource = PeppySourceCard> =
  | { type: "text"; text: string }
  | ({ type: "citation" } & ResolvedCitation<T>);

/** Stable numbering shared by every passage of one answer or comparison. */
export interface CitationNumbering {
  numberFor(source: CitationSource): number;
  ordered<T extends CitationSource>(sources: readonly T[]): T[];
}

export function createCitationNumbering(): CitationNumbering {
  const numbers = new Map<string, number>();
  return {
    numberFor(source) {
      let n = numbers.get(source.id);
      if (n === undefined) {
        n = numbers.size + 1;
        numbers.set(source.id, n);
      }
      return n;
    },
    ordered(sources) {
      const cited = sources.filter(s => numbers.has(s.id)).sort((a, b) => numbers.get(a.id)! - numbers.get(b.id)!);
      const rest = sources.filter(s => !numbers.has(s.id));
      return [...cited, ...rest];
    },
  };
}

export interface ResolveOptions {
  /** Attach citations to uncited statements that a study directly supports. */
  autoCite?: boolean;
  numbering?: CitationNumbering;
}

/** A trailing caveat after a finding. */
const LIMITATION_CLAUSE = /(?:,|—|–)\s*(?=(?:though|although|but|while|yet)\s)/i;

/** "A study found X, though details are limited [1]": moves the marker onto the finding. */
function splitLimitation<T extends CitationSource>(st: Statement, list: readonly T[]): Statement[] {
  if (!st.cited || !ABSENCE.test(st.text)) return [st];
  const at = st.text.search(LIMITATION_CLAUSE);
  if (at < 30) return [st];
  const finding = cleanClaim(st.text.slice(0, at));
  if (!STUDY_CUE.test(finding) && !/\bresearch (?:proposes|suggests|indicates)\b/i.test(finding)) return [st];
  const preferred = st.candidates.map(n => list[n - 1]).filter((s): s is T => !!s);
  if (!preferred.length || !selectCitation(finding, list, preferred, "explicit")) return [st];
  const rest = st.text.slice(at + 1);
  return [
    { ...st, text: st.text.slice(0, at + 1), gap: rest.match(/^\s*/)?.[0] ?? "" },
    { text: rest.trimStart(), gap: st.gap, candidates: [], focus: "", cited: false },
  ];
}

/** Splits "A was found in cells, and B was seen in rats" when each half has its own study. */
function splitCompoundClaim<T extends CitationSource>(st: Statement, list: readonly T[]) {
  for (const m of Array.from(st.text.matchAll(CLAUSE_BREAK))) {
    const at = m.index ?? 0;
    const left = st.text.slice(0, at + 1);
    const right = st.text.slice(at + m[0].length);
    if (left.length < 30 || right.length < 30) continue;
    const a = selectCitation(cleanClaim(left), list, [], "auto");
    const rightClaim = cleanClaim(right).replace(/^(?:and|while|whereas|but)\s+/i, "");
    const b = selectCitation(rightClaim, list, [], "auto");
    if (!a && !b) continue;
    if (a && b && b.source.id === a.source.id) continue;
    // Only one half is supported: keep the marker on that half when the other half is a separate claim.
    if (!a && b && !STUDY_CUE.test(left) && !IDENTITY.test(left) && !COMPOSITION.test(left)) continue;
    if (a && !b && !STUDY_CUE.test(rightClaim) && !ABSENCE.test(rightClaim)) continue;
    return {
      first: { text: left, gap: m[0].slice(1), candidates: [], focus: "", cited: false },
      second: { text: right, gap: st.gap, candidates: [], focus: "", cited: false },
      firstSource: a?.source ?? null,
      secondSource: b?.source ?? null,
    };
  }
  return null;
}

function cleanClaim(text: string): string {
  return text.replace(/\*\*/g, "").replace(/\s+/g, " ").trim().replace(/[;,]$/, "").replace(/^(?:and|while|whereas|but)\s+/i, "").trim();
}

/** Places the marker right after the statement's closing punctuation. */
function splitForMarker(text: string): [string, string] {
  const m = text.match(/^(.*?)([,;—–])$/);
  if (m) return [m[1], m[2]];
  return [text, ""];
}

/**
 * Resolves every citation in a passage into single-study, claim-specific citations.
 * Marker numbers in `text` index into `sources` (1-based).
 */
export function resolveCitations<T extends CitationSource>(
  text: string,
  sources: readonly T[] | undefined,
  options: ResolveOptions = {}
): CitationSegment<T>[] {
  const list = sources ?? [];
  const numbering = options.numbering ?? createCitationNumbering();
  const out: CitationSegment<T>[] = [];
  const pushText = (t: string) => {
    if (!t) return;
    const prev = out[out.length - 1];
    if (prev && prev.type === "text") prev.text += t;
    else out.push({ type: "text", text: t });
  };

  const lines = text.split("\n");
  lines.forEach((line, li) => {
    if (li > 0) pushText("\n");
    // Drop an unfinished marker left by a cut-off or partially streamed answer.
    const safe = line.replace(/\[\[([^|\]]*)(?:\|[^\]]*)?\]?$/, "$1").replace(/\s*\[\d*$/, "");
    const statements = toStatements(safe).flatMap(st => splitLimitation(st, list));
    const chosen: Array<T | null> = statements.map(() => null);

    statements.forEach((st, i) => {
      if (!st.cited) return;
      const preferred = st.candidates.map(n => list[n - 1]).filter((s): s is T => !!s);
      if (preferred.length === 0) return;
      const claim = cleanClaim(st.text);
      const pick = selectCitation(claim, list, preferred, "explicit");
      if (pick) chosen[i] = pick.source;

      // Split a grouped citation: each remaining study moves to the earlier statement it supports.
      for (const other of preferred) {
        if (other.id === pick?.source.id) continue;
        for (let j = i - 1; j >= 0; j--) {
          if (statements[j].cited || chosen[j]) continue;
          const otherClaim = cleanClaim(statements[j].text);
          const candidate = selectCitation(otherClaim, [other], [other], "auto");
          if (candidate) {
            chosen[j] = other;
            break;
          }
        }
      }
    });

    if (options.autoCite) {
      for (let i = 0; i < statements.length; i++) {
        const st = statements[i];
        if (st.cited || chosen[i]) continue;
        const halves = splitCompoundClaim(st, list);
        if (halves) {
          statements.splice(i, 1, halves.first, halves.second);
          chosen.splice(i, 1, halves.firstSource, halves.secondSource);
          i++;
          continue;
        }
        const pick = selectCitation(cleanClaim(st.text), list, [], "auto");
        if (pick) chosen[i] = pick.source;
      }
    }

    statements.forEach((st, i) => {
      const source = chosen[i];
      if (!source) {
        pushText(st.text + st.gap);
        return;
      }
      const [before, after] = splitForMarker(st.text);
      pushText(before.replace(/\s+$/, "") + " ");
      out.push({ type: "citation", source, claim: cleanClaim(st.text), number: numbering.numberFor(source) });
      pushText(after + st.gap);
    });
  });
  return out;
}

/** Rewrites a passage into canonical "statement [n]." form using source-list indices. */
export function normalizeCitationText<T extends CitationSource>(text: string, sources: readonly T[]): string {
  if (!hasCitationMarkers(text)) return text;
  const segments = resolveCitations(text, sources);
  let result = "";
  for (const seg of segments) {
    if (seg.type === "text") {
      result += seg.text;
      continue;
    }
    const index = sources.findIndex(s => s.id === seg.source.id) + 1;
    const punct = result.match(/([.!?]+["”’')]*)\s$/);
    if (punct) result = `${result.slice(0, punct.index)} [${index}]${punct[1]}`;
    else result = `${result}[${index}]`;
  }
  return result;
}

// ── Relevance ────────────────────────────────────────────────────────────────

const DESIGN_PHRASE: Record<StudyType, string> = {
  rct: "controlled trial in people",
  clinical: "study in people",
  observational: "observational study in people",
  "systematic-review": "systematic review",
  review: "review",
  animal: "animal study",
  "in-vitro": "laboratory study",
  guidance: "health guidance page",
  other: "study",
};

function labelOf(key: string, table: Array<[string, string, RegExp]>): string {
  return table.find(([k]) => k === key)?.[1] ?? key;
}

function joinLabels(labels: string[]): string {
  if (labels.length <= 1) return labels[0] ?? "";
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

function ensurePeriod(text: string): string {
  const t = text.trim();
  if (!t) return "";
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

const PROPER_ENTITIES = new Set(["edr", "aedg", "ked", "aed", "edl", "edg", "edp", "ke", "epithalamin", "thymalin", "cortexin", "cortagen", "pineamin", "pancragen", "retinalamin"]);

/** Names the substance the way the statement itself names it. */
function entityLabel(key: string, claim: string): string {
  const entry = ENTITIES.find(([k]) => k === key);
  const m = entry ? claim.match(entry[2]) : null;
  if (!m) return labelOf(key, ENTITIES);
  const word = m[0];
  if (/^[A-Z]{2,4}$/.test(word)) return word;
  if (word.includes("-") && PROPER_ENTITIES.has(key)) return word;
  return PROPER_ENTITIES.has(key) ? word.charAt(0).toUpperCase() + word.slice(1) : word.toLowerCase();
}

/** The clause of the study's finding that overlaps this statement most. */
function findingClause(claim: string, source: CitationSource): string {
  const finding = (source.finding ?? "").trim();
  const clauses = finding.split(/;\s+|\s+—\s+/).map(c => c.trim()).filter(Boolean);
  if (clauses.length <= 1) return finding;
  const claimWords = words(claim);
  let best = clauses[0];
  let bestScore = -1;
  for (const c of clauses) {
    let n = 0;
    for (const w of Array.from(words(c))) if (claimWords.has(w)) n++;
    if (n > bestScore) {
      best = c;
      bestScore = n;
    }
  }
  return best;
}

/**
 * Explains why this one study is cited for this specific statement, followed by the
 * study's important limitations. Built only from the statement and the study's own fields.
 */
export function citationRelevance(claim: string, source: CitationSource): { relevance: string; limitations: string } {
  const match = scoreCitation(claim, source);
  const design = /computer model|molecular docking/i.test(source.finding ?? "") ? "computer-modelling study" : DESIGN_PHRASE[source.studyType] ?? "study";
  const entities = match.entities.slice(0, 2).map(k => entityLabel(k, claim));
  const topicRank = (t: string) => (t === "aging" ? 2 : BROAD_TOPICS.has(t) ? 1 : 0);
  const orderedTopics = [...match.topics].sort((a, b) => topicRank(a) - topicRank(b));
  const topics = orderedTopics.filter(k => k !== "modelling").slice(0, 2).map(k => labelOf(k, TOPICS));
  const isReview = source.studyType === "review" || source.studyType === "systematic-review";
  const verb = isReview ? "summarises research on" : source.studyType === "guidance" ? "gives guidance on" : "directly investigated";

  const uniqueTopics = topics.filter((t, i) => !topics.some((o, j) => j !== i && o !== t && o.includes(t)));
  const subject = entities.length && uniqueTopics.length
    ? `${joinLabels(entities)} in connection with ${joinLabels(uniqueTopics)}`
    : joinLabels(entities.length ? entities : uniqueTopics);

  const proposed = /\b(?:propos|suggest|possib|might|whether|plausib|hypothes|believed)/i.test(`${claim} ${findingClause(claim, source)}`);
  const relevance = subject
    ? `This ${design} ${verb} ${subject}, the point made in the cited statement.${proposed ? " It supports a proposed mechanism rather than an established outcome." : ""}`
    : `This ${design} reports the finding described in the cited statement.`;

  const limits: string[] = [];
  const own = ensurePeriod(source.limitation ?? "");
  if (own) limits.push(own);
  const finding = `${source.title} ${source.finding ?? ""}`;
  const isPeptideWork = /peptide|bioregulat/i.test(finding) || match.entities.some(k => ["edr", "aedg", "ked", "aed", "edl", "edg", "edp", "ke", "epithalamin", "thymalin", "cortexin", "cortagen"].includes(k));
  if (isPeptideWork && source.studyType !== "guidance" && !/oral|finished|commercial|capsule|supplement/i.test(own)) {
    limits.push("It did not evaluate the finished commercial formulation.");
  }
  return { relevance, limitations: limits.join(" ") };
}

/**
 * Resolves the citations of several passages of one answer and keeps only the studies that
 * directly support a statement. Passages without markers may be auto-cited when `autoCite` is set.
 * Returned markers index the returned `sources`.
 */
export function citedSourcesOnly<T extends CitationSource>(
  passages: readonly string[],
  sources: readonly T[],
  autoCite = false
): { passages: string[]; sources: T[] } {
  const kept: T[] = [];
  const out = passages.map(passage => {
    if (!passage) return passage;
    const marked = hasCitationMarkers(passage);
    if (!marked && !autoCite) return passage;
    const segments = resolveCitations(passage, sources, { autoCite: !marked && autoCite });
    let result = "";
    for (const seg of segments) {
      if (seg.type === "text") {
        result += seg.text;
        continue;
      }
      let index = kept.findIndex(s => s.id === seg.source.id);
      if (index < 0) {
        kept.push(seg.source);
        index = kept.length - 1;
      }
      const marker = "[" + (index + 1) + "]";
      const punct = result.match(/([.!?]+["”’')]*)\s$/);
      if (punct) result = result.slice(0, punct.index) + " " + marker + punct[1];
      else result = result + marker;
    }
    return result;
  });
  return { passages: out, sources: kept };
}
