# Zhenoluten — comparison of the four documents with the product page and Pepita

Compared on 31 December 2026. Nothing on the live site was changed.

Sources compared:

- Live page: `https://www.purefirenutritional.com/products/zhenoluten` (HTTP 200)
- Site code on `origin/main` of `believeinjules/Purefirenutritional` at `dd88062`:
  - `client/src/data/products.ts`
  - `client/src/data/pdpCopy/cytomax.ts`
  - `shared/product-facts.json`
  - `shared/peppy/product-data.json`
  - `data/pepita-product-dataset.json`
  - `shared/peppy/storefront-directions.json`
  - `shared/peppy/safety.ts`
- Authenticity archive: `https://www.purefirenutritional.com/authenticity` lists Prime Peptide certificates only. Zhenoluten is not there.

## Registered facts used as the reference

From certificate RU.77.99.88.003.R.002508.09.25 and its annex, dated 16.09.2025:

- БАД "ЖЕНОЛУТЕН"; for women — a source of peptides.
- Tablets 0.215 g and 0.08 g; capsules 0.215 g.
- Women: 1–2 tablets (capsules) 1–2 times a day with meals. Course 1 month. If necessary, may be repeated after 3–6 months.
- Contraindications: individual intolerance to the components, pregnancy, breastfeeding, tendency to bowel function disorders (tablet form).
- Shelf life 3 years. Store dry, protected from direct sunlight, out of reach of children, 2°C to 25°C.

## Inconsistencies and gaps

| # | Where | What the site or Pepita says | What the document says | Suggested fix (not applied) |
|---|---|---|---|---|
| 1 | Live page, "Manufacturer's Labeled Directions"; `cytomax.ts`; `storefront-directions.json` | Brochure p. 37: "It is recommended to take ZHENOLUTEN® 1-2 capsules or tablets 1-2 times a day with meals. The duration of admission is 30 days. It is advisable to repeat the course in 4-6 months." | Annex: women, 1–2 tablets (capsules) 1–2 times a day with meals; 1 month; if necessary, repeat after **3–6 months**. | Keep the brochure quote labeled as the brochure. If registered instructions are added, quote the annex separately and attribute it to the annex of RU.77.99.88.003.R.002508.09.25. Do not merge 4–6 and 3–6. |
| 2 | `shared/product-facts.json` storefrontUsage; `data/pepita-product-dataset.json` label directions | "Adults: 1–2 capsules 1–2 times a day with meals. Average course: 1 month." Source is peptid.ru: "Взрослым от 14 лет…" | Registered directions address **women**, not "adults from 14". | Do not replace the brochure text automatically. Flag the audience difference for Julia. If a registered-directions line is added, say "women" and cite the annex. |
| 3 | Live page Safety; product-facts `pdp.safety` | "Not recommended during pregnancy or breastfeeding unless your doctor advises it. Do not use if you are allergic or sensitive to any component." | Annex lists pregnancy and breastfeeding as **contraindications**, and also individual intolerance and, for tablets, tendency to bowel function disorders. | Decide whether the safety text should say the Russian registration lists pregnancy and breastfeeding as contraindications. Do not present that as a US label requirement. |
| 4 | Pepita product data `contraindications`; product-facts `contraindications` | Manufacturer (RU, peptid.ru): chronic diseases, pregnancy and breastfeeding — consult the treating doctor; contraindicated for individual intolerance. | Annex: individual intolerance, pregnancy, breastfeeding, and tendency to bowel function disorders (tablets). Pregnancy and breastfeeding are contraindications on the annex, not only a reason to consult. | Record the annex wording as a separate registered-instructions source. Do not overwrite the peptid.ru quote without approval. |
| 5 | Live page and product records | Sold as 20 and 60 capsules. No capsule mass. Pepita: "capsule weight not printed". | Registered forms: tablets 0.215 g and 0.08 g; capsules 0.215 g. | Optional: note the registered capsule mass 0.215 g only if the physical product matches. Do not state the US pack is 0.215 g unless the label confirms it. Tablets are registered but not sold here; no change required unless Julia wants forms listed. |
| 6 | Live page | No registration number, no storage temperature, no shelf life. | Certificate number, 3-year shelf life, storage 2–25°C. | Optional addition, clearly labeled as the EAEU registration, not as US labeling. |
| 7 | Classification | Page calls it a dietary supplement in the product-facts FAQ ("oral dietary supplement in capsule form") and says it is not a medicine. | Registered as БАД, a biologically active food supplement for women — a source of peptides. | Compatible in general. If the registration is cited, use the registered phrase and do not upgrade it to a medicine or to FDA approval. |
| 8 | Internal site data | product-facts `pdp.directions`: "Follow the directions on your package." and `directionsBasis`: "unverified/conflicting: no regimen shown". The live page does show the brochure regimen. | Not a document conflict. | Internal inconsistency between product-facts and the live page. Note only. |
| 9 | Patent | Neither the live page nor Pepita cites patent 2290936. | Patent does not name Zhenoluten or ovaries. | Do not add a statement that patent 2290936 covers Zhenoluten. |
| 10 | Authenticity page | No Zhenoluten certificate published. | These four documents exist. | Publishing them is a separate decision for Julia. Not done. |

## Not inconsistencies

- Course length: annex "1 month"; brochure "30 days"; product-facts "Average course: 1 month." Same duration, different wording.
- Dose frequency: annex, brochure, and peptid.ru all say 1–2 times a day with meals.
- "1-2 capsules or tablets" on the brochure is consistent with both forms being registered.
- The FDA disclaimer on the live page is appropriate and should stay.

## Evidence boundaries

- Registration does not prove clinical efficacy.
- Registration is not FDA approval and is not authorization outside the EAEU.
- Patent ownership is not evidence of efficacy.
- These documents contain no preclinical study results and no human clinical results. The patent describes organotypic-culture tests for other tissues; those are patent examples, not studies of Zhenoluten, and are not treated here as preclinical evidence for Zhenoluten.
