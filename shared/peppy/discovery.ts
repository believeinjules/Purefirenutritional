/**
 * Goal-based product discovery. Broad shopping questions are matched against the whole
 * in-stock catalog using each product's documented purpose, without an AI call.
 */
import { tagsFor } from "../../client/src/data/productTags.js";
import { isHiddenProduct } from "../hidden-products.js";
import { getProductFacts } from "../product-facts.js";
import { DISEASE_TERMS, isCompliantEvidenceNote, isCompliantProductCopy, sanitizeAnswerProse } from "./claims.js";
import { cardRelevance } from "./communication.js";
import { withCardFacts, type Analysis } from "./engine.js";
import { matchGold } from "./gold.js";
import { isDoctorOnly } from "./manufacturer-guide.js";
import { khavinsonTissue, productIdentity } from "./product-brief.js";
import { capitalizeFirst, sentenceChunks, toInlinePhrase } from "./text.js";
import { PRODUCT_EVIDENCE, TOPICS } from "./topics.js";
import type { DiscoveryLink, GoalChoice, PeppyHistoryTurn, PeppyProduct, PeppyProductSuggestion, PeppyResponse } from "./types.js";

interface Facet {
  /** What the customer may say to narrow the goal. */
  ask: RegExp;
  /** Documented product purpose that matches it. */
  match: RegExp;
  label: string;
}

interface Goal {
  id: string;
  topic: string;
  label: string;
  ask: RegExp;
  /** Documented purpose wording for this goal. */
  match: RegExp;
  tag?: string;
  intro: string;
  followUp?: string;
  facets?: Facet[];
  link: DiscoveryLink;
}

const goalLink = (slug: string, label: string): DiscoveryLink => ({ label, href: "/products/goal/" + slug });
const systemLink = (slug: string, label: string): DiscoveryLink => ({ label, href: "/products/system/" + slug });

export const POPULAR_LINK: DiscoveryLink = { label: "Explore popular products", href: "/products" };
export const BIOREGULATORS_LINK: DiscoveryLink = { label: "Explore peptide bioregulators", href: "/khavinson-peptides-list" };

const GOALS: Goal[] = [
  {
    id: "hair",
    topic: "skin",
    label: "hair",
    ask: /\b(?:hair|scalp|nails?)\b/i,
    match: /\b(?:hair|nails?)\b(?!-like)/i,
    intro: "Hair growth depends on follicle activity, hormones and nutrition. Our catalog has no dedicated hair-care line, and products described for hair strength aren't shown to stimulate new growth.",
    followUp: "Are you noticing thinning or shedding, or mainly looking to support hair quality?",
    facets: [
      { ask: /\b(?:thinn\w*|shed\w*)\b/i, match: /\bhair\b/i, label: "thinning or shedding" },
      { ask: /\b(?:quality|strength|stronger)\b/i, match: /\bhair\b/i, label: "hair quality" },
    ],
    link: goalLink("skin-hair-beauty", "Explore skin, hair and beauty products"),
  },
  {
    id: "skin",
    topic: "skin",
    label: "skin",
    ask: /\b(?:skin|skincare|complexion|wrinkl\w*|fine lines|beauty|face|facial|collagen)\b/i,
    match: /\b(?:skin|collagen|fine lines|wrinkles)\b/i,
    tag: "goal:skin-hair-beauty",
    intro: "We carry both topical skincare and nutritional formulations designed around skin hydration, firmness, collagen and antioxidant support.",
    followUp: "Are you mainly interested in firmness, fine lines, hydration or overall skin quality?",
    facets: [
      { ask: /\b(?:firm\w*|elastic\w*|sag\w*)\b/i, match: /\b(?:firm\w*|elastic\w*)\b/i, label: "firmness" },
      { ask: /\b(?:fine lines|wrinkl\w*|lines)\b/i, match: /\b(?:fine lines|wrinkles)\b/i, label: "fine lines" },
      { ask: /\b(?:hydrat\w*|dry\w*|moistur\w*)\b/i, match: /\b(?:hydrat\w*|hyaluronic)\b/i, label: "hydration" },
      { ask: /\b(?:barrier|sensitive)\b/i, match: /\bbarrier\b/i, label: "the skin barrier" },
      { ask: /\b(?:topical|serum|cream)\b/i, match: /\b(?:topical|serum)\b/i, label: "topical care" },
      { ask: /\b(?:overall|quality|glow|general)\b/i, match: /\b(?:healthy-looking|healthy skin|skin beauty)\b/i, label: "overall skin quality" },
    ],
    link: goalLink("skin-hair-beauty", "Explore all skin-focused products"),
  },
  {
    id: "longevity",
    topic: "longevity",
    label: "healthy aging",
    ask: /\b(?:longevity|anti-?\s?ag(?:e)?ing|ag(?:e)?ing|age well|live longer|lifespan|healthspan)\b/i,
    match: /\b(?:healthy ag(?:e)?ing|anti-?ag(?:e)?ing|longevity|with age|as (?:we|they) age)\b/i,
    tag: "goal:healthy-aging",
    intro: "Aging involves many body systems, and no single product has been established as the best for slowing it. These are the formulations their manufacturers position for healthy aging.",
    followUp: "Is there one area you'd most like to focus on, such as energy, sleep, focus or skin?",
    facets: [
      { ask: /\benergy\b/i, match: /\b(?:energy|vitality)\b/i, label: "energy" },
      { ask: /\bsleep\b/i, match: /\b(?:sleep|rhythm)\b/i, label: "sleep" },
      { ask: /\b(?:focus|memory|brain)\b/i, match: /\b(?:brain|nervous)\b/i, label: "focus" },
      { ask: /\bskin\b/i, match: /\bskin\b/i, label: "skin" },
    ],
    link: goalLink("healthy-aging", "Explore healthy aging products"),
  },
  {
    id: "brain",
    topic: "brain",
    label: "brain health",
    ask: /\b(?:brain|memory|focus|cognit\w*|concentrat\w*|mental clarity|mind)\b/i,
    match: /\b(?:brain|memory|focus|cognit\w*|mental clarity|nervous[- ]system)\b/i,
    tag: "goal:focus-cognition",
    intro: "Our brain-focused range includes single-tissue peptide bioregulators and broader formulas that pair peptides with nutrients such as choline.",
    followUp: "Are you more interested in everyday focus or in memory?",
    facets: [
      { ask: /\bmemory\b/i, match: /\bmemory\b/i, label: "memory" },
      { ask: /\b(?:focus|concentrat\w*|clarity)\b/i, match: /\b(?:focus|clarity|cognitive)\b/i, label: "focus" },
    ],
    link: goalLink("focus-cognition", "Explore focus and cognition products"),
  },
  {
    id: "sleep",
    topic: "sleep",
    label: "sleep",
    ask: /\b(?:sleep\w*|circadian|rest(?:ful)?|bedtime)\b/i,
    match: /\b(?:sleep|circadian|melatonin|daily rhythms?)\b/i,
    tag: "goal:sleep-daily-rhythms",
    intro: "Our sleep-related products are formulated around the body's daily rhythm, including pineal peptides and nutrients such as glycine.",
    followUp: "Is it harder to fall asleep, stay asleep, or keep a regular schedule?",
    facets: [
      { ask: /\b(?:schedule|rhythm|routine|jet lag)\b/i, match: /\b(?:circadian|rhythm)\b/i, label: "daily rhythm" },
      { ask: /\b(?:fall|stay|asleep|wind down|relax\w*)\b/i, match: /\b(?:calm|restful sleep|melatonin)\b/i, label: "restful sleep" },
    ],
    link: goalLink("sleep-daily-rhythms", "Explore sleep and daily rhythm products"),
  },
  {
    id: "stress",
    topic: "stress",
    label: "stress",
    ask: /\b(?:stress\w*|calm|relax\w*|mood|burn ?out|overwhelm\w*)\b/i,
    match: /\b(?:stress|mood|calm|adaptogen\w*|adrenal)\b/i,
    tag: "goal:stress-resilience",
    intro: "For everyday stress, our range spans adrenal and brain peptide bioregulators, adaptogen blends and mood-focused nutritional formulas.",
    followUp: "Are you looking for something for busy periods, or for a steadier mood day to day?",
    facets: [
      { ask: /\b(?:busy|periods?|work|intense)\b/i, match: /\b(?:resilience|adaptogen|adrenal|stress response)\b/i, label: "busy periods" },
      { ask: /\b(?:mood|steady|steadier|day to day)\b/i, match: /\bmood\b/i, label: "mood" },
    ],
    link: goalLink("stress-resilience", "Explore stress resilience products"),
  },
  {
    id: "energy",
    topic: "fatigue",
    label: "energy",
    ask: /\b(?:energy|vitality|stamina|fatigue|tired\w*|exhaust\w*)\b/i,
    match: /\b(?:energy|vitality)\b/i,
    tag: "goal:energy-vitality",
    intro: "Energy-focused products in our range include nutritional formulas with B vitamins, iron or coenzyme Q10, and peptide bioregulators associated with metabolism.",
    followUp: "Are you after everyday energy, or support around physical activity?",
    facets: [
      { ask: /\b(?:physical|activity|exercise|workout|training|sport\w*)\b/i, match: /\b(?:muscle|physical|performance)\b/i, label: "physical activity" },
      { ask: /\b(?:everyday|daily|day)\b/i, match: /\b(?:everyday energy|cellular energy|vitality)\b/i, label: "everyday energy" },
    ],
    link: goalLink("energy-vitality", "Explore energy and vitality products"),
  },
  {
    id: "recovery",
    topic: "muscle",
    label: "recovery",
    ask: /\b(?:recovery|muscles?|workouts?|exercise|athletic|fitness|training)\b/i,
    match: /(?<!heart )\bmuscle\b|\b(?:recovery|physical performance|mobility|active lifestyle)\b/i,
    tag: "goal:recovery-mobility",
    intro: "For recovery and mobility, we carry muscle and cartilage peptide bioregulators alongside nutritional formulas for an active lifestyle.",
    followUp: "Is your focus muscle recovery or joint mobility?",
    facets: [
      { ask: /\bmuscles?\b/i, match: /\bmuscle\b/i, label: "muscle recovery" },
      { ask: /\b(?:joints?|mobility)\b/i, match: /\b(?:joint|cartilage|mobility)\b/i, label: "joint mobility" },
    ],
    link: goalLink("recovery-mobility", "Explore recovery and mobility products"),
  },
  {
    id: "joints",
    topic: "joints",
    label: "joints",
    ask: /\b(?:joints?|cartilage|mobility|knees?|connective tissue)\b/i,
    match: /\b(?:joints?|cartilage|mobility)\b/i,
    tag: "goal:recovery-mobility",
    intro: "Our joint-focused range includes cartilage peptide bioregulators and multi-ingredient formulas with nutrients such as glucosamine or chondroitin.",
    followUp: "Would you prefer a single-focus peptide course or a daily multi-ingredient formula?",
    facets: [
      { ask: /\b(?:single|course|peptide)\b/i, match: /\bcytomax|cytogen\b/i, label: "a single-focus peptide" },
      { ask: /\b(?:daily|multi|formula)\b/i, match: /\b(?:glucosamine|chondroitin|collagen)\b/i, label: "a multi-ingredient formula" },
    ],
    link: systemLink("bones-joints-muscles", "Explore bone, joint and muscle products"),
  },
  {
    id: "immune",
    topic: "immune",
    label: "immune support",
    ask: /\b(?:immun\w*|thymus)\b/i,
    match: /\b(?:immun\w*|thymus)\b/i,
    tag: "system:immune-respiratory",
    intro: "Immune-focused products here include thymus peptide bioregulators and nutritional formulas with mushrooms, zinc or omega fatty acids.",
    followUp: "Are you looking for everyday support or something for seasonal changes?",
    facets: [
      { ask: /\bseason\w*\b/i, match: /\b(?:seasonal|respiratory)\b/i, label: "seasonal changes" },
      { ask: /\b(?:everyday|daily)\b/i, match: /\bimmune function\b/i, label: "everyday support" },
    ],
    link: systemLink("immune-respiratory", "Explore immune and respiratory products"),
  },
  {
    id: "heart",
    topic: "heart",
    label: "heart and circulation",
    ask: /\b(?:heart|cardiovascular|cardio|circulation|blood vessels?|vascular)\b/i,
    match: /\b(?:heart|cardiovascular|circulation|blood vessels?|vascular)\b/i,
    tag: "system:heart-circulation",
    intro: "For heart and circulation, we carry heart-muscle and blood-vessel peptide bioregulators, combination formulas and antioxidant blends.",
    followUp: "Are you more interested in the heart itself or in circulation?",
    facets: [
      { ask: /\bheart\b/i, match: /\b(?:heart|cardiac)\b/i, label: "the heart" },
      { ask: /\b(?:circulation|vessels?|vascular)\b/i, match: /\b(?:circulation|blood vessels?|vascular)\b/i, label: "circulation" },
    ],
    link: systemLink("heart-circulation", "Explore heart and circulation products"),
  },
  {
    id: "digestion",
    topic: "digestion",
    label: "digestion",
    ask: /\b(?:digest\w*|gut|stomach|microbiome)\b/i,
    match: /\b(?:digest\w*|gut|stomach|microbiome)\b/i,
    tag: "system:digestion-metabolism",
    intro: "Our digestion range includes stomach and pancreas peptide bioregulators and nutritional formulas for digestive comfort.",
    followUp: "Are you mainly thinking about digestion after meals or regularity?",
    facets: [
      { ask: /\bregular\w*\b/i, match: /\b(?:regularity|microbiome)\b/i, label: "regularity" },
      { ask: /\b(?:meals?|after eating)\b/i, match: /\b(?:digestive comfort|comfortable digestion|stomach)\b/i, label: "digestion after meals" },
    ],
    link: systemLink("digestion-metabolism", "Explore digestion and metabolism products"),
  },
  {
    id: "liver",
    topic: "liver",
    label: "liver",
    ask: /\bliver\b/i,
    match: /\bliver\b/i,
    tag: "system:digestion-metabolism",
    intro: "Liver-focused options include natural and synthetic liver peptide bioregulators, combination formulas and botanical supplements.",
    followUp: "Would you prefer a single liver peptide or a broader formula?",
    facets: [
      { ask: /\bsingle\b/i, match: /\b(?:cytomax|cytogen)\b/i, label: "a single liver peptide" },
      { ask: /\b(?:broader|broad|formula|combination)\b/i, match: /\b(?:formula|complex)\b/i, label: "a broader formula" },
    ],
    link: systemLink("digestion-metabolism", "Explore digestion and metabolism products"),
  },
  {
    id: "eyes",
    topic: "eyes",
    label: "eye health",
    ask: /\b(?:eyes?|vision|visual|retina)\b/i,
    match: /\b(?:eyes?|vision|visual|retin\w*)\b/i,
    tag: "list:eyes-vision",
    intro: "For eye health, we carry a retina peptide bioregulator, combination formulas and nutritional supplements with nutrients such as lutein.",
    followUp: "Is this mainly about screen time or general eye health?",
    facets: [
      { ask: /\bscreen\w*\b/i, match: /\b(?:screen|visual work|eye comfort)\b/i, label: "screen time" },
      { ask: /\bgeneral\b/i, match: /\b(?:retin\w*|visual function)\b/i, label: "general eye health" },
    ],
    link: { label: "Explore the peptide list", href: "/khavinson-peptides-list" },
  },
  {
    id: "thyroid",
    topic: "thyroid",
    label: "thyroid",
    ask: /\bthyroid\b/i,
    match: /\bthyroid\b/i,
    intro: "Thyreogen is the product in our range most directly associated with the thyroid gland.",
    link: systemLink("hormonal-reproductive-health", "Explore hormonal and reproductive health products"),
  },
  {
    id: "kidney",
    topic: "kidney",
    label: "kidney and bladder",
    ask: /\b(?:kidneys?|bladder|urinary)\b/i,
    match: /\b(?:kidneys?|bladder|urinary)\b/i,
    tag: "system:kidney-bladder",
    intro: "Our kidney and bladder range includes tissue-specific peptide bioregulators and combination formulas.",
    followUp: "Are you more interested in the kidneys or the bladder?",
    facets: [
      { ask: /\bkidneys?\b/i, match: /\bkidneys?\b/i, label: "the kidneys" },
      { ask: /\bbladder\b/i, match: /\bbladder\b/i, label: "the bladder" },
    ],
    link: systemLink("kidney-bladder", "Explore kidney and bladder products"),
  },
  {
    id: "respiratory",
    topic: "respiratory",
    label: "respiratory health",
    ask: /\b(?:lungs?|respiratory|breathing|airways?|bronch\w*)\b/i,
    match: /\b(?:lungs?|respiratory|bronch\w*|airways?)\b/i,
    tag: "system:immune-respiratory",
    intro: "Respiratory-focused products here include bronchial peptide bioregulators, combination formulas and a botanical liquid.",
    link: systemLink("immune-respiratory", "Explore immune and respiratory products"),
  },
  {
    id: "women",
    topic: "women",
    label: "women's health",
    ask: /\b(?:women'?s?|female|ovar\w*|menstrual|hormonal balance)\b/i,
    match: /\b(?:women|female|ovar\w*)\b/i,
    tag: "system:hormonal-reproductive-health",
    intro: "Our women's range includes an ovarian peptide bioregulator, multi-peptide formulas and an herbal blend.",
    link: systemLink("hormonal-reproductive-health", "Explore hormonal and reproductive health products"),
  },
  {
    id: "men",
    topic: "male-reproductive",
    label: "men's health",
    ask: /\b(?:men'?s|male|prostate|testosterone|testicular)\b/i,
    match: /\b(?:male|men's|prostate|testic\w*|testes|testosterone)\b/i,
    tag: "system:hormonal-reproductive-health",
    intro: "Our men's range includes testicular and prostate peptide bioregulators and multi-peptide formulas.",
    link: systemLink("hormonal-reproductive-health", "Explore hormonal and reproductive health products"),
  },
];

export const GOAL_CHOICES: GoalChoice[] = [
  { label: "Longevity & healthy aging", question: "Show me products for longevity" },
  { label: "Brain health & memory", question: "Show me products for brain health" },
  { label: "Energy & recovery", question: "Show me products for energy and recovery" },
  { label: "Skin & hair", question: "Show me products for skin and hair" },
  { label: "Sleep & stress", question: "Show me products for sleep and stress" },
];

const OPEN_ENDED =
  /^(?:(?:hi|hello|hey)[,!.\s]+)?(?:(?:i'm|i am|im) (?:new|a beginner|just starting|looking|interested)[^.?!]*[.!,]?\s*)?(?:so\s+|and\s+)?(?:where (?:do|should|can|would) (?:i|we) (?:start|begin)|how (?:do|should|can) (?:i|we) (?:start|get started|begin)|what (?:should|do|can) (?:i|we) (?:start with|try first|buy|get|take)|which (?:one |product |peptide )?(?:should|do) (?:i|we) (?:start with|try first|buy|get|take)|what(?:'s| is| are) (?:your|the|a|some of your)? ?(?:best|top|most popular|popular|best[- ]selling|flagship)(?:[- ]selling)? (?:products?|items?|supplements?|peptides?|sellers?)|what(?:'s| is| are) your (?:best|top|most popular|popular)(?: ones?| sellers?)?|what(?:'s| is) (?:the )?best(?: one)?|what do you recommend|what would you recommend|recommend (?:me )?(?:something|a product|products)|what (?:products? )?(?:do you|should i) (?:recommend|suggest)|help me (?:choose|pick|find)(?: (?:a|the right) (?:product|peptide))?|i(?:'m| am) new to (?:peptides|bioregulators|this|pure fire)|new to peptides|best products?|popular products?|bestsellers?|best sellers?)(?:\s+(?:with|for|in) (?:peptides|bioregulators|this|you|your products|pure fire|me))?$/i;

const NEWCOMER =
  /^(?:(?:hi|hello|hey)[,!.\s]+)?(?:i'm|i am|im|we're|we are) (?:new to|a beginner (?:with|in)|just starting (?:with|out with)|just getting started with) (?:peptides|peptide bioregulators|bioregulators|khavinson peptides|this|pure fire|your products)(?:[,.!;]?\s*(?:and |so )?(?:where (?:do|should|can) (?:i|we) (?:start|begin)|how (?:do|should|can) (?:i|we) (?:start|get started|begin)|what (?:should|do) (?:i|we) (?:start with|try first|buy)|what do you recommend))?$/i;

const SHOPPING =
  /\b(?:what(?:'s| is| are)? (?:good|best|the best|helpful|useful|recommended) for|(?:good|best|great) for|what (?:can|could|would|might|will|does)? ?(?:helps?|supports?|boosts?|improves?)|what helps|what supports|(?:something|anything) (?:for|to help|that helps)|(?:which|what) (?:pure fire |of your |of the )?(?:products?|supplements?|peptides?|bioregulators?|formulas?|formulations?|options?)|(?:best|top|good|right) (?:[\w-]+ ){0,2}(?:products?|supplements?|peptides?|bioregulators?|formulas?|options?|serums?)|recommend\w*|suggest\w*|show me|what do you (?:have|sell|carry|offer)|do you (?:have|sell|carry|offer)|is there (?:anything|something|a product|a supplement|a peptide)|looking for|options? for|products? for|supplements? for|peptides? for|what (?:should|can|could|would|do) (?:i|we) (?:take|buy|try|use|get|start)|i (?:want|need|would like|'d like) (?:to support|something|a product|a supplement|help with))\b/i;

const NOT_SHOPPING =
  /\b(?:how (?:do|does|did|is|are|would|can)|why|mechanism\w*|explain|research|stud(?:y|ies|ied)|evidence|science|scientific|trials?|clinical|gene|genetic|dna|molecular|cellular|cells?|receptors?|enzymes?|hormones?|metaboli\w*|pathway|signal\w*|absorb\w*|bioavailab\w*|compare|comparison|difference|differ|versus|vs\.?|dose|dosage|dosing|protocol|course|stack|combine|together|safe|safety|side effects?|price|cost|cheap\w*|budget|expensive|vegan|vegetarian|ingredients?|contain\w*|work|works|effective|fda|pain\w*|ache\w*|achy|sore|injur\w*|surgery|symptom\w*|blood|ketamine|alcohol|pregnan\w*|menopaus\w*|vertigo|dizz\w*|insomnia|anxiety|anxious|depress\w*|weight|loss|losing|falling out|alopecia|acne|rash|itch\w*|dry eye|my (?:mother|father|mom|dad|wife|husband|partner|friend|son|daughter))\b/i;

const PERSONAL_SYMPTOM = /\b(?:i'm|i am|im|i've|i have|i feel|i get|i can't|i cannot|my)\s+(?:always |often |so |very |really |been |constantly )?(?:tired|exhausted|stressed|anxious|overwhelmed|struggling|having|suffering|feeling|sleeping|waking|knees?|joints?|back|stomach|eyes?|heart|skin is|hair is)\b|\b(?:can't|cannot|trouble|problems?|hard to) sleep/i;

const clean = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[?!.\s]+$/g, "").replace(/\s+/g, " ").trim();

function goalsIn(text: string): Goal[] {
  const hits = GOALS.filter(g => g.ask.test(text));
  // "anti-aging skin" is a skin question; "skin and hair" covers both.
  if (hits.some(g => g.id === "skin") && hits.some(g => g.id === "longevity")) return hits.filter(g => g.id !== "longevity");
  if (hits.some(g => g.id === "joints") && hits.some(g => g.id === "recovery") && !/\brecovery\b/i.test(text)) return hits.filter(g => g.id !== "recovery");
  return hits.sort((a, b) => text.search(a.ask) - text.search(b.ask));
}

type Intent = { kind: "open" } | { kind: "goal"; goals: Goal[]; facet?: Facet; refined?: boolean; peptidesOnly?: boolean };

const NARROW_UP_FRONT = new Set(["brain", "kidney", "recovery"]);

function intentOf(message: string): Intent | null {
  const m = clean(message);
  if (!m || m.split(" ").length > 16) return null;
  if (OPEN_ENDED.test(m) || NEWCOMER.test(m)) return { kind: "open" };
  if (NOT_SHOPPING.test(m) || PERSONAL_SYMPTOM.test(m) || DISEASE_TERMS.test(m) || isDoctorOnly(m)) return null;
  if (!SHOPPING.test(m)) return null;
  const goals = goalsIn(m);
  if (!goals.length || goals.length > 2) return null;
  // A facet named up front ("skin hydration") narrows the first answer.
  const facet = goals.length === 1 && goals[0].id === "skin" ? goals[0].facets?.find(f => f.ask.test(m)) : undefined;
  const peptidesOnly = /\b(?:peptides?|bioregulators?)\b/i.test(m) && !/\b(?:products?|supplements?)\b/i.test(m);
  // A narrower purpose named up front ("memory", "kidneys") is used directly.
  const named = facet ?? (goals.length === 1 && NARROW_UP_FRONT.has(goals[0].id) ? goals[0].facets?.find(f => f.ask.test(m)) : undefined);
  return { kind: "goal", goals, facet: named, peptidesOnly };
}

function lastTurn(history: readonly PeppyHistoryTurn[], role: PeppyHistoryTurn["role"]): string {
  return [...history].reverse().find(h => h.role === role)?.content ?? "";
}

/** Recognizes a broad shopping question, or a reply that narrows one. */
export function discoveryIntent(a: Analysis): Intent | null {
  if (a.redFlag || a.safetyKind || a.shippingQuestion || a.greeting) return null;
  if (Object.values(a.guards).some(Boolean)) return null;
  if (a.intent === "safety" || a.intent === "dosage") return null;
  const gold = matchGold(a.message);
  if (gold && (gold.intent !== "symptom" || gold.layout || gold.id === "bladder" || gold.id === "prostate")) return null;
  const m = clean(a.message);

  // A short reply to the narrowing question of the previous discovery answer.
  const priorUser = lastTurn(a.history, "user");
  const priorAnswer = lastTurn(a.history, "assistant");
  const prior = priorUser ? intentOf(priorUser) : null;
  if (prior?.kind === "goal" && prior.goals.length === 2 && m.split(" ").length <= 6 && !NOT_SHOPPING.test(m) && !a.mentioned.length &&
      priorAnswer.includes("Which of the two matters more to you right now?")) {
    const chosen = prior.goals.filter(g => g.ask.test(m));
    if (chosen.length === 1) return { kind: "goal", goals: chosen, peptidesOnly: prior.peptidesOnly };
  }
  if (prior?.kind === "goal" && prior.goals.length === 1 && m.split(" ").length <= 8 && !NOT_SHOPPING.test(m) && !a.mentioned.length) {
    const goal = prior.goals[0];
    const facet = goal.facets?.find(f => f.ask.test(m));
    if (facet && goal.followUp && priorAnswer.includes(goal.followUp) && !SHOPPING.test(m)) {
      // Longevity narrows into one of the other wellness goals.
      const next = goal.id === "longevity" ? goalsIn(m).find(g => g.id !== "longevity") : undefined;
      if (next) return { kind: "goal", goals: [next], peptidesOnly: prior.peptidesOnly };
      return { kind: "goal", goals: [goal], facet, refined: true, peptidesOnly: prior.peptidesOnly };
    }
  }
  if (a.mentioned.length || a.continuation) return null;
  const intent = intentOf(a.message);
  if (intent?.kind === "goal" && (a.profile.duration || a.profile.area)) return null;
  return intent;
}

// ── Catalog matching ─────────────────────────────────────────────────────────

interface Doc {
  product: PeppyProduct;
  target: string;
  purposes: string[];
  overview: string;
  ingredients: string;
  all: string;
  tags: string[];
}

function docOf(product: PeppyProduct): Doc {
  const facts = getProductFacts(product.id);
  const pdp = facts?.pdp;
  const target = facts?.biologicalTarget ?? "";
  const purposes = [...(pdp?.formulatedFor ?? []), ...(pdp?.tags ?? [])];
  const overview = (pdp?.overview ?? []).join(" ") || product.summary;
  const ingredients = (facts?.composition?.length ? facts.composition : product.ingredients).join(", ");
  const tags = tagsFor(product.id);
  const family = tags.some(t => t === "collection:khavinson-cytomaxes") ? "cytomax" : tags.some(t => t === "collection:khavinson-cytogens") ? "cytogen" : "";
  const all = [product.name, target, purposes.join(" "), overview, ingredients, product.summary, family].join(" ");
  return { product, target, purposes, overview, ingredients, all, tags };
}

const isPeptide = (d: Doc) =>
  (d.tags.some(t => t.startsWith("collection:")) && d.product.id !== "revilab-pro-elements") || /\bpeptide/i.test(d.ingredients + " " + d.overview);

function score(d: Doc, goal: Goal, facet?: Facet): number {
  let s = 0;
  const tagged = !!goal.tag && d.tags.includes(goal.tag);
  const targetHit = goal.match.test(d.target);
  const purposeHits = d.purposes.filter(p => goal.match.test(p)).length;
  const overviewHit = goal.match.test(d.overview);
  // Relevance needs documentation of the product's purpose, not just an ingredient.
  if (!tagged && !targetHit && purposeHits === 0 && !(overviewHit && goal.id === "hair")) return 0;
  if (goal.id === "hair" && !targetHit && purposeHits === 0 && !overviewHit) return 0;
  if (tagged) s += 3;
  if (targetHit) s += 4;
  if (purposeHits) s += 2 + Math.min(purposeHits - 1, 2) * 1.5;
  if (d.purposes[0] && goal.match.test(d.purposes[0])) s += 1;
  if (overviewHit) s += 1;
  if (goal.match.test(d.product.name)) s += 2;
  // A product built around this goal outranks one that lists it among many.
  if (d.purposes.length && purposeHits / d.purposes.length >= 0.6) s += 1.5;
  if (facet) {
    const facetHit = d.purposes.some(p => facet.match.test(p)) || facet.match.test(d.target);
    if (facetHit) s += 5;
    else if (facet.match.test(d.all)) s += 2;
  }
  return s;
}

function familyOf(d: Doc): string {
  if (/topical/i.test(d.target)) return "topical";
  return d.tags.find(t => t.startsWith("collection:")) ?? (d.product.id.startsWith("mesotel") ? "mesotel" : "supplement");
}

function rank(catalog: Map<string, PeppyProduct>, goal: Goal, facet: Facet | undefined, peptidesOnly: boolean) {
  const out: { d: Doc; s: number }[] = [];
  for (const p of Array.from(catalog.values())) {
    if (!p.inStock || isHiddenProduct(p) || !(p.priceUSD > 0)) continue;
    if (p.id === "volustom" || p.id === "reviform-cocktail") continue;
    const d = docOf(p);
    if (peptidesOnly && !isPeptide(d)) continue;
    const s = score(d, goal, facet);
    if (s >= 4) out.push({ d, s });
  }
  out.sort((a, b) => b.s - a.s || a.d.product.name.localeCompare(b.d.product.name));
  return out;
}

/** Picks the most relevant products, preferring a different format when relevance is close. */
function pick(ranked: { d: Doc; s: number }[], max: number): Doc[] {
  const chosen: Doc[] = [];
  const pool = [...ranked];
  while (chosen.length < max && pool.length) {
    const families = new Set(chosen.map(familyOf));
    const top = pool[0].s;
    let i = pool.findIndex(c => !families.has(familyOf(c.d)) && c.s >= top - 2.5);
    if (i < 0) i = 0;
    chosen.push(pool.splice(i, 1)[0].d);
  }
  return chosen;
}

// ── Card copy ────────────────────────────────────────────────────────────────

const cleanIngredient = (raw: string) =>
  raw
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/\b(?:AA|AC|A)-\d+\b/g, "")
    .replace(/[®™]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const FILLER = /^(?:water|fructose|glycerin|see the full|licorice|propolis|mint|essential oils|dihydroquercetin)/i;

function keyIngredients(d: Doc, max = 3, goal?: Goal): string[] {
  const facts = getProductFacts(d.product.id);
  const list = facts?.composition?.length ? facts.composition : d.product.ingredients;
  const items = list.map(cleanIngredient).filter(i => i && !FILLER.test(i) && i.length <= 32);
  const peptides = items
    .filter(i => /peptide/i.test(i))
    .map(i => i.replace(/ peptide complex$/i, " peptides").replace(/^epiphysis/i, "Pineal"))
    .sort((x, y) => (goal ? Number(goal.match.test(y)) - Number(goal.match.test(x)) : 0));
  const others = items.filter(i => !/peptide/i.test(i));
  const chosen = peptides.length ? [...peptides.slice(0, others.length ? 2 : max), ...others] : others;
  return chosen.slice(0, max).map(i => toInlinePhrase(i));
}

const listOf = (xs: string[]) => (xs.length <= 1 ? xs.join("") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1]);

function formOf(d: Doc): string {
  const id = d.product.id;
  if (/topical/i.test(d.target)) return "Topical serum";
  if (d.tags.includes("collection:khavinson-cytomaxes")) return "Natural peptide complex";
  if (d.tags.includes("collection:khavinson-cytogens")) return "Synthetic short peptide";
  if (id.startsWith("revilab-sl-")) return "Sublingual peptide formula";
  if (id.startsWith("revilab-ml-")) return "Multi-peptide formula";
  if (id.startsWith("prime-peptide-")) return "Peptide and nutrient formula";
  if (id.startsWith("mesotel")) return "Choline-based liquid";
  if (id.startsWith("gpl-")) return "Multi-peptide formula";
  return "Nutritional formula";
}

/** Descriptions drawn from each product's own documentation where the ingredient list is sparse. */
const DESCRIPTIONS: Record<string, string> = {
  "revilab-anti-age-serum-5": "Topical peptide serum with hyaluronic acid, formulated for smoother, firmer and more hydrated-looking skin.",
  "prime-peptide-collagen": "Marine collagen with the IPH AEN peptide, vitamin C and biotin, formulated for skin firmness and elasticity.",
  "mesotel-beauty": "Choline-based formula with gotu kola, goji and zinc, designed for healthy-looking skin and antioxidant support.",
  "revilab-anti-age": "Carnosine, astaxanthin and alpha-lipoic acid formula designed around antioxidant support and healthy aging.",
  "anti-age-nb-activity": "Liquid concentrate with AA-9 and AA-3 peptide complexes, described for everyday energy and skin.",
  "anti-age-nb-health": "AA-3 and AA-1 peptide formula described for antioxidant support and protein structure with age.",
  imusil: "Nutritional formula designed for immune function and a healthy skin barrier.",
  "zinsil-t": "Zinc, glycine and vitamin B6 chewable tablet for immune function, restful sleep and healthy skin.",
  "prime-peptide-brain": "IPH AGAP peptide with magnesium, choline and GABA, formulated for memory and focus.",
  "prime-peptide-protect": "IPH REG and IPH EP peptides in a formula designed for normal melatonin levels and a calm mood.",
  "prime-peptide-joints": "IPH peptides with glucosamine, MSM and PEA, formulated for joint comfort and mobility.",
  "prime-peptide-omega": "Thymus-focused IPH peptide with omega fatty acids, formulated for normal immune function.",
  levain: "Blend of nine plant adaptogens designed for stress resilience and everyday energy.",
  felicita: "Mood-focused nutritional formula designed for a balanced mood and stress resilience.",
  mesotel: "Choline-based formula designed for the brain, liver and cardiovascular system with age.",
  "mesotel-neo": "Choline liquid with gotu kola, goji and resveratrol for the nervous and cardiovascular systems.",
  "mesotel-ultra": "Choline liquid with alpha-lipoic acid and brain and vascular peptide complexes.",
  "revilab-pro-elements": "Glycine, mineral and vitamin complex designed for everyday nutrition and vitality.",
  "gpl-femme": "Women's multi-peptide formula with pineal, brain, thyroid and ovarian peptide complexes.",
  "gpl-man": "Men's multi-peptide formula with pineal, brain, vascular and testicular peptide complexes.",
  "pinalex-tab": "Eye-focused tablet with lutein, astaxanthin, blueberry and the AA-6 peptide complex.",
  retisil: "Eye formula with lutein and zeaxanthin, designed for normal visual function.",
  digemax: "Digestive enzyme formula designed for comfortable digestion and nutrient absorption.",
  getrufline: "Chewable herbal formula designed for a healthy gut microbiome and digestive comfort.",
  likam: "Liver-focused formula designed for normal liver function and healthy bile flow.",
  reviplant: "Botanical formula designed for normal liver and immune function.",
  renefort: "Herbal formula with cowberry leaf, horsetail and magnesium for normal kidney function.",
  "alvenorm-forte": "Herbal liquid designed for the lungs and airways.",
  pangluin: "Pancreas-focused formula designed for normal energy metabolism.",
  revimite: "Iron and B vitamins with pomegranate and green tea extracts for everyday energy.",
  ensil: "Coenzyme Q10, L-carnitine and B vitamins formulated for cellular energy.",
};

function describe(d: Doc, goal: Goal, facet?: Facet): string {
  const id = d.product.id;
  const purpose = (facet && d.purposes.find(p => facet.match.test(p))) || d.purposes.find(p => goal.match.test(p)) || d.purposes[0];
  const purposeText = purpose ? toInlinePhrase(purpose.replace(/^The /, "the ")) : goal.label;
  let line: string;
  if (id === "prime-peptide-collagen" && goal.id === "hair") {
    line = "Marine collagen with the IPH AEN peptide and biotin, formulated for hair and nail strength.";
  } else if (DESCRIPTIONS[id]) {
    line = DESCRIPTIONS[id];
  } else if (d.tags.includes("collection:khavinson-cytomaxes") || d.tags.includes("collection:khavinson-cytogens")) {
    const tissue = khavinsonTissue(id) ?? cleanIngredient(d.ingredients.split(",")[0]).replace(/\s*peptide complex.*$/i, "").trim();
    const natural = d.tags.includes("collection:khavinson-cytomaxes");
    const head = natural ? "Natural " + toInlinePhrase(tissue) + " peptide complex" : "Synthetic " + toInlinePhrase(tissue) + " peptide";
    const others = d.purposes.filter(p => !p.toLowerCase().includes(tissue.toLowerCase()) && !tissue.toLowerCase().includes(p.toLowerCase()));
    const focus = (facet && others.find(p => facet.match.test(p))) || others.find(p => goal.match.test(p) && p.includes(" ")) || others.find(p => p.includes(" ")) || others[0];
    const f = focus ? toInlinePhrase(focus) : "";
    line = head + (f ? ", associated with " + (/\b(?:system|tract|rhythm|response)$/.test(f) ? "the " + f : f) : "") + ".";
  } else {
    const ing = keyIngredients(d, 3, goal);
    line = ing.length ? formOf(d) + " with " + listOf(ing) + ", designed for " + purposeText + "." : "";
  }
  if (line && isCompliantProductCopy(line) && line.length <= 150) return line;
  const curated = TOPICS.flatMap(t => t.products).find(p => p.id === id && isCompliantProductCopy(p.why));
  if (curated) return cardRelevance(curated.why);
  const identity = sentenceChunks(productIdentity(d.product, PRODUCT_EVIDENCE[id]?.lineage))[0] ?? "";
  const short = capitalizeFirst(identity.replace(d.product.name + " is ", ""));
  if (short && isCompliantProductCopy(short)) return short;
  const fallback = formOf(d) + " designed for " + purposeText + ".";
  return isCompliantProductCopy(fallback) ? fallback : formOf(d) + ".";
}

function card(d: Doc, goal: Goal, facet?: Facet): PeppyProductSuggestion {
  const curated = TOPICS.flatMap(t => t.products).find(p => p.id === d.product.id);
  const note = curated?.evidenceNote ?? PRODUCT_EVIDENCE[d.product.id]?.productNote ?? "";
  const evidenceNote = note && isCompliantEvidenceNote(note) ? note : "The finished product itself has not been tested in published trials.";
  return withCardFacts({ product: d.product, why: describe(d, goal, facet), evidenceNote }, curated);
}

function shownBefore(history: readonly PeppyHistoryTurn[]): Set<string> {
  const line = lastTurn(history, "assistant").match(/Products shown: ([^\n]+)/)?.[1] ?? "";
  return new Set(line.split(", ").map(s => s.trim()).filter(Boolean));
}

function base(a: Analysis, summary: string, extra: Partial<PeppyResponse>): PeppyResponse {
  return {
    mode: "fallback",
    summary,
    sections: [],
    research: [],
    followUps: [],
    suggestions: [],
    products: [],
    showDisclaimer: true,
    topics: a.topics.map(t => t.id),
    productIntent: "discovery",
    ...extra,
  };
}

/** A deterministic discovery answer, or null when the question isn't a broad shopping one. */
export function discoveryAnswer(a: Analysis, catalog: Map<string, PeppyProduct>): PeppyResponse | null {
  const intent = discoveryIntent(a);
  if (!intent) return null;

  if (intent.kind === "open") {
    const best = /\b(?:best|top|popular|seller)/i.test(a.message);
    const summary = best
      ? "The best fit depends on what you'd like to support, since each product is designed around a particular tissue or goal. Which area interests you most?"
      : "A good starting point is the area you'd most like to support. Most of our products are designed around a particular tissue or goal, so there isn't one universal place to begin. What are you most interested in?";
    return base(a, summary, {
      topics: [],
      goalChoices: GOAL_CHOICES,
      discoveryLink: { label: "Or explore popular products", href: POPULAR_LINK.href },
    });
  }

  const { goals, facet, refined, peptidesOnly } = intent;
  const names = Array.from(catalog.values()).map(p => p.name);
  const topics = [goals[0].topic, ...a.topics.map(t => t.id).filter(t => t !== goals[0].topic)];

  if (goals.length === 2) {
    const [g1, g2] = goals;
    const r1 = rank(catalog, g1, undefined, !!peptidesOnly);
    const r2 = rank(catalog, g2, undefined, !!peptidesOnly);
    const lead1 = pick(r1, 1);
    const lead2 = pick(r2.filter(r => !lead1.some(f => f.product.id === r.d.product.id)), 1);
    const taken = new Set([...lead1, ...lead2].map(d => d.product.id));
    const extra = pick([...r1, ...r2].filter(r => !taken.has(r.d.product.id)).sort((x, y) => y.s - x.s), 3 - taken.size);
    const products = [
      ...lead1.map(d => {
        const c = card(d, g1);
        return d.product.id === "prime-peptide-collagen" && g2.id === "hair"
          ? { ...c, why: "Marine collagen with the IPH AEN peptide and biotin, formulated for skin firmness and hair and nail strength." }
          : c;
      }),
      ...lead2.map(d => card(d, g2)),
      ...extra.map(d => card(d, r1.some(r => r.d === d) ? g1 : g2)),
    ].slice(0, 3);
    if (!products.length) return null;
    const summary = "These are the products whose manufacturers design them around " + g1.label + " or " + g2.label + ". Which of the two matters more to you right now?";
    return base(a, summary, { topics, products, discoveryLink: g1.link });
  }

  const goal = goals[0];
  const ranked = rank(catalog, goal, facet, !!peptidesOnly);
  if (!ranked.length) return null;
  let chosen = pick(ranked, 3);

  if (refined && facet && goal.id === "hair") {
    const summary = facet.label === "hair quality"
      ? "For hair quality, " + chosen[0].product.name + " is the option whose manufacturer describes it for hair strength."
      : "Thinning or shedding can have many causes, so a doctor or dermatologist is the best person to look into it. " + chosen[0].product.name + " is described for hair strength rather than new growth.";
    return base(a, summary, { topics, discoveryLink: goal.link });
  }
  if (refined && facet) {
    const before = shownBefore(a.history);
    const fresh = chosen.filter(d => !before.has(d.product.name));
    const lead = chosen[0];
    const summary = "For " + facet.label + ", " + lead.product.name + " is the closest match in our catalog: " + toInlinePhrase(describe(lead, goal, facet)) + "." +
      (chosen.length > 1 ? " " + listOf(chosen.slice(1).map(d => d.product.name)) + (chosen.length > 2 ? " are" : " is") + " also described for " + goal.label + "." : "");
    const safe = sanitizeAnswerProse(summary, names);
    if (safe.removed) return null;
    return base(a, safe.text, { topics, products: fresh.map(d => card(d, goal, facet)), discoveryLink: goal.link });
  }

  // Only highly relevant products: drop weak trailing matches.
  const top = ranked[0].s;
  chosen = chosen.filter(d => (ranked.find(r => r.d === d)?.s ?? 0) >= top * 0.5);
  const products = chosen.map(d => card(d, goal, facet));

  let summary: string;
  if (goal.id === "longevity" && /\bbest\b/i.test(a.message)) {
    const lead = chosen[0];
    summary = lead.product.name + " is one of the core products in our healthy-aging range." +
      " Aging involves many body systems, though, and no single " + (peptidesOnly ? "peptide" : "product") + " has been established as the best for slowing it.";
  } else if (goal.id === "hair") {
    summary = goal.intro + " " + listOf(chosen.map(d => d.product.name)) + (chosen.length > 1 ? " are" : " is") + " described by the manufacturer for hair strength.";
  } else if (goal.id === "thyroid") {
    const what = toInlinePhrase(describe(chosen[0], goal));
    const article = /^[aeiou]/i.test(what) ? "an " : "a ";
    summary = (chosen[0].product.id === "thyreogen" ? goal.intro + " It is " : chosen[0].product.name + " is ") + article + what + ".";
  } else if (facet) {
    summary = "For " + facet.label + ", these are the closest matches in our catalog based on what each manufacturer designed them for.";
  } else {
    summary = goal.intro;
  }
  if (goal.followUp && !facet) summary += " " + goal.followUp;
  const safe = sanitizeAnswerProse(summary, names);
  if (safe.removed) return null;
  return base(a, safe.text, { topics, products, discoveryLink: goal.link });
}

/** The category link for an organ-specific biology question. */
export function categoryLinkFor(topicId: string | undefined): DiscoveryLink | null {
  if (!topicId) return null;
  if (topicId === "bioregulators" || topicId === "khavinson-evidence") return BIOREGULATORS_LINK;
  const goal = GOALS.find(g => g.topic === topicId && g.id !== "hair");
  if (goal) return goal.link;
  if (topicId === "thymus") return GOALS.find(g => g.id === "immune")!.link;
  if (topicId === "epitalon") return BIOREGULATORS_LINK;
  return null;
}
