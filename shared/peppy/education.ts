/**
 * Educational explanations for Pepita's built-in answers.
 *
 * These explain the biology and what research has examined. Products stay on the cards
 * beneath the answer. Citations are written as {pmid:123} and resolved against the
 * answer's own source list.
 */
import { normalizeCitationText } from "./citations.js";
import type { PeppySourceCard } from "./types.js";

export interface TopicEducation {
  /** What the subject is and why it matters. */
  intro: string;
  /** What research has examined, with {sourceId} markers. */
  evidence: string;
  /** Proportionate limitation. */
  limit: string;
  /** Safety line kept visible when it applies. */
  caution?: string;
  /** Extra technical detail for readers who show scientific familiarity. */
  advanced?: string;
  /** A next question about the science. */
  followUp: string;
}

export const TOPIC_EDUCATION: Record<string, TopicEducation> = {
  fatigue: {
    intro: "Feeling tired can come from many places, including sleep, daily habits and how the body produces energy. Inside cells, nutrients such as CoQ10, iron and B vitamins take part in turning food into usable energy.",
    evidence: "A review describes CoQ10's role in cellular energy production {pmid:24389208}. In a trial of women with low iron stores, iron reduced fatigue more than placebo {pmid:22777991}.",
    limit: "Supplements like these mainly matter when levels are genuinely low.",
    caution: "Tiredness lasting more than 2–3 weeks is worth checking for low iron, B12 or thyroid changes.",
    advanced: "CoQ10 works in the mitochondria, the parts of the cell that generate most of its energy.",
    followUp: "Would you like to see what research says about CoQ10 and fatigue?",
  },
  sleep: {
    intro: "Sleep timing is guided by the body's internal clock. After dark, the pineal gland releases melatonin, a hormone that signals to the body that it is night.",
    evidence: "In a small study of old monkeys and older adults, pineal peptide preparations restored night-time melatonin release {pmid:17969590}.",
    limit: "That study measured melatonin levels rather than how well people slept.",
    caution: "Loud snoring or gasping at night is worth having checked.",
    advanced: "The master clock in the hypothalamus reads light entering through the eyes and times the pineal gland's melatonin release.",
    followUp: "Would you like to know how a pineal peptide differs from melatonin?",
  },
  joints: {
    intro: "Cartilage is the smooth tissue that cushions joints. Its cells slowly rebuild it, and because cartilage has no blood vessels of its own, nutrients reach it through the fluid inside the joint.",
    evidence: "In laboratory research, the AED peptide changed the expression of ageing-related genes in human bone-marrow stem cells {pmid:32399807}.",
    limit: "Most cartilage peptide research comes from cell and animal studies.",
    caution: "A joint that swells, locks or feels hot should be checked by a clinician.",
    advanced: "Chondrocytes maintain the cartilage matrix of type II collagen and proteoglycans, and with age or heavy load that balance can tip toward breakdown.",
    followUp: "Would you like to see what research says about cartilage peptides?",
  },
  epitalon: {
    intro: "The pineal gland is a small gland in the brain that releases melatonin at night, helping the body keep its daily rhythm. Its melatonin output tends to fall with age, which is why researchers have studied peptides from this gland.",
    evidence: "In a small study of old monkeys and older adults, the pineal peptide preparations Epithalamin and Epitalon restored night-time melatonin release {pmid:17969590}.",
    limit: "Most of this work comes from one research network and used injectable preparations.",
    advanced: "In cultured human cells, Epitalon switched on telomerase, the enzyme that maintains the protective ends of chromosomes {pmid:12937682}.",
    followUp: "Would you like to see what the evidence says about Epitalon?",
  },
  thymus: {
    intro: "The thymus is a small gland behind the breastbone where T cells, a key part of the immune system, mature. It gradually shrinks with age, so researchers have looked at whether peptides from the thymus influence how immune cells develop.",
    evidence: "In laboratory research, the thymus preparation Thymalin moved human blood stem cells toward mature T-cell markers {pmid:33237528}.",
    limit: "Whether oral thymus peptide products change immune function in people has not been tested in independent trials.",
    advanced: "Modelling and cell work has examined how the KE and EW dipeptides in Thymalin relate to immune and inflammatory gene activity {pmid:37686182}.",
    followUp: "Would you like to see what research says about thymus peptides?",
  },
  eyes: {
    intro: "The retina is the light-sensing layer at the back of the eye. It is highly active and exposed to light all day, so researchers study both the nutrients concentrated there and peptides associated with retinal tissue.",
    evidence: "A research overview describes how retinal peptides are proposed to act on gene expression in the retina {pmid:30859383}.",
    limit: "Human studies of retinal peptides are small and used injectable preparations.",
    caution: "Any sudden change in vision should be checked the same day.",
    followUp: "Would you like to see what research says about retinal peptides?",
  },
  heart: {
    intro: "The heart pumps blood through a network of vessels whose inner lining helps control circulation. With age, these vessel-lining cells renew more slowly, which is why vascular peptides have drawn research interest.",
    evidence: "In ageing vascular cell cultures, short vascular peptides increased cell-renewal markers {pmid:25408528}.",
    limit: "Most vascular peptide research comes from cell and animal studies.",
    caution: "Chest pain or pressure needs urgent care.",
    advanced: "In old rats, a vascular peptide preparation increased microvessel density in the brain cortex {pmid:27383168}.",
    followUp: "Would you like to see what research says about vascular peptides?",
  },
  brain: {
    intro: "Memory and focus depend on networks of brain cells that communicate constantly. As we age, these cells become more vulnerable to stress, so researchers have studied whether short peptides associated with the brain can help protect them.",
    evidence: "In laboratory research, the EDR peptide reduced age-related changes in neurons {pmid:39518916}.",
    limit: "Most of this evidence comes from cell and animal research.",
    caution: "Memory changes that are new or getting worse should be checked by a doctor.",
    advanced: "In cell cultures, Pinealon limited oxidative stress and cell death {pmid:21978084}.",
    followUp: "Would you like to see what research says about brain peptides?",
  },
  immune: {
    intro: "The immune system relies on cells made in the bone marrow and trained in the thymus, the gland where T cells mature. Because the thymus shrinks with age, researchers have studied peptides from these tissues.",
    evidence: "In laboratory research, the thymus preparation Thymalin moved human blood stem cells toward mature T-cell markers {pmid:33237528}.",
    limit: "Oral thymus peptide products have not been tested in comparable trials.",
    caution: "Frequent illness or unexplained fevers should be checked.",
    advanced: "Modelling and cell work has examined how the KE and EW dipeptides in Thymalin relate to immune and inflammatory gene activity {pmid:37686182}.",
    followUp: "Would you like to see what research says about thymus peptides?",
  },
  liver: {
    intro: "The liver processes nutrients, makes bile for digestion and clears many substances from the blood. Researchers have studied whether short peptides associated with the liver influence how its cells function with age.",
    evidence: "In old rats, the liver peptide Livagen shifted digestive-enzyme activity toward levels seen in young rats {pmid:16075683}.",
    limit: "There are no human trials of oral liver peptide products.",
    caution: "Yellowing skin or eyes needs a doctor's check.",
    advanced: "In laboratory research, the liver peptide Livagen activated condensed chromatin in lymphocytes taken from older people {pmid:12533768}.",
    followUp: "Would you like to see what research says about liver peptides?",
  },
  respiratory: {
    intro: "The airways are lined with cells that move mucus and particles out of the lungs. Researchers have studied whether short peptides associated with the bronchi influence how this lining maintains itself.",
    evidence: "In ageing human cell cultures, pancreatic, bronchial and vascular short peptides raised differentiation markers in their matching cell types {pmid:22808515}.",
    limit: "There are no human trials of oral bronchial peptide products.",
    caution: "Chest pain, coughing up blood or struggling to breathe needs urgent care.",
    advanced: "In a rat model of chronic lung damage, the bronchial tetrapeptide Bronchogen improved bronchial lining structure {pmid:26468022}.",
    followUp: "Would you like to see what research says about bronchial peptides?",
  },
  digestion: {
    intro: "Digestion depends on the stomach, liver and pancreas working together to break down food and absorb nutrients. Researchers have studied short peptides associated with each of these organs.",
    evidence: "In old rhesus monkeys, the pancreatic tetrapeptide Pancragen improved pancreatic endocrine function {pmid:25946840}.",
    limit: "Most of this research comes from cell and animal studies.",
    caution: "Blood in the stool needs a doctor.",
    followUp: "Would you like to see what research says about digestive peptides?",
  },
  kidney: {
    intro: "The kidneys filter waste from the blood and help balance fluids and minerals. Researchers have studied whether peptides from kidney tissue influence how kidney cells renew themselves with age.",
    evidence: "In ageing kidney-cell cultures, a kidney polypeptide complex activated cell-renewal markers {pmid:24958378}.",
    limit: "There are no human trials of oral kidney peptide products.",
    caution: "Anyone with a kidney concern should ask their clinician first.",
    advanced: "In old rats, a kidney polypeptide complex changed markers of kidney function and raised antioxidant enzyme activity {pmid:30607912}.",
    followUp: "Would you like to see what research says about kidney peptides?",
  },
  men: {
    intro: "Healthy aging in men involves several systems changing together, including hormone rhythms, immune function and circulation. Researchers in the Khavinson tradition have studied pineal and thymus peptides in this context.",
    evidence: "In a small study of old monkeys and older adults, the pineal peptide preparations Epithalamin and Epitalon restored night-time melatonin release {pmid:17969590}.",
    limit: "The evidence is still emerging and comes largely from related injectable preparations.",
    followUp: "Would you like to know how peptide bioregulators work?",
  },
  "male-reproductive": {
    intro: "The testes produce testosterone and sperm, and the prostate contributes fluid that supports sperm. Peptides from these tissues are proposed to signal to the tissue they come from.",
    evidence: "",
    limit: "There are no published trials of oral testicular or prostate peptide products.",
    caution: "New urinary symptoms should be checked by a doctor before choosing a supplement.",
    followUp: "Would you like to know how peptide bioregulators work?",
  },
  women: {
    intro: "The ovaries produce hormones that shape the menstrual cycle, and their activity changes during the transition to menopause. Researchers have explored peptides from ovarian tissue as possible signals to that tissue.",
    evidence: "",
    limit: "This idea rests mainly on general cell and animal work, and the finished products have no published trials.",
    followUp: "Would you like to know how peptide bioregulators work?",
  },
  skin: {
    intro: "Skin, hair and nails depend on structural proteins such as collagen and keratin. Collagen production slows with age, so researchers study both the nutrients used to build it and peptides that may influence skin cells.",
    evidence: "A meta-analysis of 19 trials found that hydrolysed collagen improved skin hydration and elasticity compared with placebo {pmid:33742704}.",
    limit: "Many of those trials were short, and peptide research on skin is mostly in cells.",
    advanced: "In human skin fibroblasts aged in culture, short peptides affected proliferation and ageing markers {pmid:27259496}.",
    followUp: "Would you like to see what research says about collagen and skin?",
  },
  muscle: {
    intro: "Muscles adapt to training by rebuilding their proteins, which depends on enough dietary protein and recovery. Peptides from muscle tissue are proposed to act as signals to muscle cells.",
    evidence: "",
    limit: "The muscle peptide line has not been studied in published trials.",
    followUp: "Would you like to know how peptide bioregulators work?",
  },
  thyroid: {
    intro: "The thyroid is a gland in the neck whose hormones set the pace of the body's energy use and temperature. Nearby, the parathyroid glands help keep calcium balanced.",
    evidence: "A controlled study examined a thyroid peptide bioregulator in older residents with reduced thyroid function {pmid:16075681}.",
    limit: "The published details of that study are limited, and a thyroid peptide is not a substitute for thyroid medicine.",
    caution: "Extra iodine can backfire without testing.",
    followUp: "Would you like to see what research says about thyroid peptides?",
  },
  stress: {
    intro: "The body's stress response is coordinated by the brain and the adrenal glands, which release hormones such as cortisol. Researchers have explored adrenal peptides and plant adaptogens in relation to everyday stress.",
    evidence: "A systematic review of 10 studies found modest evidence that ginseng reduces fatigue {pmid:29624410}.",
    limit: "Evidence for adrenal peptides in people is lacking.",
    caution: "Low mood lasting over two weeks deserves support from a clinician.",
    followUp: "Would you like to see what research says about stress and adaptogens?",
  },
  bladder: {
    intro: "The bladder stores urine and releases it when its muscle contracts. Peptides from bladder tissue are proposed to act as signals to the tissue they come from.",
    evidence: "",
    limit: "There are no published trials of oral bladder peptide products.",
    caution: "Pain, burning or blood in the urine should be checked by a doctor first.",
    followUp: "Would you like to know how peptide bioregulators work?",
  },
  longevity: {
    intro: "Aging involves gradual changes in how cells produce proteins, renew themselves and respond to hormones. Peptide bioregulators were developed to explore whether short peptides could influence some of these processes.",
    evidence: "In laboratory research, the AED, KED and KE peptides changed the expression of ageing-related genes in human bone-marrow stem cells {pmid:32399807}.",
    limit: "No supplement has been shown in robust human trials to slow aging.",
    followUp: "Would you like to know how peptide bioregulators work?",
  },
};

/** Replaces {sourceId} markers with numbered citations into `sources`. */
export function citeEducation(text: string, sources: readonly PeppySourceCard[]): string {
  const marked = text.replace(/\s*\{((?:pmid|ref):[^}]+)\}/g, (_m, id: string) => {
    const at = sources.findIndex(s => s.id === id);
    return at >= 0 ? ` [${at + 1}]` : "";
  });
  return normalizeCitationText(marked, sources);
}

/** Source ids an educational passage cites. */
export function educationSources(text: string): string[] {
  return Array.from(text.matchAll(/\{((?:pmid|ref):[^}]+)\}/g), m => m[1]);
}

export const PINEAL_THYROID = {
  intro: "The pineal gland and the thyroid are both hormone-producing glands. The pineal gland releases melatonin at night to help set the body's daily rhythm, while the thyroid's hormones regulate how quickly the body uses energy.",
  evidence: "A review of experimental studies describes a mutual relationship between the pineal gland and the thyroid, with melatonin mostly inhibiting thyroid growth and function {pmid:12019356}.",
  limit: "This connection has been difficult to confirm in people, so how much it matters for human thyroid function remains uncertain.",
  advanced: "Separately, in chickens with the pituitary removed, the tetrapeptide Ala-Glu-Asp-Gly was followed by changes in thyroid hormone levels and thyroid structure {pmid:19024016}.",
};
