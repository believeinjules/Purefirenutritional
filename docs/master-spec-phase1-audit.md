# Pure Fire Nutritional — Master Implementation Brief: Phase 1 Repository Audit & Review Queue

**Date:** December 24, 2026  
**Baseline commit:** `c3fc60e` (`origin/main`) + local cherry-pick `57a2658` (`f78ee3f`, Pepita disclaimer/unverified wording cleanup)  
**Branch:** `pf-master-phase1-2` (local only; nothing pushed or deployed)

---

## 1. Executive Summary — What Exists, What Needs Refinement, What Is New

Pure Fire Nutritional already has a strong, production-tested Vite + React + TypeScript + Vercel serverless architecture with Firebase Auth/Firestore, Stripe Checkout, 138 prerendered routes, 1,493 automated Vitest tests, a unified `shared/product-facts.json` file, and a well-structured Pepita AI concierge (`/api/peppy`, `shared/peppy/*`, `/ai-assistant`).

| Area | Current State | Phase / Action |
|---|---|---|
| **Verified product facts (`shared/product-facts.json`, `shared/product-facts.ts`)** | 95 product records exist; 85 have source records, 86 have PDP copy. However, only 2 have structured `evidence` strings, 29 are `conflicting`, 32 are `unaudited`, 3 are `blocked`, and several fields (e.g., `cerluten.biologicalTarget`, `cerluten.contraindications`) still hold raw Russian strings. Third-party dealer URLs (e.g., `nanopeptidi.com`, `peptideproduct.com`) appear in `sources[]` and must never be rendered as shopper-facing links. | **Phase 2 (Refine + Extend):** Build a typed comparison & evidence projection layer (`shared/compare.ts`) directly over `shared/product-facts.json` + `shared/peppy/research-registry.ts` + live `fetchProducts()`, separating manufacturer info from independent research and never exposing dealer URLs or equating A/AC/AA codes. |
| **Compare with Pepita** | **Does not exist yet** as a shared storefront feature. No `CompareContext`, no floating `CompareTray`, no deterministic comparison table, and `/api/peppy` accepts only a single `productId?: string`. | **Phase 2 (New — Pilot) & Phase 3 (Route Integration):** Build `CompareContext`, `CompareTray`, `CompareWithPepita` (deterministic verified table + Pepita comparison panel), canonical `compareProductIds` in `/api/peppy`, and Phase 2 pilot on `/ai-assistant` (Cerluten + Pinealon + Revilab ML 03). |
| **Pepita AI Concierge (`/ai-assistant`, `api/peppy.ts`, `shared/peppy/*`)** | Functioning conversational concierge with live catalog cards, variant selectors, Add to Cart, PubMed search, curated research registry, and local browser fallback. Known gaps from spec & Julia's 16 screenshots: (1) `compareProductIds` not supported so multi-product comparisons can drop a product (e.g., Pinealon omitted when comparing Cerluten + Pinealon + Revilab ML 03), (2) `shared/peppy/revilab.ts` holds AA-code amino-acid sequences that risk being presented as verified label facts, (3) prompt verbosity/follow-up style and approved nuanced wording need alignment with Julia's screenshot guidelines. | **Phase 2 (Refine — Preserve all existing Add to Cart & discovery):** Add `compareProductIds` end-to-end, block unverified AA-sequence assertions in compare/chat, align `shared/peppy/prompt.ts` with concise 40–90 word progressive disclosure, one-question-at-a-time follow-ups, calm medical-query guidance, and the 3 approved nuanced phrases. |
| **Homepage (`client/src/pages/Home.tsx`)** | Black hero, system tabs ("Guided by System. Grounded in Science."), Revilab shelf, Know the Difference, collections, Show Your Work, founder section, newsletter. | **Phase 3 (Refine):** Trim hero height ~25–30% on desktop if appropriate, add compact Compare with Pepita entry point under system discovery shelf. |
| **Catalog & PDP (`Products.tsx`, `ProductDetail.tsx`)** | Search, sort, grid/list, 12 body-system pages, collection pages, PDP accordions, `FrequentlyBoughtTogether` ("Pairs well with"), reviews, Batch Passport links. | **Phase 3 (Refine):** Add small Compare controls on cards and PDP; reframe "Pairs well with" to neutral "Explore related formulations"; add "Research at a glance"; fix Cerluten variant-image mismatch (see Review Queue). |
| **Shipping Banner vs `/shipping`** | **Already aligned in code** as of Dec 15, 2026 (`client/src/lib/shippingCopy.ts`, `client/src/content/policies.ts`, `policy-pages.test.ts`): free shipping on domestic U.S. orders of $155+ only; U.K. flat rate $34 with $190 product minimum; free shipping explicitly does not apply to international orders. | **Confirmed aligned — no policy change made.** Verify live storefront cache/copy only. |
| **Analytics & Privacy (`client/index.html`, `api/_lib/peppy/handler.ts`)** | GA4 `G-44EYYCXRYZ` deferred loader in `client/index.html`. `/api/peppy` already logs only metadata (`mode`, `topics`, `sources`, `products`, `ms`) — never raw user text or IP. No custom `compare_*` or `pepita_*` GA4 events instrumented yet. | **Phase 2 / Phase 4:** Ensure all new Compare & Pepita telemetry is strictly privacy-safe (canonical IDs/counts only, zero raw user questions/health text). |
| **Trust / Authenticity / About / Peptalk** | `/batch-passport`, `/documentation`, `/about/authorized-retailer`, `/how-to-spot-a-fake` exist and function. `/peptalk` is currently a "Coming Soon!" placeholder page. `/about` and several `/learn` articles list Julia as "co-founder". | **Phase 4 (Owner review required before edits):** Flag biographical/ownership wording and Peptalk nav placement for Julia's confirmation. |

---

## 2. Verification Audit of `shared/product-facts.json` (95 Products)

- **Total product records:** 95
- **`verificationStatus` breakdown:** `verified`: 29 | `conflicting`: 29 | `unaudited`: 32 | `blocked`: 3 | `needs-approval`: 2
- **`manufacturerDirections.status` breakdown:** `verified`: 34 | `conflicting`: 25 | `unverified`: 31 | `blocked`: 3 | `needs-approval`: 2
- **Records with `sources[]`:** 85 / 95
- **Records with structured `evidence` field:** 2 / 95
- **Records with `pdp` content:** 86 / 95
- **Hidden products (must stay hidden everywhere):** `calsil-t`, `indosine`, `panaxod` (`shared/hidden-products.ts`)

### Pilot Trio Audit (`cerluten`, `pinealon`, `revilab-ml-03`)
1. **Cerluten (`cerluten`):** Cytomax, natural brain peptide complex **A-5** (20 caps $72 / 60 caps $180). `manufacturerDirections.status = "conflicting"` (RU 1–2×/day vs 2×/day); `biologicalTarget` and `contraindications` currently contain raw Russian text in `product-facts.json`. No published human clinical trials on Cerluten as a finished oral product.
2. **Pinealon (`pinealon`):** Cytogen, synthesized brain peptide complex **AC-5** (arginine, glutamic acid, aspartic acid; 20 caps / 60 caps). `manufacturerDirections.status = "conflicting"`. Literature discusses EDR tripeptide (Glu-Asp-Arg) in preclinical/cell work, but the product label does not print a sequence. No published human trials of Pinealon as a finished oral product.
3. **Revilab ML 03 (`revilab-ml-03`):** Multi-component Revilab ML capsule formula (30 caps $168) combining brain (**AA-5**), retina (**AA-6**), and vascular wall (**AA-7**) peptide complexes with astaxanthin, choline bitartrate, omega-3 PUFAs, vitamins B1/B2/B6, and marigold extract (lutein, zeaxanthin). `manufacturerDirections.status = "verified"` ("Adults: 1 capsule once a day with meals. Course duration: 4–6 weeks; the course can be repeated within a year if needed."). Finished formula has no published human clinical trials.

---

## 3. Owner Review Queue (No Speculative Changes Made)

1. **Cerluten variant-image mismatch (`client/src/data/products.ts:651`):**
   - `cerluten` currently sets a single product-level `image: "/products/cerluten5.jpg"` with no per-variant `image` on `20-count` ($72) vs `60-count` ($180). The only Cerluten image assets in `client/public/products/` need verification to confirm whether a dedicated 20-capsule bottle photo exists; if not, Phase 3 should honestly label the image as representative packaging or swap in the verified 20-cap photo once supplied.
2. **Legacy scientific claims on `client/src/pages/Science.tsx` (flagged for editorial/compliance review — NOT reused by Compare or Pepita):**
   - Lines 26, 31, 35, 268, 288, 378–386, 640–642: broad **"Gene Regulation" / "decreasing the activity of 'bad' genes while activating 'good' genes"** statements without distinguishing preclinical/in-vitro mechanisms from oral human outcomes.
   - Lines 232, 298–299, 654: **"Tissue Regeneration" / "Regenerative capabilities for tissue repair"**.
   - Lines 44, 80, 89, 103–107, 125: study abstracts referencing **cancer incidence**, **decreased mortality**, **osteoarthritis progression**, and conflating **Epithalamin/Endoluten** and **Thymalin/Vladonix** (injectable clinical work vs oral supplement SKUs).
   - Lines 168–196, 519: **"Clinical Studies" / "200+ publications, 100+ patents"** — needs clear separation of publications, patents, laboratory studies, and human clinical trials.
   - Lines 333, 395: **"Age-Related Peptide Decline"**.
3. **Manufacturer direction conflicts (25 products in `shared/product-facts.json`, including Cerluten & Pinealon):**
   - Held as `"See product label for directions."` in customer-facing UI and Compare until physical-label verification resolves the 1–2×/day vs 2×/day conflict.
4. **Revilab AA-code sequence provenance (`shared/peppy/revilab.ts`):**
   - Contains amino-acid sequences for AA codes from manufacturer/literature specs, not printed on all product labels. Compare with Pepita and Pepita's comparison mode will **never** equate A-5, AC-5, and AA-5 or present AA sequences as label-verified equivalence.
5. **Third-party dealer URLs in `shared/product-facts.json` `sources[]`:**
   - Entries such as `nanopeptidi.com` and `peptideproduct.com` exist as internal audit provenance only. Customer-facing UI must strictly filter source links to authoritative scientific/regulatory URLs (PubMed, PMC, DOI, NIH, FDA) or Pure Fire's own documentation — never external stores/dealers.
6. **Biographical & Peptalk items for Julia's confirmation (Phase 4):**
   - `/about` and `/learn` author bylines currently use "co-founder" and "20 years of experience in therapy and wellness education" — confirm exact preferred ownership/credential wording before editing.
   - `/peptalk` is currently a "Coming Soon!" placeholder — confirm whether to adjust primary nav placement until episodes launch.
7. **Shipping policy alignment:**
   - Codebase (`shippingCopy.ts`, `policies.ts`, `FreeShippingBanner.tsx`, `policy-pages.test.ts`) already aligns on domestic U.S. free shipping at $155+ and flat $34 U.K. shipping ($190 minimum, no international free shipping). No changes needed unless business policy changes.
