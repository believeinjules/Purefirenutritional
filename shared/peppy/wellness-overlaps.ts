/** Curated pairs of wellness topics commonly explored together. */
export interface WellnessOverlap {
  /** Two distinct wellness topic ids from topics.ts (order doesn't matter). */
  a: string;
  b: string;
  /** 1–2 sentences, structure/function only, on how the two are commonly explored together. */
  overlap: string;
  /** Combined structure/function overview when the customer confirms the two are related. */
  combined: string;
}

export const WELLNESS_OVERLAPS: readonly WellnessOverlap[] = [
  {
    a: "sleep",
    b: "fatigue",
    overlap:
      "Sleep and daytime energy are closely linked: the pineal gland's day-night rhythm helps set restorative sleep, and sleep is when the body restores the energy it uses during the day.",
    combined:
      "Sleep and daytime energy are often explored together, starting with sleep as the foundation. The pineal peptide complex Endoluten is studied for supporting the pineal gland's own melatonin rhythm, while energy formulas such as Ensil pair CoQ10, L-carnitine and B vitamins, nutrients involved in how cells make energy.",
  },
  {
    a: "sleep",
    b: "stress",
    overlap:
      "Stress and sleep influence each other: a calm nervous-system tone makes it easier to settle into restorative sleep, and restful sleep supports how the body handles everyday stress.",
    combined:
      "Stress and sleep are often explored together as one daily rhythm: winding down in the evening and supporting the body's everyday stress response during the day. Glandokort is a natural adrenal peptide complex studied for the everyday stress response, and Endoluten is a pineal peptide complex studied for the sleep-wake rhythm.",
  },
  {
    a: "sleep",
    b: "women",
    overlap:
      "Sleep and women's hormonal transitions are often explored together, because changing rhythms around perimenopause and menopause can affect how easily someone falls and stays asleep.",
    combined:
      "Sleep and women's hormonal transitions are often explored together. Zhenoluten is a natural ovarian peptide complex, and Revilab ML 08 and SL 10 are women's formulas for the reproductive and neuroendocrine systems, while Endoluten is the pineal peptide complex studied for the sleep-wake rhythm.",
  },
  {
    a: "sleep",
    b: "brain",
    overlap:
      "Sleep and mental clarity are closely linked: restorative sleep supports the brain processes involved in memory, attention and focus the next day.",
    combined:
      "Sleep and memory or focus are often explored together, starting with sleep quality. Endoluten is the pineal peptide complex studied for the sleep-wake rhythm, while Cerluten and Pinealon are brain peptide complexes studied for supporting brain cell function.",
  },
  {
    a: "sleep",
    b: "longevity",
    overlap:
      "Sleep and healthy ageing are often explored together, because the pineal gland's day-night rhythm is a central part of how the body keeps its daily cycles as it ages.",
    combined:
      "Sleep and healthy ageing share a common thread in the pineal gland. Endoluten is the pineal peptide complex at the centre of many healthy-ageing protocols and is studied for the sleep-wake rhythm.",
  },
  {
    a: "digestion",
    b: "immune",
    overlap:
      "The gut and the immune system are closely connected: a large share of the body's immune cells sit in the gut lining, so digestive comfort and everyday immune balance are often explored together.",
    combined:
      "Digestion and immune support are often explored together through the gut-immune connection. Stamakort is a natural stomach peptide complex, and Vladonix is a natural thymus peptide complex studied for immune function.",
  },
  {
    a: "stress",
    b: "digestion",
    overlap:
      "Stress and digestion are closely linked through the gut-brain connection: everyday stress can change gut motility and digestive comfort.",
    combined:
      "Stress and digestion are often explored together through the gut-brain connection. Glandokort is a natural adrenal peptide complex studied for the everyday stress response, and Stamakort is a natural stomach peptide complex.",
  },
  {
    a: "heart",
    b: "fatigue",
    overlap:
      "Circulation and energy are linked: blood flow delivers oxygen and nutrients to muscles and organs, which the cells use to make energy, including during activity and endurance.",
    combined:
      "Circulation and energy are often explored together. Ventfort is a natural vascular-wall peptide complex, and Ensil pairs CoQ10, L-carnitine and B vitamins, nutrients involved in how cells make energy.",
  },
  {
    a: "heart",
    b: "brain",
    overlap:
      "Circulation and brain function are linked: the brain depends on steady blood flow through small vessels to support attention and memory.",
    combined:
      "Circulation and memory or focus are often explored together through microcirculation. Ventfort is a natural vascular-wall peptide complex, and Cerluten and Pinealon are brain peptide complexes.",
  },
  {
    a: "heart",
    b: "eyes",
    overlap:
      "Circulation and eye health are linked: the retina depends on a steady supply of blood through very small vessels.",
    combined:
      "Eye health and circulation are often explored together through microcirculation. Visoluten is a natural eye-tissue peptide complex, and Revilab ML 03 combines brain, retina and vascular-wall peptides.",
  },
  {
    a: "joints",
    b: "skin",
    overlap:
      "Joints and skin share connective tissue: cartilage, skin, hair and nails all rely on structural proteins such as collagen.",
    combined:
      "Joints and skin, hair and nails are often explored together as connective-tissue support. Sigumir is a cartilage and bone peptide complex, and Prime Peptide Collagen pairs marine collagen with the IPH AEN peptide, vitamin C, copper and biotin.",
  },
  {
    a: "joints",
    b: "muscle",
    overlap:
      "Joints and muscles work together as one movement system: strong, recovered muscles help support and stabilise the joints.",
    combined:
      "Joints and muscle recovery are often explored together as movement support. Sigumir is a cartilage and bone peptide complex, and Gotratix is a natural muscle-tissue peptide complex.",
  },
  {
    a: "thyroid",
    b: "fatigue",
    overlap:
      "The thyroid helps set the pace of metabolism, which influences everyday energy levels, so thyroid support and energy are often explored together.",
    combined:
      "Thyroid support and energy are often explored together through metabolism. Thyreogen is a natural thyroid-gland peptide complex, and Ensil pairs CoQ10, L-carnitine and B vitamins, nutrients involved in how cells make energy.",
  },
  {
    a: "thyroid",
    b: "sleep",
    overlap:
      "Thyroid and sleep are often explored together, because the thyroid's role in setting metabolic pace can influence how rested or energised a person feels.",
    combined:
      "Thyroid support and sleep are often explored together through daily rhythms and metabolism. Thyreogen is a natural thyroid-gland peptide complex, and Endoluten is the pineal peptide complex studied for the sleep-wake rhythm.",
  },
  {
    a: "stress",
    b: "fatigue",
    overlap:
      "Stress and energy are closely linked: ongoing everyday stress draws on the body's reserves, and the adrenal glands are part of the everyday stress response.",
    combined:
      "Stress and energy are often explored together. Glandokort is a natural adrenal peptide complex studied for the everyday stress response, and Ensil pairs CoQ10, L-carnitine and B vitamins, nutrients involved in how cells make energy.",
  },
  {
    a: "women",
    b: "fatigue",
    overlap:
      "Energy and women's hormonal transitions are often explored together, because changing rhythms around perimenopause and menopause can affect daytime energy.",
    combined:
      "Energy and women's hormonal transitions are often explored together. Zhenoluten is a natural ovarian peptide complex, and Revilab ML 08 and SL 10 are women's formulas for the reproductive and neuroendocrine systems.",
  },
  {
    a: "men",
    b: "fatigue",
    overlap:
      "Energy and men's health after 40 are often explored together, because changing rhythms with age can affect daytime energy and stamina.",
    combined:
      "Energy and men's health after 40 are often explored together. Endoluten and Vladonix are the classic Khavinson pairing for healthy ageing, and Ensil pairs CoQ10, L-carnitine and B vitamins, nutrients involved in how cells make energy.",
  },
  {
    a: "liver",
    b: "digestion",
    overlap:
      "The liver and digestion work together: the liver makes bile, which helps break down fats, so liver support and digestive comfort are often explored together.",
    combined:
      "Liver support and digestion are often explored together. Svetinorm is a natural liver peptide complex, and Ovagen is a synthesized complex for the liver and gastrointestinal tract.",
  },
];
