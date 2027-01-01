/**
 * Pepita curated knowledge: topics → direct answer, research, products, follow-ups.
 *
 * Writing rules (enforced by tests):
 *  - Answer the question first, specifically. Products are secondary.
 *  - Product `why` / `evidenceNote` lines are structure/function only (claims.ts).
 *  - Prose never ties a product name to a disease or to treat/cure/prevent language.
 *  - sourceIds must exist in research-registry.ts; product ids must exist in the catalog.
 *  - Product mappings follow each SKU's actual ingredients (e.g. Revilab ML 07 is the men's
 *    formula, ML 03 is brain/retina) — the old keyword map got several of these wrong.
 */
import type { AnswerSection, ProductFamily, SafetyNotice } from "./types.js";
import { AA_CONFLICTS_NOTE, AA_GLOSSARY_LIST } from "./revilab.js";

export interface TopicProduct {
  id: string;
  why: string;
  evidenceNote: string;
  /** Short tissue-target line for the compact card. */
  tissue?: string;
  family?: ProductFamily;
}

export interface Topic {
  id: string;
  label: string;
  patterns: RegExp[];
  summary: string;
  sections: AnswerSection[];
  sourceIds: string[];
  evidenceNote?: string;
  /** Live PubMed query used to supplement curated sources (server only). */
  pubmedQuery?: string;
  products: TopicProduct[];
  /**
   * symptom   — products may follow the answer for symptom/goal/product-finding questions
   * ingredient — at most one closely related product, as a secondary note
   * never     — evidence/explainer topics: no products
   */
  productPolicy: "symptom" | "ingredient" | "never";
  followUps: string[];
  suggestions: string[];
  safety?: SafetyNotice;
  /** Deeper science shown under "Learn more" (physiology, mechanisms, how the picks differ). */
  learnMore?: AnswerSection[];
  /** Fallback product cap for this topic (default 2); only for topics whose picks each serve a distinct reason. */
  maxProducts?: number;
  /** Ask follow-ups from the customer's missing memory slots (goal, duration, age, activity). */
  slotFollowUps?: boolean;
}

export const TOPICS: Topic[] = [
  {
    id: "fatigue",
    label: "Energy and tiredness",
    patterns: [
      /\b(tired\w*|fatigu\w*|exhaust\w*|low energy|no energy|lack of energy|more energy|energy levels?|(?<!cellular |mitochondrial )energy(?! (?:metaboli\w*|production))|sluggish|drained|wiped out|afternoon (?:slump|crash|dip)|crash(?:ing)? in the afternoon|run down|worn out|lethargic)\b/i,
    ],
    summary:
      "Ensil combines CoQ10, L-carnitine and B vitamins, nutrients involved in how cells make energy, while Revimite includes iron and B vitamins, which matter if a blood test shows your iron or B12 is low. Tiredness lasting more than 2–3 weeks is worth checking for low iron, B12 or thyroid changes.",
    sections: [
      {
        heading: "What usually drives it",
        body: "- **Sleep** — short, broken or poor-quality sleep, including snoring or waking unrefreshed, which can signal sleep apnea.\n- **Everyday factors** — meals, caffeine timing, dehydration and too little movement; a mild early-afternoon dip is normal body-clock behaviour.\n- **Medical causes** — low iron stores (especially with heavy periods or a plant-based diet), low B12, thyroid problems, low mood, and some medicines (antihistamines, beta-blockers, some antidepressants).",
      },
      {
        heading: "What the research says",
        body: "Iron helps tiredness only when iron stores are low: in a randomised trial of women with ferritin under 50 µg/L, iron reduced fatigue more than placebo. Ginseng has modest evidence for fatigue, mostly from small studies in people with chronic illness. CoQ10 is essential for cellular energy production, but supplementing mainly matters when levels are genuinely low.",
      },
      {
        heading: "When to get checked",
        body: "If tiredness lasts more than 2–3 weeks, ask your clinician about a basic blood panel (complete blood count, ferritin, TSH, B12, glucose). Go sooner if you also have unexplained weight loss, fever, night sweats, shortness of breath or persistent low mood.",
      },
    ],
    sourceIds: ["pmid:29624410", "pmid:24389208", "pmid:22777991"],
    evidenceNote:
      "Strongest evidence: iron when stores are low (randomised trial). Ginseng and CoQ10 evidence for everyday tiredness is modest.",
    pubmedQuery: "(fatigue OR tiredness) AND (ginseng OR coenzyme Q10 OR iron) AND randomized",
    products: [
      {
        id: "panaxod",
        why: "Built on Panax ginseng, the ingredient with the most research for everyday tiredness among our formulas.",
        evidenceNote:
          "Ginseng itself has modest, mixed evidence; Panaxod as a finished formula hasn't been tested in published trials.",
      },
      {
        id: "ensil",
        why: "Combines CoQ10, L-carnitine, nicotinamide and B vitamins — nutrients involved in cellular energy metabolism.",
        evidenceNote:
          "Evidence is for the individual ingredients, mainly when levels are low; the Ensil formula itself hasn't been studied.",
      },
      {
        id: "revimite",
        why: "Includes iron and B vitamins (B1, B6, B12), which matter if a blood test shows your iron or B12 is low.",
        evidenceNote:
          "Only worth considering after testing — extra iron doesn't help, and can be harmful, when your levels are normal.",
      },
      {
        id: "anti-age-nb-activity",
        why: "Described in its line as an energy concentrate for everyday vitality and cellular energy metabolism.",
        evidenceNote:
          "No published trials of this formula; evidence for its ingredients is mostly lab and small human work.",
      },
      {
        id: "revilab-pro-elements",
        why: "A mineral and vitamin base (magnesium, zinc, calcium, B6, D3) for everyday nutritional upkeep.",
        evidenceNote:
          "Minerals and vitamins mainly help when intake is low; this formula itself hasn't been tested in published trials.",
      },
    ],
    maxProducts: 2,
    productPolicy: "symptom",
    followUps: ["How long has the tiredness been going on, and is it mainly in the afternoon or all day?", "How are you sleeping — roughly how many hours, and do you snore or wake up unrefreshed?", "Do you have heavy periods, follow a plant-based diet, or take any regular medicines?"],
    suggestions: [
      "How can I sleep better?",
      "Tell me about Ensil",
      "Is ginseng safe with my medications?",
      "Do Khavinson peptides actually work in humans?",
    ],
    safety: {
      level: "info",
      title: "Worth knowing",
      body: "Ginseng can interact with blood thinners and diabetes medicines and may disturb sleep if taken late in the day. Don't take iron unless a test shows you need it.",
    },
  },
  {
    id: "sleep",
    label: "Sleep",
    patterns: [
      /\b(sleep\w*|insomnia|can'?t sleep|cannot sleep|trouble sleeping|fall(?:ing)? asleep|stay(?:ing)? asleep|wak(?:e|ing) up (?:at night|in the night|at \d)|night waking|circadian|jet ?lag|bedtime|restless nights?)\b/i,
    ],
    summary:
      "Endoluten is a natural pineal gland peptide complex; the pineal gland releases melatonin at night to keep the body clock in step with light and dark, and researchers have investigated whether these peptides support the gland's own melatonin rhythm rather than adding the hormone. Pinealon is a synthetic brain peptide studied for protecting nerve cells, but direct sleep evidence in people is limited.",
    sections: [
      {
        heading: "What the research says",
        body: "In small studies from Khavinson's group, the pineal preparations Epithalamin and Epitalon restored night-time melatonin release in older monkeys and older adults, and an injectable pineal extract almost doubled a night-time melatonin marker in 55 older adults with low output. These studies measured hormone levels, not how well people slept. Melatonin taken as a supplement has better sleep data, but the effect is modest: a meta-analysis of 19 trials found people fell asleep about 7 minutes faster and slept about 8 minutes longer.",
      },
      {
        heading: "When to get checked",
        body: "Loud snoring, gasping at night, or daytime sleepiness despite enough time in bed needs a sleep study, not a supplement. Ongoing low mood, pain or medicines can also drive poor sleep.",
      },
    ],
    learnMore: [
      {
        heading: "How the pineal gland, melatonin and the body clock fit together",
        body: "The body's master clock in the hypothalamus reads light coming in through the eyes and signals the pineal gland to release melatonin after dark. Melatonin tells tissues that it's night, which helps line up sleep timing, body temperature and hormone rhythms. Night-time melatonin output tends to fall with age, and Khavinson's group studied pineal peptides as a way of supporting the gland's own rhythm rather than replacing the hormone.",
      },
      {
        heading: "Endoluten vs taking melatonin",
        body: "A melatonin supplement adds the hormone directly and acts within hours, so it's mainly used for timing problems such as jet lag. Endoluten is a pineal gland peptide complex taken as a course; it contains no melatonin, and the idea researchers have investigated is a slower effect on the gland's own function. That idea rests on small melatonin-level studies, not on sleep trials.",
      },
      {
        heading: "Endoluten, Epitalon and Pinealon are different things",
        body: "Endoluten is a natural pineal gland peptide complex (A-8) sold by Pure Fire. Epitalon is a synthetic four-amino-acid peptide, Ala-Glu-Asp-Gly (AEDG), first identified in pineal extract research; Pure Fire doesn't sell it. Pinealon is a synthesized brain peptide complex (AC-5) for the nervous system, studied in cell and animal work for neuroprotection and oxidative stress; it's sometimes discussed for sleep, but direct human sleep evidence is limited. Research note (literature, not the label): related papers describe the EDR tripeptide (Glu-Asp-Arg).",
      },
      {
        heading: "Course directions: manufacturer vs research",
        body: "Endoluten's directions: adults take 1 capsule once every three days, in the morning or at midday, or as directed by your doctor or healthcare practitioner, for a course of 20 days to 2 months; the 20- and 60-capsule packs are the same complex in different quantities. The research studies used injectable pineal preparations, so their schedules don't carry over to the capsules.",
      },
    ],
    sourceIds: ["pmid:17969590", "pmid:11524632", "pmid:21978084", "pmid:28849889", "pmid:23691095"],
    evidenceNote:
      "Pineal peptides: small human and animal studies of melatonin levels, not sleep outcomes. Pinealon: cell studies. Melatonin: meta-analysis, modest benefit.",
    pubmedQuery: "(epithalamin OR epitalon OR pineal peptide) AND melatonin",
    products: [
      {
        id: "endoluten",
        why: "Pineal gland peptides, researched for supporting the gland's own night-time melatonin rhythm rather than adding melatonin.",
        tissue: "Pineal gland: melatonin and circadian rhythm",
        evidenceNote:
          "Pineal peptide research is mostly small Russian studies of injectable extracts measuring melatonin; Endoluten itself has no published sleep trial.",
      },
      {
        id: "pinealon",
        why: "A brain peptide complex (AC-5) for the nervous system, studied for neuroprotection; its link to sleep is not established.",
        tissue: "Brain and nervous system (secondary for sleep)",
        evidenceNote:
          "Sometimes discussed for sleep, but the research is cell and animal work; direct human sleep evidence is limited.",
      },
    ],
    maxProducts: 2,
    productPolicy: "symptom",
    followUps: ["How is Endoluten different from Epitalon and Pinealon?", "How is an Endoluten course structured?", "How is a pineal peptide different from taking melatonin?"],
    suggestions: [
      "How is Endoluten different from Epitalon?",
      "How is a pineal peptide different from taking melatonin?",
      "How is an Endoluten course structured?",
      "What is Pinealon?",
    ],
    safety: {
      level: "info",
      title: "Worth knowing",
      body: "Melatonin can cause next-day grogginess. People taking blood thinners or with epilepsy should only use it under medical supervision (NCCIH).",
    },
  },
  {
    id: "joints",
    label: "Joints and cartilage",
    patterns: [
      /\b(joints?|knees?|hips?|ankles?|cartilage|stiff(?:ness)?|achy|aching|ache|mobility|connective tissue|running pain|hurts? when i run|sore when i run)\b/i,
    ],
    summary:
      "Sigumir is a natural cartilage and bone peptide complex intended to signal cartilage cells, while Prime Peptide Joints pairs IPH peptides with glucosamine and MSM, and Prime Peptide Collagen adds marine collagen with vitamin C and copper for connective tissue. They differ in formulation: a tissue-specific peptide course versus daily structural nutrients, and collagen has its own controlled-trial research.",
    sections: [
      {
        heading: "See a clinician or physio if",
        body: "the joint swells, locks or gives way, looks red or feels hot, hurts at night or at rest, or the pain persists after 2–3 weeks.",
      },
    ],
    learnMore: [
      {
        heading: "How cartilage keeps itself going",
        body: "Joint cartilage is a slow-turnover tissue. Chondrocytes keep making type II collagen and proteoglycans while enzymes break the old matrix down, and with age, heavy load or injury that balance can tip toward breakdown. Because cartilage has no blood vessels, nutrients and signals reach it through the synovial fluid, which is why researchers are interested in small molecules that can carry a signal to these cells.",
      },
      {
        heading: "What peptide bioregulation is investigating",
        body: "Khavinson's group proposes that short peptides (two to four amino acids) can enter cells and bind DNA regions that regulate tissue-specific genes. For cartilage the key sequence is AED (Ala-Glu-Asp, also called T-31). In lab work, AED and related peptides shifted ageing-related gene expression in human bone-marrow stem cells, and in ageing rats a cartilage extract and T-31 limited bone-density loss. A 2023 review maps how peptides can steer stem cells toward becoming cartilage cells. These are mechanistic, cellular and animal findings: they point to a plausible pathway, and human outcome trials of these peptides are the next step the field needs.",
      },
      {
        heading: "How the three picks differ",
        body: "Sigumir is a Khavinson Cytomax: a natural peptide complex from cartilage and bone tissue, taken as a course; Cartalax is its lab-made counterpart, the single synthesized AED cartilage tripeptide (complex AC-4). Prime Peptide Joints is a multi-ingredient formulation: the IPH AEN and IPH ESM peptide complexes plus liposomal glucosamine, MSM and PEA, so it combines a peptide signal with conventional joint nutrients taken daily. Prime Peptide Collagen is built on marine collagen with the IPH AEN peptide, vitamin C, copper and calcium, aimed more broadly at connective tissue, skin and nails.",
      },
      {
        heading: "Conventional joint supplements, judged on their own",
        body: "Collagen and glucosamine are a separate evidence story from bioregulators. Oral collagen has controlled clinical trials: a meta-analysis of placebo-controlled trials found a modest improvement in overall joint symptom scores and stiffness. Glucosamine and chondroitin were tested in the large GAIT trial, where they did no better than placebo for knee pain overall.",
      },
    ],
    sourceIds: ["pmid:32399807", "pmid:18306703", "pmid:37176122", "pmid:30368550", "pmid:16495392", "ref:niams-oa", "ref:nccih-glucosamine"],
    evidenceNote:
      "Cartilage bioregulator peptides: mechanistic, cellular and animal research. Collagen: controlled clinical trials (meta-analysis, modest effect). Glucosamine/chondroitin: a large controlled trial with no overall benefit for knee pain.",
    pubmedQuery: "(collagen peptide OR cartilage peptide) AND joint AND randomized",
    maxProducts: 3,
    slotFollowUps: true,
    products: [
      {
        id: "sigumir",
        family: "khavinson",
        tissue: "Cartilage and bone bioregulator (natural extract)",
        why: "A Khavinson Cytomax: a natural peptide complex from cartilage and bone tissue, believed to support normal joint and spine function. Unlike Cartalax's single lab-made tripeptide, it is a natural tissue extract.",
        evidenceNote:
          "Researchers have investigated organ-derived cartilage peptides in cell and animal work; Sigumir as a finished product has no published human trials.",
      },
      {
        id: "prime-peptide-joints",
        family: "prime-peptide",
        tissue: "Cartilage and joint formula (peptides + glucosamine, MSM)",
        why: "A Prime Peptide formulation pairing the IPH AEN and IPH ESM peptide complexes with liposomal glucosamine, MSM and PEA for daily joint and cartilage support.",
        evidenceNote:
          "Its glucosamine has controlled trials with mixed results; the full formula hasn't been tested in published trials.",
      },
      {
        id: "prime-peptide-collagen",
        family: "prime-peptide",
        tissue: "Connective tissue: marine collagen + IPH AEN peptide",
        why: "Marine collagen, the joint supplement with the most controlled-trial data, plus the IPH AEN peptide, vitamin C and copper for collagen-rich connective tissue.",
        evidenceNote:
          "Collagen trials used various products and amounts; this formula itself hasn't been tested.",
      },
      {
        id: "cartalax",
        family: "khavinson",
        tissue: "Cartilage bioregulator (AED tripeptide)",
        why: "A Khavinson cytogen: the synthesized cartilage tripeptide Ala-Glu-Asp (complex AC-4), a single organ-specific signal for cartilage and connective-tissue metabolism.",
        evidenceNote:
          "The AED peptide has been studied in human stem cells and in ageing rats; Cartalax as a finished product has no published human trials.",
      },
      {
        id: "revilab-ml-09",
        family: "revilab",
        tissue: "Cartilage and vascular-wall peptide complexes",
        why: "A Revilab complex pairing cartilage and vascular-wall peptide complexes with chondroitin sulfate and omega-3s for joint and connective-tissue support.",
        evidenceNote:
          "Chondroitin has mixed trial results; the full formula hasn't been studied in published trials.",
      },
      {
        id: "revilab-sl-04",
        family: "revilab",
        tissue: "Cartilage, muscle and immune peptide complexes",
        why: "Sublingual Revilab blend of cartilage, muscle and immune peptide complexes for the musculoskeletal system.",
        evidenceNote:
          "Cartilage peptide research is cell and animal work; Revilab SL 04 hasn't been tested in published trials.",
      },
    ],
    productPolicy: "symptom",
    followUps: ["Would a comparison of Sigumir and Cartalax help?"],
    suggestions: [
      "Does Cartalax help joints?",
      "Do Khavinson peptides actually work in humans?",
      "Is it safe with blood thinners?",
      "What should a 50-year-old man take?",
    ],
  },
  {
    id: "epitalon",
    label: "Epitalon and the pineal gland",
    patterns: [
      /\b(epitalon|epithalon|epitalone|epithalamin\w*|aedg|ala-glu-asp-gly|pineal|epiphys\w*|telomer\w*|telomerase)\b/i,
    ],
    summary:
      "Epitalon is a synthetic peptide made of four amino acids (Ala-Glu-Asp-Gly), modelled on a pineal gland extract studied by Khavinson's group. Researchers have investigated it mainly for melatonin rhythm and how cells age. Pure Fire doesn't sell Epitalon; the related natural pineal peptide complex is shown below.",
    sections: [
      {
        heading: "What the research shows",
        body: "- **Cells:** added to human fibroblasts in a dish, it switched on telomerase and lengthened telomeres — a lab finding that hasn't been shown in people.\n- **Animals:** in mice it didn't change average lifespan but modestly raised maximum lifespan; the pineal extract lengthened lifespan in flies, some mice and rats.\n- **Humans:** small studies reported higher night-time melatonin in older adults, and a 12-year randomised study of the injectable extract Epithalamin in older adults with heart disease reported lower mortality.\n- **Chemistry:** AEDG has been detected inside the natural pineal extract, which links the two.",
      },
      {
        heading: "What's uncertain",
        body: "Almost all studies come from one research network, many in Russian, with small samples and limited blinding. Most human work used injectable extracts rather than oral products, and there are no large independent trials. Telomere and lifespan results should not be read as proven effects in people.",
      },
      {
        heading: "Epitalon vs Endoluten",
        body: "Pure Fire doesn't sell synthetic Epitalon. Endoluten is a natural pineal peptide complex (A-8) from the same research tradition, which the catalog describes as an analogue of Epithalamin. Evidence about the ingredient lineage is not evidence about a finished product.",
      },
    ],
    sourceIds: ["pmid:17969590", "pmid:29124531", "pmid:12937682"],
    evidenceNote:
      "Mostly cell and animal research plus small, single-network human studies; no large independent trials.",
    pubmedQuery: "epitalon OR epithalamin",
    products: [
      {
        id: "endoluten",
        why: "Pure Fire's closest product: a natural pineal gland peptide complex (A-8) from the Khavinson tradition.",
        evidenceNote:
          "It isn't synthetic Epitalon, and Endoluten itself has no published human trials.",
      },
    ],
    productPolicy: "ingredient",
    followUps: [],
    suggestions: [
      "Do Khavinson peptides actually work in humans?",
      "Can I take Endoluten with melatonin?",
      "How do peptide bioregulators work?",
      "Tell me about Endoluten",
    ],
  },
  {
    id: "thymus",
    label: "Thymus peptides and immune function",
    patterns: [
      /\b(thymus|thymic|thymalin|thymogen|vilon|t[- ]cells?)\b/i,
    ],
    summary:
      "Vladonix is a natural thymus peptide complex related to the Russian preparation Thymalin; the thymus is the gland where T cells mature, and it shrinks with age. Researchers have investigated thymus peptides in human blood stem cells and immune-cell cultures, where they shifted T-cell development and immune-signalling genes. Crystagen is the synthesized thymus peptide alternative.",
    sections: [
      {
        heading: "What the research shows",
        body: "- **Humans:** in a 6–8-year study of 266 older adults, injectable Thymalin (alone or with Epithalamin) was linked to fewer respiratory illnesses and lower mortality — but the trial is small, old and run by the developers.\n- **Lab:** Thymalin and its active dipeptides (KE and EW) shift immune-cell maturation markers and inflammatory signalling in cell cultures.\n- Thymalin has also been used as an add-on in Russian hospital care; those small studies don't tell us what oral supplements do.",
      },
      {
        heading: "What's uncertain",
        body: "The human studies used injected pharmaceutical extracts. Whether oral thymus peptide products change immune function in healthy people hasn't been tested in independent trials.",
      },
      ],
    sourceIds: ["pmid:33237528", "pmid:37686182", "pmid:35408963"],
    evidenceNote:
      "One small, older human trial of injectable extracts plus lab studies; no trials of oral products.",
    pubmedQuery: "thymalin OR thymus peptide Khavinson",
    products: [
      {
        id: "vladonix",
        why: "A natural thymus peptide complex (A-6); the catalog describes it as an analogue of Thymalin, for healthy immune function.",
        evidenceNote:
          "Thymalin research used injections; Vladonix itself hasn't been tested in published human trials.",
      },
      {
        id: "crystagen",
        why: "A synthesized thymus peptide (cytogen) the catalog describes for immune support during periods of stress.",
        evidenceNote:
          "Evidence for thymic peptides is mostly lab work; Crystagen as a product has no published trials.",
      },
      {
        id: "prime-peptide-omega",
        why: "Thymus-focused peptide formula with omega-3-6-9 fatty acids from the Prime Peptide line.",
        evidenceNote:
          "Its thymus peptide data is the manufacturer's lab and animal work; no independent human trials.",
      },
    ],
    productPolicy: "ingredient",
    followUps: [],
    suggestions: [
      "Do Khavinson peptides actually work in humans?",
      "What is Epitalon?",
      "Tell me about Vladonix",
      "What should a 50-year-old man take?",
    ],
  },
  {
    id: "course-protocols",
    label: "Preventive vs restorative protocols",
    patterns: [
      /\b(prevent\w*|maintenance|prophyla\w*)\b.*\b(restor\w*|intensive|recover\w*)\b/i,
      /\b(restor\w*|intensive)\b.*\b(prevent\w*|maintenance|prophyla\w*)\b/i,
      /\b(peptide|bioregulator|cytomax\w*|cytogen\w*)s? (?:course|protocol)s?\b.*\b(repeat|how often|how long|length)\b/i,
    ],
    summary:
      "Khavinson bioregulators are taken as courses rather than every day, and each product has its own manufacturer directions, so a schedule is never borrowed from another product. A preventive-style course usually runs about a month followed by a break, while restorative use extends or repeats courses. These are manufacturer guidance, not clinically tested regimens; the cards show each product's directions.",
    sections: [
      {
        heading: "Check with your doctor first if",
        body: "you take medicines, are pregnant or breastfeeding, or have an ongoing health condition.",
      },
    ],
    learnMore: [
      {
        heading: "How a standard course is framed",
        body: "In the manufacturer directions (peptideproduct.com and the institute's own store), most capsule Cytomaxes and Cytogens follow one shape: 1–2 capsules with meals for about a month, a break, then sometimes a repeat course a few months to a year later. Each product's card shows its own label directions. These are label directions, not schedules compared against each other in trials.",
      },
      {
        heading: "What the directions say about restoring function",
        body: "The institute store's directions say the course can be extended and combined with bioregulators for other organs when the body is weakened or several systems are involved, and suggest 2–3 courses a year for long-standing concerns, after talking with a doctor. They don't set a separate, higher 'restorative' dose.",
      },
      {
        heading: "Why schedules aren't interchangeable",
        body: "Some products follow a very different rhythm from the usual twice-daily pattern; the pineal Cytomax shown below, for example, is taken once every few days. Where sources print different frequencies for the same product, each product card shows only its verified label directions rather than a blended regimen.",
      },
    ],
    sourceIds: [],
    evidenceNote:
      "Course framing comes from manufacturer directions; no trials have compared preventive and restorative schedules.",
    pubmedQuery: "Khavinson peptide bioregulator course",
    products: [
      {
        id: "cartalax",
        family: "khavinson",
        tissue: "Cartilage bioregulator (AED tripeptide)",
        why: "A Cytogen whose directions show the standard course shape: 10–30 days, then repeat every 3–6 months.",
        evidenceNote:
          "The AED peptide has been studied in human stem cells and in ageing rats; Cartalax as a finished product has no published human trials.",
      },
      {
        id: "endoluten",
        family: "khavinson",
        tissue: "Pineal gland bioregulator (natural extract)",
        why: "A Khavinson Cytomax from the pineal gland, with its own course directions.",
        evidenceNote:
          "Pineal peptide preparations have been studied for night-time melatonin; Endoluten as a finished product has no published human trials.",
      },
    ],
    productPolicy: "symptom",
    maxProducts: 2,
    followUps: ["Which body system or product are you thinking about?", "Is your goal prevention, or getting back to normal function?", "Would you like one product's documented course spelled out?"],
    suggestions: [
      "Cytogens vs Cytomaxes?",
      "What does peptide research show?",
    ],
  },
  {
    id: "khavinson-evidence",
    label: "Do Khavinson peptides work?",
    patterns: [
      /\b(khavinson|bioregulators?|peptides?|cytomax\w*|cytogens?)\b.*\b(work|works|working|effective|evidence|proof|proven|legit|scam|real|science|studies|research|trials?)\b/i,
      /\b(work|works|effective|evidence|proof|legit|scam)\b.*\b(khavinson|bioregulators?|cytomax\w*|cytogens?)\b/i,
    ],
    summary:
      "Researchers have investigated Khavinson peptides in cell cultures, ageing animals and older adults given the original injectable preparations. This work suggests short peptides may act as signals that influence gene activity in specific tissues. Most of it comes from Khavinson's own network, so independent controlled trials of the oral products are still needed.",
    sections: [
      {
        heading: "How to read product claims",
        body: "Treat headline numbers in marketing as early research, not proof. If you try a bioregulator, do it with your clinician's knowledge, track something you can measure, and stop if you notice side effects.",
      },
    ],
    learnMore: [
      {
        heading: "Mechanistic and cellular research",
        body: "Computer-modelling work (\"Systematic search for structural motifs of peptide binding to double-stranded DNA\") found a small set of dipeptides that could bind specific DNA sequences. The group's review \"Peptide Regulation of Gene Expression: A Systematic Review\" summarises cell studies proposing that 2–7 amino-acid peptides enter cell nuclei and influence gene expression, and a review of POT and LAT carriers explains how di- and tripeptides are carried into cells, which is why oral use is considered plausible.",
      },
      {
        heading: "Animal research",
        body: "Ageing-animal studies looked at hormone rhythms and tissue markers. For example, synthetic Epitalon raised evening melatonin and normalised the cortisol rhythm in old rhesus monkeys, in a very small, injected-peptide study.",
      },
      {
        heading: "Human research",
        body: "The developers' clinical review \"[Peptide bioregulators: the new class of geroprotectors. Message 2. Clinical studies results]\" summarises studies in which older adults received injectable preparations such as Thymalin and Epithalamin over several years. Independent groups have reported small comparative studies too, such as \"[Comparative analysis of different methods of geroprotection]\" (Myakotnykh et al., 2016), which included Vesugen and Pinealon in 110 people.",
      },
      {
        heading: "Where the uncertainty sits",
        body: "The human studies were small, mostly from one network, often Russian-language, and rarely describe randomisation or blinding in detail. They used injectables, and no published controlled trial has tested the oral capsules sold today, so product directions are manufacturer guidance rather than trial-tested regimens.",
      },
    ],
    sourceIds: [
      "pmid:31598715",
      "pmid:34834147",
      "pmid:35887081",
      "pmid:11524632",
      "pmid:24003726",
    ],
    evidenceNote:
      "Mechanistic, cellular and animal work plus small human studies of injectable preparations, mostly from one network; no controlled trials of the oral products yet.",
    pubmedQuery: "Khavinson peptide bioregulator",
    products: [],
    productPolicy: "never",
    followUps: [],
    suggestions: [
      "What is Epitalon?",
      "What does the thymus peptide do?",
      "How do peptide bioregulators work?",
      "Does Cartalax help joints?",
    ],
  },
  {
    id: "bioregulators",
    label: "How peptide bioregulators work",
    patterns: [
      /\b(bioregulators?|cytomax\w*|cytogens?|short peptides?|peptide bioregulat\w*|how (?:do|does) (?:the )?peptides? work|what are peptides?)\b/i,
      /\bkhavinson(?:'s)? peptides?\b/i,
      /\bpeptides?\b.{0,40}\b(?:gene expression|genes?|dna|epigenetic\w*|cell nuclei|chromatin)\b|\b(?:gene expression|dna|epigenetic\w*)\b.{0,40}\bpeptides?\b/i,
      /\bnatural\b.{0,20}\bsynthetic\b.{0,20}\bpeptides?\b|\bsynthetic\b.{0,20}\bnatural\b.{0,20}\bpeptides?\b/i,
    ],
    summary:
      "Peptide bioregulators are very short chains of amino acids, usually two to four. Khavinson's group proposes that they act as signals to specific tissues, influencing which genes cells switch on. Cytomaxes are natural complexes extracted from young animal organs, Cytogens are synthesized copies of key short peptides, and Revilab formulas blend several peptides with vitamins and plant extracts.",
    sections: [
      {
        heading: "The proposed mechanism",
        body: "Lab studies show short peptides can enter cell nuclei and interact with DNA and histone proteins, changing gene expression. Gut transporters (PEPT1/PEPT2) can carry di- and tripeptides into the body, which makes oral use plausible.",
      },
      {
        heading: "What's established vs not",
        body: "Established: short peptides are biologically active in cells. Not established: that oral bioregulator products reach their target organ in meaningful amounts, or that they change health outcomes in healthy people — independent trials are lacking.",
      },
      {
        heading: "How they're typically used",
        body: "In courses (often 10–30 days, repeated a few times a year) matched to a body system. That schedule comes from the manufacturer, not from comparative trials.",
      },
    ],
    sourceIds: [
      "pmid:34834147",
      "pmid:35887081",
      "pmid:31598715",
      "pmid:12374906",
      "pmid:19830585",
    ],
    evidenceNote:
      "Mechanism supported by lab and modelling studies; clinical evidence for oral products is lacking.",
    pubmedQuery: "short peptides gene expression Khavinson",
    products: [],
    productPolicy: "never",
    followUps: [],
    suggestions: [
      "Do Khavinson peptides actually work in humans?",
      "What is Epitalon?",
      "What does the thymus peptide do?",
      "Which Pure Fire product for sleep?",
    ],
  },
  {
    id: "eyes",
    label: "Eye health",
    patterns: [
      /\b(eyes?|eyesight|vision|visual|sight|retina\w*|macula\w*|lutein|zeaxanthin|screen strain|eye strain|dry eyes?)\b/i,
    ],
    summary:
      "Visoluten is a natural eye-tissue peptide complex intended to signal retinal cells, while Revilab ML 03 combines brain, retina and vascular-wall peptides with lutein, zeaxanthin and astaxanthin. They differ in formulation: a single-tissue peptide course versus a daily formula with carotenoids, which have the larger human research base. Any sudden change in vision should be checked the same day.",
    sections: [
      {
        heading: "What the research says",
        body: "In the large AREDS2 trial, adding lutein + zeaxanthin to the AREDS formula didn't further slow progression overall, but they became the recommended replacement for beta-carotene, which raised lung-cancer risk in former smokers. Retinal peptide research (Epitalon, Retinalamin) comes from small Russian studies of injectable drugs in people with retinal conditions; it hasn't been tested as an oral supplement for healthy eyes.",
      },
      {
        heading: "Get checked the same day if",
        body: "you notice sudden vision loss, a curtain or shadow over your vision, new flashes or a shower of floaters, a painful red eye, or double vision.",
      },
    ],
    sourceIds: ["pmid:30859383", "pmid:12195242", "pmid:23644932", "ref:nei-areds"],
    evidenceNote:
      "Lutein/zeaxanthin: large randomised trial in people at risk of AMD. Retinal peptides: small Russian studies of injectable drugs.",
    pubmedQuery: "(retinalamin OR retina peptide OR epitalon) AND retina AND Khavinson",
    products: [
      {
        id: "visoluten",
        why: "A natural eye-tissue peptide complex (A-11) the catalog describes for retina, ciliary muscle and conjunctiva support.",
        evidenceNote:
          "Related studies used injectable retinal drugs; Visoluten isn't indexed in PubMed and has no published trials.",
      },
      {
        id: "revilab-ml-03",
        why: "Combines brain, retina and vascular-wall peptide complexes with lutein, zeaxanthin, astaxanthin and omega-3s.",
        evidenceNote:
          "Ingredient evidence varies; the formula itself hasn't been studied in published trials.",
      },
      {
        id: "retisil",
        why: "An eye-focused liquid with bilberry, lingonberry, rosehip and grape seed extracts and zinc.",
        evidenceNote:
          "Retisil as a finished formula hasn't been tested in published trials.",
      },
      {
        id: "pinalex-tab",
        why: "An eye-focused tablet: lutein, astaxanthin, blueberry and taurine with the KE peptide complex (AA-6).",
        evidenceNote:
          "Lutein is a well-studied eye nutrient; Pinalex Tab as a finished product has no published human trials.",
      },
      {
        id: "revilab-sl-02",
        why: "Sublingual blend of retina, brain and vascular-wall peptide complexes.",
        evidenceNote:
          "Retina peptide research is mostly cell and animal work; Revilab SL 02 hasn't been tested in published trials.",
      },
    ],
    maxProducts: 2,
    productPolicy: "symptom",
    followUps: ["Is this about general eye health, screen strain, or an eye condition you've been diagnosed with?", "Have you noticed any recent change in your vision?"],
    suggestions: [
      "Tell me about Visoluten",
      "Do Khavinson peptides actually work in humans?",
      "What is Epitalon?",
      "What should a 50-year-old man take?",
    ],
  },
  {
    id: "heart",
    label: "Heart and circulation",
    patterns: [
      /\b(heart|cardio\w*|circulation|blood vessels?|vascular|veins?|arter\w*|blood flow|omega-?3s?|fish oil)\b/i,
    ],
    summary:
      "Ventfort is a natural blood-vessel peptide complex, and Revilab ML 04 combines heart-muscle, vascular-wall and pineal peptides with resveratrol, rutin and omega-3s. Researchers have investigated vascular peptides in ageing vessel-wall cells and old rats, where they raised cell-renewal markers. They differ in formulation: a single-tissue course versus a daily multi-peptide formula; chest pain or pressure needs urgent care.",
    sections: [
      {
        heading: "What the research says about peptides",
        body: "Vascular peptide research from Khavinson's group is mostly cell and animal work — for example, renewal markers in ageing vessel cells and more microvessels in old rats. The main human signal is a 12-year study of the pineal extract Epithalamin in older adults with heart disease, which wasn't a vascular peptide and was injected.",
      },
      {
        heading: "Omega-3s",
        body: "Fish oil is well studied. It can have antiplatelet effects at high doses, so mention it to your doctor if you take blood thinners.",
      },
      {
        heading: "Seek urgent care for",
        body: "chest pain or pressure, new shortness of breath, fainting, or a racing heartbeat with dizziness.",
      },
    ],
    sourceIds: ["pmid:25408528", "pmid:27383168", "pmid:36611900", "ref:ods-omega3"],
    evidenceNote:
      "Vascular peptides: cell and animal studies. Omega-3s: extensive but mixed evidence for healthy people.",
    pubmedQuery: "(cardiogen OR vascular peptide OR vesugen) AND Khavinson",
    products: [
      {
        id: "ventfort",
        why: "A natural blood-vessel peptide complex (A-3) the catalog describes for healthy blood vessels and circulation.",
        evidenceNote:
          "Vascular peptide evidence comes from cell and animal studies; Ventfort itself has no published human trials.",
      },
      {
        id: "revilab-ml-04",
        why: "Combines heart-muscle, vascular-wall and pineal peptide complexes with resveratrol, rutin and omega-3s for cardiovascular function.",
        evidenceNote:
          "Peptide research is mostly cell and animal work; Revilab ML 04 hasn't been tested in published trials.",
      },
      {
        id: "chelohart",
        why: "A natural heart-muscle peptide complex (A-14) the catalog describes for heart muscle cell support.",
        evidenceNote:
          "Evidence is limited to related lab research; Chelohart itself has no published human trials.",
      },
      {
        id: "olecap",
        why: "Salmon and flaxseed oil providing omega-3s (EPA, DHA and ALA), which support normal heart function.",
        evidenceNote:
          "Omega-3 research is extensive but mixed for healthy people; Olecap as a formula hasn't been studied.",
      },
      {
        id: "revilab-sl-01",
        why: "Sublingual blend of vascular-wall and heart-muscle peptide complexes for the cardiovascular system.",
        evidenceNote:
          "No published trials of Revilab SL 01 itself.",
      },
      {
        id: "vesugen",
        why: "A vascular peptide complex for healthy blood vessels and circulation.",
        evidenceNote:
          "A small Russian clinical study used the vascular tripeptide; the oral product itself hasn't been tested in independent trials.",
      },
      {
        id: "complex-3r",
        why: "Antioxidant trio of dihydroquercetin, resveratrol and coenzyme Q10 for cardiovascular and cellular support.",
        evidenceNote:
          "Each ingredient has mixed human data; this combination hasn't been tested in published trials.",
      },
    ],
    maxProducts: 2,
    productPolicy: "symptom",
    followUps: ["Is this about general heart health, or has your doctor flagged blood pressure, cholesterol or heart rhythm?", "Do you take any heart or blood-thinning medicines?"],
    suggestions: [
      "Is it safe with blood thinners?",
      "Tell me about Ventfort",
      "Do Khavinson peptides actually work in humans?",
      "What should a 50-year-old man take?",
    ],
  },
  {
    id: "brain",
    label: "Memory and focus",
    patterns: [
      /\b(brain|memory|memor\w*|focus\w*|concentrat\w*|cognit\w*|brain fog|foggy|forgetful\w*|mental clarity|mental performance)\b/i,
      /\b(cortexin|korteksin)\b/i,
    ],
    summary:
      "Cerluten is a natural brain peptide complex, while Prime Peptide Brain builds on the IPH AGAP tetrapeptide with magnesium, choline, GABA and zinc. Researchers have investigated short brain peptides in neuron cultures, where they reduced age-related changes and oxidative stress. They differ in formulation: a tissue-specific course versus a daily peptide-plus-nutrient formula.",
    sections: [
      {
        heading: "What the research says about brain peptides",
        body: "Short brain peptides studied in the literature (such as EDR and KED) protected neurons and raised serotonin-related activity in cell studies and are proposed as neuroprotective, but human data are thin and come from the originating group.",
      },
      {
        heading: "See a doctor if",
        body: "memory changes are new, getting worse or affecting daily life, or come with confusion, personality change, headaches or weakness.",
      },
    ],
    sourceIds: ["pmid:39518916", "pmid:33396470", "pmid:21978084", "pmid:24738258"],
    evidenceNote:
      "Brain peptides: cell and animal studies plus a review by the originating group; little human data.",
    pubmedQuery: "(cortexin OR pinealon OR cortagen) AND neuroprotective",
    products: [
      {
        id: "cerluten",
        why: "A Khavinson Cytomax: a natural brain peptide complex (A-5), believed to support normal brain cell metabolism.",
        evidenceNote:
          "Researchers have investigated organ-specific peptides mostly in cell and animal work; Cerluten as a finished product has no published human trials.",
      },
      {
        id: "prime-peptide-brain",
        why: "Built around the IPH AGAP tetrapeptide with magnesium, choline, GABA and zinc, positioned for focus and memory support.",
        evidenceNote:
          "Choline and magnesium have some general research; the peptide complex and finished formula have no independent published trials.",
      },
      {
        id: "revilab-ml-03",
        why: "Combines brain, retina and vascular-wall peptide complexes with omega-3s, choline and B vitamins for nervous-system support.",
        evidenceNote:
          "Brain peptide research is cell-based; the formula hasn't been tested in people.",
      },
      {
        id: "revilab-sl-02",
        why: "Sublingual blend of brain, retina and vascular-wall peptide complexes for the nervous system.",
        evidenceNote:
          "Brain peptide research is mostly cell, animal and small Russian clinical work; Revilab SL 02 itself is untested.",
      },
      {
        id: "mesotel",
        why: "Choline-based formula for brain, liver and cardiovascular function.",
        evidenceNote:
          "Choline is an essential nutrient; Mesotel as a finished formula hasn't been tested in published trials.",
      },
      {
        id: "mesotel-ultra",
        why: "Choline-based liquid with alpha-lipoic acid and the brain (AA-5) and vascular wall (AA-7) peptide complexes; choline contributes to normal nervous-system function.",
        evidenceNote:
          "Choline is an essential nutrient; Mesotel Ultra as a finished formula hasn't been tested in published trials.",
      },
      {
        id: "pinealon",
        why: "A Khavinson Cytogen: a synthesized brain peptide complex (AC-5) for the brain and nervous system, studied for neuroprotection and oxidative stress.",
        evidenceNote:
          "Researchers have investigated organ-specific peptides mostly in cell and animal work; Pinealon as a finished product has no published human trials.",
      },
    ],
    maxProducts: 2,
    productPolicy: "symptom",
    followUps: ["Is this about day-to-day focus, or memory changes you or others have noticed?", "How are your sleep and stress levels lately?"],
    suggestions: [
      "How can I sleep better?",
      "Tell me about Prime Peptide Brain",
      "Do Khavinson peptides actually work in humans?",
      "Why am I tired in the afternoon?",
    ],
  },
  {
    id: "immune",
    label: "Immune system and blood formation",
    patterns: [
      /\b(immune|immunity|immune system|catch(?:ing)? (?:every )?colds?|get sick (?:often|a lot)|always sick|natural defen[cs]es|blood[- ]forming|blood formation|bone marrow|hematopoie\w*|haematopoie\w*)\b/i,
    ],
    summary:
      "Vladonix is a natural thymus peptide complex, and Revilab ML 02 combines T-cell, B-cell, bone-marrow and liver peptides with omega-3s. Researchers have investigated thymus peptides in immune-cell cultures, where they shifted T-cell development and immune-signalling genes. They differ in formulation: a single-tissue course versus a daily multi-peptide formula; frequent illness or unexplained fevers should be checked.",
    sections: [
      {
        heading: "What the research says",
        body: "Thymus and bone-marrow peptide research comes mainly from Russian groups. A long-term Russian clinical study of injectable thymus and pineal extracts in 266 older adults reported fewer respiratory infections, but it hasn't been independently replicated. Most other data are cell and animal studies, and oral products haven't been tested in comparable trials.",
      },
    ],
    sourceIds: ["pmid:33237528", "pmid:37686182"],
    evidenceNote:
      "One long-term Russian clinical study of injectable extracts; the rest is cell and animal work.",
    pubmedQuery: "(thymalin OR thymus peptide OR bone marrow peptide) AND Khavinson",
    products: [
      {
        id: "vladonix",
        why: "A natural thymus peptide complex (A-6); the catalog describes it as an analogue of Thymalin, for healthy immune function.",
        evidenceNote:
          "Thymus peptides have been studied in human blood stem cells and immune-cell cultures; Vladonix as a finished product has no published human trials.",
      },
      {
        id: "revilab-ml-02",
        why: "T-cell, B-cell, bone-marrow and liver peptide complexes for the blood-forming and immune systems.",
        evidenceNote:
          "Peptide research is cell and animal work; Revilab ML 02 hasn't been tested in published trials.",
      },
      {
        id: "revilab-sl-03",
        why: "Sublingual blend of T-cell, B-cell and pineal peptide complexes for immune function.",
        evidenceNote:
          "Immune peptide research is mostly cell and animal work; Revilab SL 03 hasn't been tested in published trials.",
      },
      {
        id: "revifort",
        why: "Four mushrooms (shiitake, reishi, maitake, cordyceps) with beta-glucans for immune function.",
        evidenceNote:
          "Mushroom beta-glucans have small human studies; Revifort itself hasn't been tested in published trials.",
      },
      {
        id: "bonomarlot",
        why: "A bone-marrow peptide complex for the blood-forming system.",
        evidenceNote:
          "Bone-marrow peptide research is older Russian animal work; Bonomarlot itself has no published human trials.",
      },
      {
        id: "revilab-sl-07",
        why: "Sublingual blend of bone-marrow, B-cell and vascular-wall peptide complexes with B vitamins for healthy blood formation.",
        evidenceNote:
          "No published trials of Revilab SL 07 itself.",
      },
      {
        id: "imusil",
        why: "Supports natural defences and cellular immunity.",
        evidenceNote:
          "No published trials of Imusil itself.",
      },
      {
        id: "levain",
        why: "Plant adaptogen blend for immune resilience during stressful periods.",
        evidenceNote:
          "Adaptogen evidence is mixed; Levain itself hasn't been tested in published trials.",
      },
      {
        id: "prime-peptide-omega",
        why: "Thymus-focused peptide formula with omega-3-6-9 fatty acids.",
        evidenceNote:
          "Its peptide data is the manufacturer's lab and animal work; no independent human trials.",
      },
    ],
    maxProducts: 2,
    productPolicy: "symptom",
    followUps: ["Is this about general immune upkeep, or has a doctor flagged something in your blood tests?", "Is your goal prevention, or getting back to normal function?"],
    suggestions: [
      "What does the thymus peptide do?",
      "Is it safe with my medications?",
      "Do Khavinson peptides actually work in humans?",
    ],
  },
  {
    id: "liver",
    label: "Liver and bile flow",
    patterns: [
      /\b(liver|hepat\w*|bile|gallbladder|detox\w*|alcohol metabolism|hangover)\b/i,
    ],
    summary:
      "Svetinorm is a natural liver peptide complex, and Revilab ML 01 combines pineal, immune and liver peptides with resveratrol, choline and omega-3s. Researchers have investigated liver peptides in cells from older people and ageing rats, where enzyme activity shifted toward younger levels. They differ in formulation: a single-tissue course versus a broader daily formula; yellowing skin or eyes needs a doctor's check.",
    sections: [
      {
        heading: "What the research says",
        body: "Liver peptide (Livagen) research is Russian cell and animal work, including lymphocytes from older people and digestive-enzyme studies in rats. There are no human trials of oral liver peptide products.",
      },
    ],
    sourceIds: ["pmid:12533768", "pmid:16075683"],
    evidenceNote: "Cell and animal studies only.",
    pubmedQuery: "(Livagen OR liver peptide) AND Khavinson",
    products: [
      {
        id: "svetinorm",
        why: "A Khavinson Cytomax: a natural liver peptide complex (A-7), believed to support normal liver function.",
        evidenceNote:
          "Researchers have investigated organ-specific peptides mostly in cell and animal work; Svetinorm as a finished product has no published human trials.",
      },
      {
        id: "revilab-ml-01",
        why: "Includes a liver peptide complex alongside pineal and immune peptides, choline and antioxidants.",
        evidenceNote:
          "No published trials of Revilab ML 01 itself.",
      },
      {
        id: "likam",
        why: "A liver and bile-duct formula for healthy liver function and bile flow.",
        evidenceNote:
          "No published trials of Likam itself.",
      },
      {
        id: "revilab-sl-05",
        why: "Sublingual blend of liver, pancreas and stomach-wall peptide complexes.",
        evidenceNote:
          "Liver peptide research is cell and animal work; Revilab SL 05 hasn't been tested in published trials.",
      },
      {
        id: "reviplant",
        why: "Botanical formula for liver and immune function.",
        evidenceNote:
          "No published trials of Reviplant itself.",
      },
      {
        id: "complex-3d",
        why: "Antioxidant blend for the liver's own antioxidant and clearance pathways.",
        evidenceNote:
          "No published trials of Complex 3D itself.",
      },
      {
        id: "ovagen",
        why: "A Khavinson peptide bioregulator for the liver and digestive tract, believed to support normal liver function.",
        evidenceNote:
          "Researchers have investigated organ-specific peptides mostly in cell and animal work; Ovagen as a finished product has no published human trials.",
      },
    ],
    maxProducts: 2,
    productPolicy: "symptom",
    followUps: ["Is this about general liver upkeep, or has a doctor mentioned your liver tests?", "Is your goal prevention, or getting back to normal function?"],
    suggestions: [
      "Is it safe with my medications?",
      "How do peptide bioregulators work?",
    ],
  },
  {
    id: "respiratory",
    label: "Lungs, airways and sinuses",
    patterns: [
      /\b(lungs?|bronch\w*|airways?|respiratory|sinus\w*|nasal|nose|throat)\b/i,
    ],
    summary:
      "Chonluten is a synthesized bronchopulmonary peptide and Taxorest a natural bronchial peptide complex, while Revilab ML 05 combines bronchial, lung and T-cell peptides with omega-3s. Researchers have investigated bronchial peptides in ageing bronchial cell cultures and rats, where they supported the airway lining. Chest pain, coughing up blood or struggling to breathe needs urgent care.",
    sections: [
      {
        heading: "What the research says",
        body: "Bronchial peptide (Bronchogen) research is Russian cell and rat work, including a rat model of chronic lung damage. There are no human trials of oral bronchial peptide products.",
      },
    ],
    sourceIds: ["pmid:22808515", "pmid:26468022"],
    evidenceNote: "Cell and rat studies only.",
    pubmedQuery: "(Bronchogen OR bronchial peptide) AND (Khavinson OR peptide bioregulator)",
    products: [
      {
        id: "chonluten",
        why: "A Khavinson peptide bioregulator for the respiratory system, believed to support normal bronchial function.",
        evidenceNote:
          "Researchers have investigated organ-specific peptides mostly in cell and animal work; Chonluten as a finished product has no published human trials.",
      },
      {
        id: "revilab-ml-05",
        why: "Bronchial, lung/stomach-wall and T-cell peptide complexes with omega-3s for the respiratory system.",
        evidenceNote:
          "Bronchial peptide research is cell and rat work; Revilab ML 05 hasn't been tested in published trials.",
      },
      {
        id: "taxorest",
        why: "A Khavinson peptide bioregulator for the respiratory system, believed to support normal bronchial and lung function.",
        evidenceNote:
          "Researchers have investigated organ-specific peptides mostly in cell and animal work; Taxorest as a finished product has no published human trials.",
      },
      {
        id: "revilab-sl-06",
        why: "Sublingual blend of bronchial, lung and B-cell peptide complexes for the airways.",
        evidenceNote:
          "No published trials of Revilab SL 06 itself.",
      },
      {
        id: "alvenorm-forte",
        why: "A herbal liquid with thyme, Iceland moss, liquorice root and plantain, traditionally used for the airways.",
        evidenceNote:
          "Herbal ingredients with traditional use; Alvenorm Forte as a finished product has no published human trials.",
      },
    ],
    maxProducts: 2,
    productPolicy: "symptom",
    followUps: ["Is this about general upkeep, or about something specific like seasonal sinus trouble?", "Is your goal prevention, or getting back to normal function?"],
    suggestions: [
      "Is it safe with my medications?",
      "Do Khavinson peptides actually work in humans?",
    ],
  },
  {
    id: "digestion",
    label: "Liver and digestion",
    patterns: [
      /\b(digest\w*|gut|bloat\w*|stomach|indigestion|reflux|heartburn|constipat\w*|bowel)\b/i,
    ],
    summary:
      "Stamakort is a natural stomach peptide complex, and Revilab ML 06 combines liver, pancreas and stomach-wall peptides with licorice root and artichoke extract. Researchers have investigated digestive-tissue peptides in ageing cell cultures and old monkeys, where pancreatic function markers improved. They differ in formulation: a single-tissue course versus a daily multi-peptide formula; blood in the stool needs a doctor.",
    sections: [
      {
        heading: "What the research says",
        body: "Liver and stomach peptide research (for example Livagen and Pancragen) is mainly cell and animal work from Khavinson's group. We don't have strong human trials to point you to for liver or gut peptide products.",
      },
      {
        heading: "See a doctor if",
        body: "you notice yellowing of the skin or eyes, dark urine, persistent abdominal pain, blood in your stool, trouble swallowing, or unintended weight loss.",
      },
    ],
    sourceIds: ["pmid:22808515", "pmid:25946840"],
    evidenceNote:
      "Little human evidence for liver or digestive peptide products.",
    pubmedQuery: "(pancragen OR gastric peptide) AND Khavinson",
    products: [
      {
        id: "stamakort",
        why: "A Khavinson Cytomax: a natural stomach peptide complex, believed to support normal stomach function.",
        evidenceNote:
          "Researchers have investigated organ-specific peptides mostly in cell and animal work; Stamakort as a finished product has no published human trials.",
      },
      {
        id: "revilab-ml-06",
        why: "Combines liver, pancreas and stomach-wall peptide complexes with omega-3s, licorice root and artichoke extract for digestive support.",
        evidenceNote:
          "No published trials of this formula; evidence for the individual ingredients is limited.",
      },
      {
        id: "suprefort",
        why: "A Khavinson Cytomax: a natural pancreas peptide complex (A-1), believed to support normal pancreatic function.",
        evidenceNote:
          "Researchers have investigated organ-specific peptides mostly in cell and animal work; Suprefort as a finished product has no published human trials.",
      },
      {
        id: "digemax",
        why: "A liquid formula with lactulose and herbal extracts for comfortable digestion.",
        evidenceNote:
          "There are no published trials of the Digemax formula.",
      },
      {
        id: "getrufline",
        why: "Bitter herbal formula in chewable form for gut comfort and bile flow.",
        evidenceNote:
          "No published trials of Getrufline itself.",
      },
      {
        id: "volustom",
        why: "Dietary-fibre adsorbent complex for digestive comfort and regularity.",
        evidenceNote:
          "Fibre has good general evidence; this formula itself hasn't been tested in published trials.",
      },
      {
        id: "revilab-sl-05",
        why: "Sublingual blend of liver, pancreas and stomach-wall peptide complexes for digestive function.",
        evidenceNote:
          "Pancreas and liver peptide research is animal and cell work; Revilab SL 05 hasn't been tested in published trials.",
      },
      {
        id: "pangluin",
        why: "Pancreas-focused formula for healthy carbohydrate metabolism.",
        evidenceNote:
          "No published trials of Pangluin itself; check with your doctor first if you take glucose-lowering medicine.",
      },
    ],
    maxProducts: 2,
    productPolicy: "symptom",
    followUps: ["Is this about digestive symptoms (bloating, reflux, irregularity) or liver health specifically?", "How much alcohol do you drink in a typical week, and do you take any regular medicines?"],
    suggestions: [
      "Do Khavinson peptides actually work in humans?",
      "Is it safe with my medications?",
      "How do peptide bioregulators work?",
      "Why am I tired in the afternoon?",
    ],
  },
  {
    id: "kidney",
    label: "Kidney health",
    patterns: [/\b(kidneys?|renal|urinary tract)\b/i],
    summary:
      "Pielotax is a natural kidney peptide complex, while Renefort is a herbal formula with cowberry leaf, horsetail and magnesium for normal filtration. Researchers have investigated kidney peptides in ageing kidney-cell cultures and rats, where they activated cell-renewal markers. They differ in formulation: a tissue-specific peptide course versus a daily herbal formula, and anyone with a kidney concern should ask their clinician first.",
    sections: [
      {
        heading: "What the research says",
        body: "Kidney peptide research (a kidney polypeptide complex and the AED peptide) consists of cell-culture and rat studies from Khavinson's group. There are no human trials of oral kidney peptide products.",
      },
    ],
    sourceIds: ["pmid:24958378", "pmid:30607912"],
    evidenceNote: "Cell and rat studies only.",
    pubmedQuery: "kidney peptide Khavinson",
    products: [
      {
        id: "pielotax",
        why: "A natural kidney peptide complex (A-9) the catalog describes for healthy kidney function.",
        evidenceNote:
          "Research is cell and rat work only; Pielotax itself has no published human trials.",
      },
      {
        id: "renefort",
        why: "A kidney-focused formula for healthy filtration and renal function.",
        evidenceNote:
          "No published trials of Renefort itself; kidney peptide research is animal and cell work.",
      },
      {
        id: "revilab-sl-08",
        why: "Sublingual blend of bladder, vascular-wall and immune peptide complexes for the urinary tract.",
        evidenceNote:
          "No published trials of Revilab SL 08 itself.",
      },
      {
        id: "chitomur",
        why: "A Khavinson Cytomax: a natural bladder peptide complex (A-12), believed to support normal bladder function.",
        evidenceNote:
          "Two Russian studies from the developers' institute examined Chitomur; they have not been independently replicated.",
      },
    ],
    maxProducts: 2,
    productPolicy: "symptom",
    followUps: ["Is this about general kidney health, or has a doctor mentioned your kidney function (eGFR)?", "Is your goal prevention, or getting back to normal function?"],
    suggestions: [
      "Is it safe with my medications?",
      "Do Khavinson peptides actually work in humans?",
      "How do peptide bioregulators work?",
    ],
  },
  {
    id: "men",
    label: "Men's health after 40",
    patterns: [
      /\b((?:[4-9]\d)[- ]?(?:year|yr)s?[- ]?old (?:man|male|guy)|(?:man|men|male|guy) (?:over|in (?:his|my) )?(?:[4-9]0s?|forties|fifties|sixties)|men'?s health|middle[- ]aged (?:man|men)|what should (?:a|an) (?:\d+|older) (?:year[- ]old )?man take)\b/i,
    ],
    summary:
      "Endoluten and Vladonix are the classic Khavinson pairing for healthy ageing: a pineal peptide complex and a thymus peptide complex, each taken as its own course. GPL Man instead combines pineal, brain, vascular, liver, pancreas and testes peptides in one daily formula. Researchers have investigated these peptides in cell, animal and small human studies, so the evidence is still emerging.",
    sections: [
      {
        heading: "If you're considering bioregulators",
        body: "In the Khavinson tradition, the pineal complex (Endoluten) and the thymus complex (Vladonix) are the most commonly used foundation pairing for healthy ageing. The human evidence behind them comes from small studies of related injectable extracts (Epithalamin and Thymalin) in older adults, so treat it as early.",
      },
      {
        heading: "Pick by goal",
        body: "Energy, sleep, joints, heart, focus and prostate or urinary comfort each point to different options — and some are best handled with your doctor first. Tell me your main goal and I'll narrow it down.",
      },
    ],
    sourceIds: ["pmid:17969590", "pmid:33237528"],
    evidenceNote:
      "Foundation-pairing evidence: small studies of injectable extracts in older adults.",
    pubmedQuery: "(prostate peptide OR testes peptide) AND Khavinson",
    products: [
      {
        id: "endoluten",
        why: "The catalog's foundational pineal peptide complex, commonly paired with Vladonix in healthy-ageing protocols.",
        evidenceNote:
          "Evidence is from related injectable pineal extracts in small studies; Endoluten itself hasn't been tested in published trials.",
      },
      {
        id: "vladonix",
        why: "The catalog's foundational thymus peptide complex for healthy immune function with age.",
        evidenceNote:
          "Evidence is from the injectable extract Thymalin; Vladonix itself hasn't been tested in published trials.",
      },
      {
        id: "gpl-man",
        why: "Men's peptide formula combining pineal, brain, vascular, liver, pancreas and testes peptide complexes.",
        evidenceNote:
          "No published trials of GPL Man itself; the component peptides have mostly cell and animal data.",
      },
    ],
    maxProducts: 2,
    productPolicy: "symptom",
    followUps: ["What's your main goal — energy, sleep, joints, heart, focus, or prostate/urinary comfort?", "Do you take any prescription medicines?", "Have you had routine blood work in the last year?"],
    suggestions: [
      "Why am I tired in the afternoon?",
      "My joints ache when I run",
      "What does the thymus peptide do?",
      "Do Khavinson peptides actually work in humans?",
    ],
  },
  {
    id: "male-reproductive",
    label: "Testosterone and prostate",
    patterns: [
      /\b(testosterone|libido|prostate|testicular|sperm|male fertility|urinat\w* at night|nocturia|weak (?:urine )?stream)\b/i,
    ],
    summary:
      "Testoluten is a natural testicular peptide complex, and Revilab ML 07 combines testes, bladder, vascular-wall and pineal peptides with omega-3s and L-carnitine. Both rest on the idea that organ-specific peptides signal to their source tissue, though the finished products have no published trials. New urinary symptoms should be checked by a doctor before choosing a supplement.",
    sections: [
      {
        heading: "What the research says",
        body: "We couldn't find PubMed-indexed trials of oral testicular or prostate peptide supplements. Indexed human studies in this area used injectable prostate or testicular preparations, which tell us little about today's oral products.",
      },
    ],
    sourceIds: [],
    evidenceNote:
      "No indexed human trials for testicular or prostate peptide products.",
    pubmedQuery: "(prostate peptide OR prostatilen) AND Khavinson",
    products: [
      {
        id: "testoluten",
        why: "A natural testicular peptide complex (A-13) the catalog describes for male reproductive function and hormonal balance.",
        evidenceNote:
          "Testoluten itself has no published human trials; related testicular peptide research is on other preparations.",
      },
      {
        id: "revilab-ml-07",
        why: "The men's formula: testes, bladder, vascular-wall and pineal peptide complexes with omega-3s and L-carnitine.",
        evidenceNote:
          "Testes and bladder peptide research is animal and cell work; Revilab ML 07 hasn't been tested in published trials.",
      },
      {
        id: "revilab-sl-09",
        why: "A sublingual blend of pineal, testes, bladder and prostate peptide complexes with plant extracts for male urogenital support.",
        evidenceNote: "No published trials of this formula.",
      },
      {
        id: "libidon",
        why: "A Khavinson peptide bioregulator associated with the prostate, believed to support normal male reproductive function.",
        evidenceNote:
          "Researchers have investigated organ-specific peptides mostly in cell and animal work; Libidon as a finished product has no published human trials.",
      },
    ],
    maxProducts: 2,
    productPolicy: "symptom",
    followUps: ["Have you had a morning testosterone test or a PSA discussion with your doctor?", "Is your main concern energy and libido, or urinary symptoms?"],
    suggestions: [
      "What should a 50-year-old man take?",
      "How can I sleep better?",
      "Do Khavinson peptides actually work in humans?",
    ],
  },
  {
    id: "women",
    label: "Menopause and cycle",
    patterns: [
      /\b(menopaus\w*|perimenopaus\w*|hot flash\w*|hot flush\w*|night sweats|periods?|menstrua\w*|pms|female hormones?|women'?s health|hormonal balance)\b/i,
    ],
    summary:
      "Zhenoluten is a natural ovarian peptide complex, while GPL Femme combines pineal, brain, vascular, liver, thyroid and ovarian peptides with alpha-lipoic acid in one formula. Researchers have investigated organ-specific peptides mainly in cell and animal work, and the finished products have no published trials. They differ in formulation: a single-tissue course versus a broader daily formula.",
    sections: [
      {
        heading: "What the research says",
        body: "We don't have strong trials of peptide or herbal formulas for menopause comfort to point you to; some herbs (such as hops) have small, mixed studies.",
      },
    ],
    sourceIds: [],
    evidenceNote: "Limited evidence for peptide or herbal formulas.",
    pubmedQuery: "(ovarian peptide OR pineal peptide) AND (menopause OR reproductive) AND Khavinson",
    products: [
      {
        id: "zhenoluten",
        why: "A Khavinson Cytomax: a natural ovarian peptide complex (A-15), believed to support normal ovarian function.",
        evidenceNote:
          "Researchers have investigated organ-specific peptides mostly in cell and animal work; Zhenoluten as a finished product has no published human trials.",
      },
      {
        id: "gpl-femme",
        why: "Women's peptide formula combining pineal, brain, vascular, liver, thyroid and ovarian peptide complexes.",
        evidenceNote:
          "No published trials of GPL Femme itself; the component peptides have mostly cell and animal data.",
      },
      {
        id: "revilab-ml-08",
        why: "The women's formula: pineal, vascular-wall, cartilage and bladder peptide complexes with omega-3s.",
        evidenceNote:
          "No published trials of Revilab ML 08 itself.",
      },
      {
        id: "revilab-sl-10",
        why: "A sublingual blend of pineal, vascular-wall and bladder peptide complexes with plant extracts, positioned for female neuroendocrine balance and cycle comfort.",
        evidenceNote: "No published trials of this formula.",
      },
      {
        id: "mamiton",
        why: "A herbal formula (motherwort, hops, nettle, resveratrol and others) designed around the female reproductive system.",
        evidenceNote:
          "Some of its herbs have small, mixed studies; Mamiton itself hasn't been tested.",
      },
    ],
    maxProducts: 2,
    productPolicy: "symptom",
    followUps: ["Are you perimenopausal, post-menopausal, or asking about cycle-related symptoms?", "Are you on hormone therapy or any other medicines?"],
    suggestions: [
      "How can I sleep better?",
      "Is it safe with my medications?",
      "Do Khavinson peptides actually work in humans?",
    ],
  },
  {
    id: "skin",
    label: "Skin, hair and nails",
    patterns: [
      /\b(skin|wrinkl\w*|collagen|elasticity|complexion|hair|nails?|fine lines)\b/i,
    ],
    summary:
      "Prime Peptide Collagen pairs marine collagen with the IPH AEN peptide, vitamin C, copper and biotin, nutrients involved in collagen formation, while Mesotel Beauty is a choline-based formula with gotu kola, goji and zinc. Researchers have investigated short peptides in ageing skin fibroblasts, and hydrolysed collagen has controlled trials for skin hydration and elasticity.",
    sections: [
      {
        heading: "What the research says",
        body: "A meta-analysis of 19 trials (1,125 mostly female participants) found hydrolysed collagen improved skin hydration, elasticity and wrinkles versus placebo over about 90 days — though many trials were short and industry-funded.",
      },
    ],
    sourceIds: ["pmid:27259496", "pmid:33742704"],
    evidenceNote:
      "Collagen: meta-analysis of randomised trials, modest effects.",
    pubmedQuery: "skin fibroblast peptide aging Khavinson",
    products: [
      {
        id: "prime-peptide-collagen",
        why: "Contains marine collagen plus vitamin C, copper and biotin — nutrients involved in collagen formation and skin, hair and nail structure.",
        evidenceNote:
          "Collagen trials tested various products; this formula itself hasn't been studied.",
      },
      {
        id: "mesotel-beauty",
        why: "Choline-based antioxidant formula with gotu kola, goji, zinc and vitamins for skin.",
        evidenceNote:
          "Gotu kola and zinc have small studies for skin; this formula itself hasn't been tested in published trials.",
      },
      {
        id: "revilab-anti-age-serum-5",
        why: "A topical peptide serum for skin firmness and hydration.",
        evidenceNote: "No published trials of this serum.",
      },
      {
        id: "anti-age-nb-activity",
        why: "Positioned in its line as a collagen activator for skin and connective tissue.",
        evidenceNote:
          "No published trials of this formula itself.",
      },
      {
        id: "imusil",
        why: "Supports skin barrier function and natural defences.",
        evidenceNote:
          "No published trials of Imusil itself.",
      },
    ],
    maxProducts: 2,
    productPolicy: "symptom",
    followUps: ["Is your goal prevention, or getting back to normal function?", "Would you like these products' manufacturer protocols compared?"],
    suggestions: [
      "Is collagen safe with my medications?",
      "Do Khavinson peptides actually work in humans?",
      "How do peptide bioregulators work?",
    ],
  },
  {
    id: "muscle",
    label: "Muscle and recovery",
    patterns: [
      /\b(muscles?|strength|recovery|workouts?|athlet\w*|gym|endurance|lifting|sarcopenia|protein intake)\b/i,
    ],
    summary:
      "Gotratix is a natural muscle-tissue peptide complex taken as a course, while Reviform Cocktail is a protein, vitamin and mineral shake that helps you reach a daily protein target. The muscle peptide line hasn't been studied in published trials, so Gotratix rests on the general bioregulation idea. Protein intake and training remain the base any supplement builds on.",
    sections: [
      {
        heading: "What the research says about muscle peptides",
        body: "The muscle peptide complex line isn't indexed in PubMed; the athlete reports in its marketing are not published trials.",
      },
    ],
    sourceIds: [],
    pubmedQuery: "creatine supplementation resistance training muscle strength",
    evidenceNote:
      "No published trials for muscle peptide products.",
    products: [
      {
        id: "gotratix",
        why: "A natural muscle-tissue peptide complex (A-18) the catalog describes for muscle strength, endurance and recovery.",
        evidenceNote:
          "Gotratix isn't indexed in PubMed and has no published human trials.",
      },
      {
        id: "reviform-cocktail",
        why: "A protein, vitamin and mineral shake that can help you reach a daily protein target.",
        evidenceNote:
          "Protein intake has strong evidence; this shake is simply one convenient way to get it.",
      },
    ],
    maxProducts: 2,
    productPolicy: "symptom",
    followUps: ["What does your training look like now, and roughly how much protein do you eat a day?", "Is your goal prevention, or getting back to normal function?"],
    suggestions: [
      "My joints ache when I run",
      "How can I sleep better?",
      "Do Khavinson peptides actually work in humans?",
    ],
  },
  {
    id: "thyroid",
    label: "Thyroid",
    patterns: [/\b(thyroid|tsh|t4|t3|iodine)\b/i],
    summary:
      "Thyreogen is a natural thyroid-gland peptide complex and Bonothyrk a natural parathyroid peptide complex, both Khavinson Cytomaxes. The thyroid sets the pace of energy use and temperature, while the parathyroid glands help keep calcium balanced. A small Russian study investigated a thyroid peptide in older adults; extra iodine can backfire without testing.",
    sections: [
      {
        heading: "What the research says",
        body: "A controlled Russian study tested a thyroid peptide bioregulator in older adults with reduced thyroid function in a low-iodine region; the published details are limited.",
      },
    ],
    sourceIds: ["pmid:16075681"],
    evidenceNote: "One small Russian controlled study with limited detail.",
    pubmedQuery: "thyroid peptide bioregulator",
    products: [
      {
        id: "thyreogen",
        why: "A natural thyroid-gland peptide complex (A-2) the catalog describes for thyroid support.",
        evidenceNote:
          "Thyroid peptide evidence is one small Russian study; Thyreogen itself hasn't been tested, and it is not a substitute for thyroid medicine.",
      },
      {
        id: "bonothyrk",
        why: "A Khavinson Cytomax: a natural parathyroid gland peptide complex (A-21), believed to support normal parathyroid function and calcium balance.",
        evidenceNote:
          "Researchers have investigated organ-specific peptides mostly in cell and animal work; Bonothyrk as a finished product has no published human trials.",
      },
    ],
    maxProducts: 2,
    productPolicy: "symptom",
    followUps: ["Have you had your TSH checked, and do you take thyroid medicine?", "Is your goal prevention, or getting back to normal function?"],
    suggestions: [
      "Why am I tired in the afternoon?",
      "Is it safe with my medications?",
      "Do Khavinson peptides actually work in humans?",
    ],
  },
  {
    id: "stress",
    label: "Stress and mood",
    patterns: [
      /(?<!oxidative |cellular |oxidant )\b(stress\w*|anxious|worr\w*|overwhelm\w*|burn ?out|burnt out|low mood|mood|irritab\w*|calm)\b/i,
    ],
    summary:
      "Glandokort is a natural adrenal gland peptide complex, intended to support the body's everyday stress response, while Felicita is a mood-support formula for a balanced, positive mood and stress resilience. Low mood lasting over two weeks deserves support from a clinician.",
    sections: [
      {
        heading: "What the research says",
        body: "Ginseng has modest, mixed evidence for fatigue and wellbeing in small studies; it can interact with some medicines.",
      },
    ],
    sourceIds: ["pmid:29624410", "ref:nccih-ginseng"],
    evidenceNote: "Adaptogens: modest, mixed evidence.",
    pubmedQuery: "(adaptogen OR peptide bioregulator) AND stress",
    products: [
      {
        id: "glandokort",
        why: "A Khavinson peptide bioregulator associated with the adrenal glands, believed to support the body's normal stress response.",
        evidenceNote:
          "Researchers have investigated organ-specific peptides mostly in cell and animal work; Glandokort as a finished product has no published human trials.",
      },
      {
        id: "panaxod",
        why: "Built on Panax ginseng, an adaptogen traditionally used for stress resilience and energy.",
        evidenceNote:
          "Ginseng evidence is modest; the finished formula hasn't been tested.",
      },
      {
        id: "felicita",
        why: "Mood-support formula for a balanced, positive mood and stress resilience.",
        evidenceNote:
          "No published trials of Felicita itself.",
      },
      {
        id: "levain",
        why: "Blend of nine plant adaptogens for stress resilience and recovery from fatigue.",
        evidenceNote:
          "Adaptogen evidence is mixed and mostly small studies; Levain itself hasn't been tested in published trials.",
      },
    ],
    maxProducts: 2,
    productPolicy: "symptom",
    followUps: ["Is this day-to-day stress, or has low mood or worry been affecting your sleep, appetite or work for weeks?", "Is your goal prevention, or getting back to normal function?"],
    suggestions: [
      "How can I sleep better?",
      "Why am I tired in the afternoon?",
      "Is ginseng safe with my medications?",
    ],
  },
  {
    id: "longevity",
    label: "Healthy ageing",
    patterns: [
      /\b(anti-?aging|anti-?ageing|aging|ageing|longevity|live longer|healthy aging|healthy ageing|geroprotect\w*|lifespan|age better|slow (?:down )?aging)\b/i,
    ],
    summary:
      "Endoluten is the Khavinson pineal peptide complex at the centre of most healthy-ageing protocols, while Revilab ML 01 combines pineal, immune and liver peptides with resveratrol, choline and omega-3s. Researchers have investigated how short peptides influence gene activity in ageing cells and animals. No supplement has been shown in robust human trials to slow ageing, so this remains an emerging field.",
    sections: [
      {
        heading: "Where peptide bioregulators fit",
        body: "Peptide bioregulators were developed in Russia as 'geroprotectors'. The best-known human data — small studies of injectable pineal and thymus extracts in older adults — reported lower mortality, but they haven't been independently replicated, and oral products haven't been tested in comparable trials.",
      },
    ],
    sourceIds: ["pmid:17969590", "pmid:32399807"],
    evidenceNote:
      "Small, single-network human studies of injectable extracts; no independent trials of oral products.",
    pubmedQuery: "geroprotector peptide Khavinson aging",
    products: [
      {
        id: "endoluten",
        why: "The catalog's foundational pineal peptide complex, commonly paired with Vladonix in healthy-ageing protocols.",
        evidenceNote:
          "Evidence is from related injectable pineal extracts; Endoluten itself hasn't been tested in published trials.",
      },
      {
        id: "revilab-ml-01",
        why: "Multi-system formula: pineal, immune and liver peptide complexes with resveratrol, choline, omega-3s and vitamins A, C and E.",
        evidenceNote:
          "Peptide research is mostly cell and animal work; Revilab ML 01 hasn't been tested in published trials.",
      },
      {
        id: "vladonix",
        why: "The catalog's foundational thymus peptide complex, commonly paired with Endoluten.",
        evidenceNote:
          "Evidence is from the injectable extract Thymalin; Vladonix itself hasn't been tested in published trials.",
      },
      {
        id: "revilab-anti-age",
        why: "Antioxidant formula with carnosine, astaxanthin and alpha-lipoic acid for protein and cell upkeep with age.",
        evidenceNote:
          "Ingredient research is mostly lab and small human studies; this formula hasn't been tested in published trials.",
      },
      {
        id: "anti-age-nb-health",
        why: "Positioned in its line as a glycation (AGE) protector for protein structure with age.",
        evidenceNote:
          "No published trials of this formula itself.",
      },
      {
        id: "mesotel-neo",
        why: "Choline-based antioxidant formula with gotu kola, goji, zinc, vitamins and resveratrol.",
        evidenceNote:
          "No published trials of Mesotel Neo itself.",
      },
      {
        id: "zinsil-t",
        why: "Zinc, glycine and vitamin B6 for everyday upkeep with age.",
        evidenceNote:
          "Zinc and B6 matter most when intake is low; Zinsil-T itself hasn't been tested in published trials.",
      },
      {
        id: "complex-3d",
        why: "Antioxidant blend (vitamins C, E and A, selenium, cysteine, dihydroquercetin) for cellular antioxidant defences.",
        evidenceNote:
          "No published trials of Complex 3D itself.",
      },
      {
        id: "prime-peptide-protect",
        why: "Antioxidant peptide formula with broccoli extract and mushrooms from the Prime Peptide line.",
        evidenceNote:
          "Its peptide data is the manufacturer's lab and animal work; no independent human trials.",
      },
    ],
    maxProducts: 2,
    productPolicy: "symptom",
    followUps: ["Is there a specific area you care most about — energy, sleep, joints, heart, focus or skin?", "Is your goal prevention, or getting back to normal function?"],
    suggestions: [
      "Do Khavinson peptides actually work in humans?",
      "What is Epitalon?",
      "What does the thymus peptide do?",
      "What should a 50-year-old man take?",
    ],
  },
  // ── Revilab line (Research Director verified pack, December 17, 2026) ──
  {
    id: "revilab-line",
    label: "The Revilab line",
    patterns: [
      /\brevilab\b|\brevi lab\b/i,
    ],
    summary:
      "Revilab is a line from the Peptides company in St. Petersburg, developed with the St. Petersburg Institute of Bioregulation and Gerontology; formulas mostly combine two to four synthesized AA complexes. We carry 22 Revilab products: ML 01–09, SL 01–10 drops, Revilab Anti-A.G.E., Revilab Pro Elements and Revilab Evolution Anti-A.G.E. Serum №5. No finished Revilab product has a PubMed-indexed study; research covers individual peptides or ingredients.",
    sections: [
      {
        heading: "The Revilab sub-lines",
        body: "- **Revilab ML 01–09:** oral formulas combining 3–4 synthesized AA peptides with omega-3s, vitamins, antioxidants or botanicals.\n- **Revilab SL 01–10:** 10 ml sublingual drops combining 2–4 synthesized AA peptides in a botanical, propolis and dihydroquercetin base.\n- **Revilab Anti-A.G.E.:** oral capsules with carnosine (AA-17), taurine, alpha-lipoic acid, astaxanthin and rosemary extract, formulated for antioxidant support.\n- **Revilab Pro Elements:** 90 dissolvable vanilla tablets with L-glycine, minerals and vitamins A, E, D3 and B6. It contains no peptides.\n- **Revilab Evolution Anti-A.G.E. Serum №5:** a topical cosmetic facial serum with AA-1, cosmetic peptides, plant oils, liposomal vitamin C and hyaluronic acid, formulated to help skin look smoother, firmer and more hydrated.",
      },
      {
        heading: "How Revilab differs from Cytomax and Cytogen",
        body: "Cytomax products are natural polypeptide extracts from animal tissue, and Cytogen products are single synthesized short peptides, each focused on one tissue. Revilab ML and SL bundle two to four synthesized tissue peptides into one multi-system formula. They are chemically different preparations and haven't been shown to be equivalent.",
      },
    ],
    sourceIds: ["pmid:34834147", "pmid:36979488"],
    evidenceNote:
      "No finished Revilab product is indexed in PubMed; published research covers individual short peptides or single ingredients, mostly in cells and animals.",
    products: [],
    productPolicy: "never",
    followUps: [],
    suggestions: [
      "What is Revilab ML vs SL?",
      "What are the AA peptide complexes?",
      "Is Revilab vegan?",
    ],
  },
  {
    id: "revilab-ml-sl",
    label: "Revilab ML vs Revilab SL",
    patterns: [
      /\bml\b.{0,30}\b(?:vs\.?|versus|or|and|difference\w*|compare\w*)\b.{0,20}\bsl\b|\bsl\b.{0,30}\b(?:vs\.?|versus|or|and|difference\w*|compare\w*)\b.{0,20}\bml\b|\b(?:difference between|compare)\b.{0,20}\b(?:ml|sl)\b.{0,20}\b(?:ml|sl)\b/i,
    ],
    summary:
      "Revilab ML and Revilab SL use the same kind of synthesized AA short peptides but differ in form. ML 01–09 are oral capsules pairing 3–4 AA peptides with omega-3s, vitamins or botanicals (manufacturer course: 1 capsule daily for 4–6 weeks). SL 01–10 are sublingual drops pairing 2–4 AA peptides in a botanical, propolis and dihydroquercetin base (5–10 drops twice a day for 1 month).",
    sections: [
      {
        heading: "Other differences",
        body: "ML capsules contain lactose and omega-3s (labelled as from fish oil on several ML formulas). SL drops contain bee propolis and licorice, but no gelatin, lactose or fish oil. The manufacturer says the drops are absorbed faster under the tongue, but no PubMed-indexed human study compares Revilab SL with Revilab ML.",
      },
    ],
    sourceIds: ["pmid:36979488"],
    evidenceNote:
      "Neither finished line has PubMed-indexed trials; sublingual absorption claims come from the manufacturer.",
    products: [],
    productPolicy: "never",
    followUps: [],
    suggestions: ["What is Revilab?", "What are the AA peptide complexes?"],
  },
  {
    id: "revilab-sex-formulas",
    label: "Revilab formulas for women and men",
    patterns: [
      /\brevilab\b.{0,40}\b(women|woman|female|ladies|men|man|male|guys?)\b|\b(women|woman|female|ladies|men|man|male|guys?)\b.{0,40}\brevilab\b/i,
    ],
    summary:
      "The manufacturer positions four Revilab formulas by sex: for women, Revilab ML 08 and Revilab SL 10, combining pineal (AA-1), vascular wall (AA-7) and bladder (AA-13) peptides, plus cartilage (AA-9) in ML 08. For men, Revilab ML 07 and Revilab SL 09 include testicular (AA-12) and bladder (AA-13) peptides, and SL 09 also has prostate (AA-16). Other ML and SL formulas aren't positioned by sex.",
    sections: [
      {
        heading: "What the research says",
        body: "None of these finished formulas has a PubMed-indexed trial; research on their peptides is cell and animal work. These are manufacturer positionings, not proven differences in results.",
      },
    ],
    sourceIds: ["pmid:19024016", "pmid:29124531"],
    products: [],
    productPolicy: "never",
    followUps: [],
    suggestions: ["What is Revilab ML vs SL?", "What is Revilab?"],
  },
  {
    id: "revilab-origin",
    label: "Revilab: vegan and animal origin",
    patterns: [
      /\brevilab\b.{0,60}\b(vegan|vegetarian|animal|gelatin|gelatine|lactose|dairy|fish|propolis|synthetic|synthesized|natural)\b|\b(vegan|vegetarian|animal[- ]derived|animal[- ]based)\b.{0,60}\brevilab\b|\baa[- ]?(?:[1-9]|1[0-7])\b.{0,40}\b(vegan|animal|synthetic|synthesized|natural)\b/i,
    ],
    summary:
      "The AA-1 to AA-17 peptide complexes in Revilab are synthesized short peptides of 2–7 amino acids, not extracts of animal organs, unlike the Cytomax products, which are natural animal-tissue extracts. The finished Revilab products aren't vegan, though, because they contain animal-derived co-ingredients or capsule shells.",
    sections: [
      {
        heading: "By product",
        body: "- **Revilab ML 01–09:** contain lactose (from milk) and omega-3s (labelled as from fish oil on several ML formulas); ML 09 also has chondroitin sulfate, whose animal source isn't stated. Current EU specs use a plant-based HPMC capsule shell, but some older batches used gelatin.\n- **Revilab SL 01–10:** contain bee propolis, but no gelatin, lactose or fish oil.\n- **Revilab Anti-A.G.E.:** gelatin capsule shell and lactose.\n- **Revilab Pro Elements:** no peptides, gelatin, lactose or animal tissue, but its vitamin D3 isn't certified vegan (D3 is typically made from lanolin).\n- **Revilab Evolution Anti-A.G.E. Serum №5:** synthesized AA-1 with plant oils and extracts; a formal vegan certification hasn't been confirmed.",
      },
    ],
    sourceIds: [],
    products: [],
    productPolicy: "never",
    followUps: [],
    suggestions: ["What is Revilab?", "What are the AA peptide complexes?"],
  },
  {
    id: "revilab-aa-complexes",
    label: "Revilab AA peptide complexes",
    patterns: [
      /\baa[\s-]?0?(?:[1-9]|1[0-7])\b|\baa[\s-]?(?:peptide|complex|code)\w*|\baa (?:series|complexes|codes|peptides)\b/i,
    ],
    summary:
      "The AA codes (AA-1 to AA-17) are the manufacturer's names for the synthesized short-peptide complexes used in Revilab formulas. Each code is one short peptide of 2–7 amino acids, associated by the manufacturer with a body tissue, for example AA-1 with the pineal gland and AA-7 with the vascular wall. Ask about a specific code, like \"What is AA-7?\", for its sequence.",
    sections: [
      { heading: "AA-1 to AA-17", body: AA_GLOSSARY_LIST },
      { heading: "Label conflicts still unconfirmed", body: AA_CONFLICTS_NOTE },
    ],
    sourceIds: ["pmid:34834147"],
    evidenceNote:
      "Research on these sequences is mainly cell and animal work on the peptides themselves, not on finished Revilab products.",
    products: [],
    productPolicy: "never",
    followUps: [],
    suggestions: ["What is AA-1?", "What is Revilab?"],
  },
];

export const TOPICS_BY_ID = new Map(TOPICS.map(t => [t.id, t]));

/**
 * Product-specific research lineage for "does X work / tell me about X" questions.
 * Keeps ingredient evidence clearly separate from evidence for the finished product.
 */
export const PRODUCT_EVIDENCE: Record<
  string,
  { lineage: string; sourceIds: string[]; productNote: string }
> = {
  endoluten: {
    lineage:
      "a natural pineal gland peptide complex (A-8), the oral counterpart in the same tradition as the injectable drug Epithalamin",
    sourceIds: [
      "pmid:17969590",
      "pmid:17426848",
      "pmid:29124531",
      "pmid:12937682",
    ],
    productNote:
      "Endoluten itself has no published human trials; the research is on related injectable extracts and the AEDG peptide.",
  },
  pinealon: {
    lineage:
      "a synthesized brain peptide complex (AC-5), a Cytogen for the brain and nervous system",
    sourceIds: ["pmid:21978084", "pmid:39518916"],
    productNote:
      "Pinealon as a finished product has no published human trials; research on related brain peptides is cell and animal work.",
  },
  vladonix: {
    lineage:
      "a natural thymus peptide complex (A-6), related to the injectable drug Thymalin",
    sourceIds: ["pmid:14523363", "pmid:33237528", "pmid:35408963"],
    productNote:
      "Vladonix itself has no published human trials; the research is on injectable Thymalin and lab studies.",
  },
  crystagen: {
    lineage: "a synthesized thymus peptide (cytogen)",
    sourceIds: ["pmid:28976144"],
    productNote:
      "Crystagen research is mostly laboratory work, and the finished product has no published human trials.",
  },
  cartalax: {
    lineage:
      "a synthesized cartilage tripeptide, AED (Ala-Glu-Asp, also called T-31)",
    sourceIds: ["pmid:32399807", "pmid:18306703", "pmid:30368550"],
    productNote:
      "Cartalax isn't indexed in PubMed and has no published human trials; AED research is cell and rat work.",
  },
  visoluten: {
    lineage: "a natural eye-tissue peptide complex (A-11)",
    sourceIds: ["pmid:12195242", "pmid:11521426", "pmid:30859383"],
    productNote:
      "Visoluten isn't indexed in PubMed; related studies used injectable retinal drugs.",
  },
  ventfort: {
    lineage: "a natural blood-vessel peptide complex (A-3)",
    sourceIds: ["pmid:27383168", "pmid:36611900", "pmid:25408528"],
    productNote:
      "Ventfort isn't indexed in PubMed; vascular peptide research is cell and animal work.",
  },
  vesugen: {
    lineage:
      "a synthesized vascular peptide (cytogen) built on the KED (Lys-Glu-Asp) sequence",
    sourceIds: ["pmid:25408528", "pmid:32399807", "pmid:39518916", "pmid:36611900"],
    productNote:
      "Vesugen has no published human trials; KED research is in cells.",
  },
  chelohart: {
    lineage: "a natural heart-muscle peptide complex (A-14)",
    sourceIds: ["pmid:36611900"],
    productNote: "Chelohart has no published human trials.",
  },
  thyreogen: {
    lineage: "a natural thyroid-gland peptide complex (A-2)",
    sourceIds: ["pmid:16075681"],
    productNote:
      "Thyreogen itself hasn't been tested in published trials, and it is not a substitute for thyroid medicine.",
  },
  pielotax: {
    lineage: "a natural kidney peptide complex (A-9)",
    sourceIds: ["pmid:24958378", "pmid:26515176"],
    productNote:
      "Pielotax has no published human trials; kidney peptide research is cell and rat work.",
  },
  testoluten: {
    lineage: "a natural testicular peptide complex (A-13)",
    sourceIds: [],
    productNote:
      "Testoluten itself has no published human trials.",
  },
  gotratix: {
    lineage: "a natural muscle-tissue peptide complex (A-18)",
    sourceIds: [],
    productNote:
      "Gotratix isn't indexed in PubMed; athlete reports in marketing aren't published trials.",
  },
  bonomarlot: {
    lineage: "a natural bone-marrow peptide complex (A-20)",
    sourceIds: [],
    productNote: "Bonomarlot has no published human trials.",
  },
  panaxod: {
    lineage: "a Panax ginseng adaptogen complex",
    sourceIds: ["pmid:29624410", "ref:nccih-ginseng"],
    productNote:
      "Panaxod as a finished formula hasn't been tested; the research is on ginseng.",
  },
  retisil: {
    lineage: "an eye-focused liquid formula with bilberry and lingonberry concentrates, rosehip, grape seed and other plant extracts, and zinc",
    sourceIds: ["pmid:32106548", "pmid:40976557"],
    productNote:
      "Retisil as a finished formula hasn't been tested in published trials.",
  },
  digemax: {
    lineage: "a digestive liquid formula with lactulose, apple and chokeberry concentrates, and herbal extracts including chamomile, peppermint, licorice and St. John's wort",
    sourceIds: ["pmid:34386514"],
    productNote:
      "Digemax as a finished formula hasn't been tested in published trials.",
  },
  olecap: {
    lineage: "a salmon and flaxseed oil omega-3 formula",
    sourceIds: ["ref:ods-omega3"],
    productNote:
      "Olecap itself hasn't been tested; omega-3 research is extensive but mixed for healthy people.",
  },
  "prime-peptide-collagen": {
    lineage:
      "a marine collagen formula built around the proprietary IPH AEN peptide",
    sourceIds: ["pmid:33742704", "pmid:30368550"],
    productNote:
      "The IPH peptide complex has no independent published trials; the research is on collagen in general.",
  },

  // Revilab line: Research Director verified pack, December 17, 2026.
  "revilab-ml-01": {
    lineage:
      "a multi-peptide oral formula combining synthesized pineal (AA-1, AEDG), B-cell immune (AA-3, KE), and liver (AA-10, EDL) short peptides with resveratrol, choline, omega-3, and vitamins E, A, and C",
    sourceIds: ["pmid:34834147", "pmid:29124531", "pmid:32399807", "pmid:26515176", "pmid:42891800"],
    productNote:
      "Revilab ML 01 as a finished formula has no PubMed-indexed trials; related peptide studies are cell and animal work, and resveratrol/vitamin studies test individual nutrients.",
  },
  "revilab-ml-02": {
    lineage:
      "a multi-peptide oral formula combining synthesized T-cell immune (AA-2, EDP), B-cell immune (AA-3, KE), bone marrow (AA-4, SAEEKEA), and liver (AA-10, EDL) short peptides with omega-3 and vitamins E, B6, and folate (B9)",
    sourceIds: ["pmid:34834147", "pmid:35408963", "pmid:28976144", "pmid:26515176"],
    productNote:
      "Revilab ML 02 as a finished formula has no PubMed-indexed trials; AA-4 has no PubMed-indexed studies, and AA-2/AA-3/AA-10 evidence is cell and animal work.",
  },
  "revilab-ml-03": {
    lineage:
      "a multi-peptide oral formula combining synthesized brain (AA-5, EDR), retina (AA-6, KE), and vascular wall (AA-7, KED) short peptides with astaxanthin, marigold lutein/zeaxanthin, choline, omega-3, and vitamins B1, B2, and B6",
    sourceIds: ["pmid:21978084", "pmid:39518916", "pmid:30859383", "pmid:36611900", "pmid:23644932", "pmid:41596351"],
    productNote:
      "Revilab ML 03 as a finished formula has no PubMed-indexed trials; brain/retina/vascular peptide studies are cell and animal work, while lutein/zeaxanthin trials tested standalone eye formulas.",
  },
  "revilab-ml-04": {
    lineage:
      "a multi-peptide oral formula combining synthesized pineal (AA-1, AEDG), vascular wall (AA-7, KED), and cardiac muscle (AA-8, AEDR) short peptides with resveratrol, rutin, omega-3, and niacin (vitamin PP)",
    sourceIds: ["pmid:29124531", "pmid:36611900", "pmid:20210190", "pmid:42891800"],
    productNote:
      "Revilab ML 04 as a finished formula has no PubMed-indexed trials; vascular and cardiac peptide research is cell and animal work, and resveratrol studies test standalone doses.",
  },
  "revilab-ml-05": {
    lineage:
      "a multi-peptide oral formula combining synthesized T-cell immune (AA-2, EDP), bronchial (AA-14, AEDL), and lung/stomach-wall (AA-15, EDG) short peptides with omega-3, vitamins E and A, and licorice root extract",
    sourceIds: ["pmid:35408963", "pmid:21240358", "pmid:22808515", "pmid:22803085", "pmid:42292819"],
    productNote:
      "Revilab ML 05 as a finished formula has no PubMed-indexed trials; bronchial, lung, and thymic peptide studies are cell and animal work.",
  },
  "revilab-ml-06": {
    lineage:
      "a multi-peptide oral formula combining synthesized liver (AA-10, EDL), pancreas (AA-11, KEDW), and lung/stomach-wall (AA-15, EDG) short peptides with omega-3 and licorice, artichoke, plantain, and wild strawberry leaf extracts",
    sourceIds: ["pmid:22808515", "pmid:26515176", "pmid:27909961", "pmid:34834147", "pmid:42292819"],
    productNote:
      "Revilab ML 06 as a finished formula has no PubMed-indexed trials; liver, pancreatic, and mucosal peptide studies are cell and animal work.",
  },
  "revilab-ml-07": {
    lineage:
      "a multi-peptide oral formula for men combining synthesized pineal (AA-1, AEDG), vascular wall (AA-7, KED), testicular (AA-12, KEDG), and bladder (AA-13, ED) short peptides with L-arginine, L-carnitine, omega-3, and zinc citrate",
    sourceIds: ["pmid:25408528", "pmid:29124531", "pmid:36611900", "pmid:19024016", "pmid:34834147"],
    productNote:
      "Revilab ML 07 as a finished formula has no PubMed-indexed trials; AA-12/AA-13 peptide research is limited to cell and animal work, while zinc and L-carnitine have general nutritional roles.",
  },
  "revilab-ml-08": {
    lineage:
      "a multi-peptide oral formula for women combining synthesized pineal (AA-1, AEDG), vascular wall (AA-7, KED), cartilage (AA-9, AED), and bladder (AA-13, ED) short peptides with resveratrol, L-arginine, and omega-3",
    sourceIds: ["pmid:18306703", "pmid:29124531", "pmid:36611900", "pmid:32399807", "pmid:42891800"],
    productNote:
      "Revilab ML 08 as a finished formula has no PubMed-indexed trials; pineal, vascular, cartilage, and bladder peptide evidence is cell and animal work.",
  },
  "revilab-ml-09": {
    lineage:
      "a multi-peptide oral formula combining synthesized B-cell immune (AA-3, KE), vascular wall (AA-7, KED), and cartilage (AA-9, AED) short peptides with chondroitin sulfate, omega-3, barley-sprout SOD, catalase, and carnosine",
    sourceIds: ["pmid:18306703", "pmid:32399807", "pmid:36611900", "pmid:39153379", "pmid:35588467"],
    productNote:
      "Revilab ML 09 as a finished formula has no PubMed-indexed trials; cartilage and vascular peptide evidence is cell and animal work, while chondroitin trials test standalone doses.",
  },
  "revilab-sl-01": {
    lineage:
      "a sublingual liquid formula combining synthesized vascular wall (AA-7, KED) and cardiac muscle (AA-8, AEDR) short peptides in a botanical, propolis, and dihydroquercetin base",
    sourceIds: ["pmid:36611900", "pmid:20210190", "pmid:36979488", "pmid:41958938", "pmid:42292819"],
    productNote:
      "Revilab SL 01 as a finished formula has no PubMed-indexed trials, and sublingual bioavailability of the finished drops is manufacturer-claimed rather than clinically verified; KED and AEDR evidence is cell and animal work.",
  },
  "revilab-sl-02": {
    lineage:
      "a sublingual liquid formula combining synthesized brain (AA-5, EDR), retina (AA-6, KE), and vascular wall (AA-7, KED) short peptides in a botanical, propolis, and dihydroquercetin base",
    sourceIds: ["pmid:21978084", "pmid:39518916", "pmid:30859383", "pmid:36611900", "pmid:41958938"],
    productNote:
      "Revilab SL 02 as a finished formula has no PubMed-indexed trials; brain, retinal, and vascular peptide evidence is cell and animal work.",
  },
  "revilab-sl-03": {
    lineage:
      "a sublingual liquid formula combining synthesized pineal (AA-1), T-cell immune (AA-2, EDP), and B-cell immune (AA-3, KE) short peptides in a botanical, propolis, and dihydroquercetin base",
    sourceIds: ["pmid:29124531", "pmid:35408963", "pmid:28976144", "pmid:34834147", "pmid:41958938"],
    productNote:
      "Revilab SL 03 as a finished formula has no PubMed-indexed trials; pineal and immune peptide studies are cell and animal work. Note: EU web page prints a likely typo for AA-1 (lysine instead of glycine).",
  },
  "revilab-sl-04": {
    lineage:
      "a sublingual liquid formula combining synthesized B-cell immune (AA-3, KE), cartilage (AA-9, AED), and muscle/carnosine (AA-17, beta-alanyl-L-histidine) short peptides in a botanical, propolis, and dihydroquercetin base",
    sourceIds: ["pmid:18306703", "pmid:32399807", "pmid:39153379", "pmid:34834147", "pmid:41958938"],
    productNote:
      "Revilab SL 04 as a finished formula has no PubMed-indexed trials; cartilage and immune peptide evidence is cell and animal work, and AA-17 is confirmed as carnosine (beta-alanyl-L-histidine).",
  },
  "revilab-sl-05": {
    lineage:
      "a sublingual liquid formula combining synthesized liver (AA-10, EDL), pancreas (AA-11, KEDW), and lung/stomach-wall (AA-15, EDG) short peptides in a botanical, propolis, and dihydroquercetin base",
    sourceIds: ["pmid:22808515", "pmid:26515176", "pmid:27909961", "pmid:34834147", "pmid:41958938", "pmid:42292819"],
    productNote:
      "Revilab SL 05 as a finished formula has no PubMed-indexed trials; liver, pancreatic, and mucosal peptide research is cell and animal work.",
  },
  "revilab-sl-06": {
    lineage:
      "a sublingual liquid formula combining synthesized B-cell immune (AA-3, KE), bronchial (AA-14, AEDL), and lung/stomach-wall (AA-15, EDG) short peptides in a botanical, propolis, and dihydroquercetin base",
    sourceIds: ["pmid:35408963", "pmid:21240358", "pmid:22808515", "pmid:22803085", "pmid:41958938"],
    productNote:
      "Revilab SL 06 as a finished formula has no PubMed-indexed trials; bronchial, lung, and immune peptide studies are cell and animal work.",
  },
  "revilab-sl-07": {
    lineage:
      "a sublingual liquid formula combining synthesized B-cell immune (AA-3), bone marrow (AA-4, SAEEKEA), and vascular wall (AA-7, KED) short peptides with folate (calcium L-methylfolate), vitamin B12 (cyanocobalamin), and a botanical/propolis/dihydroquercetin base",
    sourceIds: ["pmid:36611900", "pmid:35408963", "pmid:34834147", "pmid:41958938"],
    productNote:
      "Revilab SL 07 as a finished formula has no PubMed-indexed trials; AA-4 has no PubMed-indexed studies and AA-3/AA-7 evidence is cell work, while folate (B9) and B12 have established roles in normal blood cell formation.",
  },
  "revilab-sl-08": {
    lineage:
      "a sublingual liquid formula combining synthesized T-cell immune (AA-2, EDP), vascular wall (AA-7, KED), and urinary bladder (AA-13, ED) short peptides in a botanical, propolis, and dihydroquercetin base",
    sourceIds: ["pmid:25408528", "pmid:35408963", "pmid:36611900", "pmid:34834147", "pmid:41958938"],
    productNote:
      "Revilab SL 08 as a finished formula has no PubMed-indexed trials; immune, vascular, and bladder peptide evidence is cell and animal work.",
  },
  "revilab-sl-09": {
    lineage:
      "a sublingual liquid formula for men combining synthesized pineal (AA-1), testicular (AA-12, KEDG), urinary bladder (AA-13, ED), and prostate (AA-16, KEDP) short peptides in a botanical, propolis, and dihydroquercetin base",
    sourceIds: ["pmid:29124531", "pmid:19024016", "pmid:15085253", "pmid:36979488", "pmid:41958938"],
    productNote:
      "Revilab SL 09 as a finished formula has no PubMed-indexed trials; pineal, testicular, bladder, and prostate peptide studies are cell and animal work.",
  },
  "revilab-sl-10": {
    lineage:
      "a sublingual liquid formula for women combining synthesized pineal (AA-1), vascular wall (AA-7, KED), and urinary bladder (AA-13, ED) short peptides in a botanical, propolis, and dihydroquercetin base",
    sourceIds: ["pmid:29124531", "pmid:36611900", "pmid:34834147", "pmid:41958938"],
    productNote:
      "Revilab SL 10 as a finished formula has no PubMed-indexed trials; pineal, vascular, and bladder peptide studies are cell and animal work. Note: EU web page prints a likely typo for AA-1 (lysine instead of glycine).",
  },
  "revilab-anti-age": {
    lineage:
      "an oral antioxidant and anti-glycation capsule formula combining carnosine (dipeptide AA-17, beta-alanyl-L-histidine), taurine, alpha-lipoic acid, Haematococcus pluvialis astaxanthin, and rosemary extract",
    sourceIds: ["pmid:39153379", "pmid:41596351", "pmid:10775364", "pmid:42821252", "pmid:42313687"],
    productNote:
      "Revilab Anti-A.G.E. as a finished formula has no PubMed-indexed trials; the astaxanthin amount per capsule (at most 0.3 mg) is well below the doses used in typical human astaxanthin trials, and the manufacturer's comparison with vitamin E comes from a test-tube antioxidant assay, not human trials.",
  },
  "revilab-pro-elements": {
    lineage:
      "a non-peptide dissolvable tablet formula providing L-glycine, calcium/magnesium/zinc citrates, trace minerals (iron, copper, manganese, selenium, iodine, chromium), and vitamins A, E, D3 (140 IU/tablet), and B6",
    sourceIds: ["pmid:42687500", "pmid:40527450"],
    productNote:
      "Revilab Pro Elements contains no peptides and has no PubMed-indexed finished-product trials; it is a glycine, vitamin, and mineral supplement verified under Russian SGR RU.77.99.11.003.R.001303.04.22. The registration certificate's directions: adults take 1 tablet 2–3 times daily immediately after meals, held in the mouth until completely dissolved, for 1 month.",
  },
  "revilab-anti-age-serum-5": {
    lineage:
      "a topical cosmetic anti-aging facial serum combining synthesized pineal peptide complex AA-1 with cosmetic peptides (Leuphasyl/pentapeptide-18, SYN-COLL/palmitoyl tripeptide-5), botanical actives (Prodizia, Moist 24, Filmexel, Neodermyl), plant oils, liposomal vitamin C, vitamins A/E, and low-molecular-weight hyaluronic acid",
    sourceIds: ["pmid:27259496", "pmid:41722287", "pmid:39858482", "pmid:42943243"],
    productNote:
      "Revilab Evolution Anti-A.G.E. Serum №5 is a cosmetic skincare product with no PubMed-indexed clinical trials on the finished serum; evidence for trademarked cosmetic complexes (Prodizia, Leuphasyl, SYN-COLL, Moist 24, Neodermyl, Filmexel) is primarily supplier in vitro data and small cosmetic panels.",
  },
};
