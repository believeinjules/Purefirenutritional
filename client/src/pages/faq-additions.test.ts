import { describe, expect, it } from "vitest";
import { faqs } from "./FAQ";

const APPROVED: Record<string, string> = {
  "Do bioregulators need to be injected?": "No. The bioregulators we carry are taken by mouth as capsules, and some come in liquid or under-the-tongue forms. Some related preparations were originally developed as injections in Russia, but these products are not injectables.",
  "How long do people usually take them?": "Bioregulators are usually taken as a course for a set period, then paused, rather than every day indefinitely. Each product page lists its label directions, and your doctor can help you decide what fits you.",
  "Are they safe, and who should check with a clinician first?": "Published studies have reported few side effects, but the research is limited and no supplement is right for everyone. Check with a clinician before starting if you are pregnant or breastfeeding, under 18, take prescription medication, have a medical condition, or have surgery coming up.",
  'Are these the "Russian peptides" I\'ve heard about?': 'The bioregulators we carry were developed by researchers associated with Prof. Vladimir Khavinson at the St. Petersburg Institute of Bioregulation and Gerontology, so they\'re sometimes called "Russian peptides" informally. They\'re short, tissue-specific peptide complexes taken orally as capsules, a different class from injectable research peptides.',
  "Are bioregulators FDA approved?": "No. They are sold as dietary supplements, and the FDA does not approve supplements for effectiveness before they are sold. They are not intended to diagnose, treat, cure, or prevent any disease.",
};
const DRAFTED = [
  "How do I know a product is genuine?",
  "What's the difference between capsules and liquids?",
  "Which one should I start with?",
  "How much does shipping cost, and how long does it take?",
  "What is your return policy?",
];
const FDA_SENTENCE = "They are not intended to diagnose, treat, cure, or prevent any disease.";

describe("FAQ additions (Oct 2026)", () => {
  it("approved answers are verbatim", () => {
    for (const [q, a] of Object.entries(APPROVED)) expect(faqs.find((f) => f.question === q)?.answer, q).toBe(a);
  });
  it("no duplicate questions", () => {
    const qs = faqs.map((f) => f.question.toLowerCase());
    expect(new Set(qs).size).toBe(qs.length);
  });
  it("drafted answers are 2–4 sentences, no dosing figures or disease words", () => {
    for (const q of DRAFTED) {
      const a = faqs.find((f) => f.question === q)!.answer;
      const n = a.replace(/U\.S\./g, "US").split(/(?<=[.!?])\s+/).length;
      expect(n, q).toBeGreaterThanOrEqual(2);
      expect(n, q).toBeLessThanOrEqual(4);
      expect(a, q).not.toMatch(/\bmg\b|capsules? (daily|a day)|times (a|per) day|\bcure|disease|treat/i);
      expect(a, q).not.toMatch(/\bonly\b|exclusive/i);
    }
    for (const q of Object.keys(APPROVED)) {
      expect(APPROVED[q].replace(FDA_SENTENCE, "")).not.toMatch(/\bcure|disease|\bmg\b/i);
    }
  });
  it("links: genuine → /batch-passport + /authenticity, start → guide anchor + Ask Pepita, shipping/returns → policies", () => {
    const links = (q: string) => (faqs.find((f) => f.question === q)!.links ?? []).map((l) => l.href);
    expect(links("How do I know a product is genuine?")).toEqual(["/batch-passport", "/authenticity"]);
    expect(links("Which one should I start with?")[0]).toBe("/learn/what-are-khavinson-peptide-bioregulators#cytomaxes-vs-cytogens");
    expect(links("Which one should I start with?")[1]).toMatch(/^\/ai-assistant\?q=/);
    expect(links("How much does shipping cost, and how long does it take?")).toEqual(["/shipping"]);
    expect(links("What is your return policy?")).toEqual(["/returns"]);
  });

  it("international answer names only the U.S. and the U.K., with the U.K. rate, minimum, exclusions and VAT on the buyer", () => {
    const a = faqs.find((f) => f.question === "Do you ship internationally?")!.answer;
    expect(a).toContain("We ship to the U.S. and the United Kingdom.");
    expect(a).toContain("Shipping to the United Kingdom is $34 (flat rate). Free shipping does not apply to international orders.");
    expect(a).toContain("Orders to the United Kingdom need at least $190 in products (after any discount) and cannot include animal-tissue products such as Zhenoluten.");
    expect(a).toContain("UK import VAT and any customs duties are paid by the buyer on delivery.");
    expect(a).toContain("7 to 21 business days");
    expect(a).not.toMatch(/Canada|worldwide|most countries|Australia|New Zealand|Ireland/);
  });

  it("shipping cost answer says free shipping is for domestic U.S. orders", () => {
    const a = faqs.find((f) => f.question === "How much does shipping cost, and how long does it take?")!.answer;
    expect(a).toContain("free for domestic U.S. orders with a merchandise subtotal of $155 or more");
  });

  it("genuine answer points lot lookup to Batch Passport, not product pages", () => {
    const faq = faqs.find((f) => f.question === "How do I know a product is genuine?")!;
    expect(faq.answer).toContain(
      "Every genuine package carries a lot number and expiry date. Enter your bottle's lot number in Batch Passport.",
    );
    expect(faq.answer).not.toMatch(/listed on (each|every) product page/i);
    expect(faq.answer).toContain("Pure Fire Nutritional is an authorized U.S. retailer of Khavinson peptide bioregulators.");
    expect(faq.answer).toContain("email");
  });
});
