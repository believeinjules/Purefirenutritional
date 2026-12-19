import { Link } from "wouter";
import { ArrowRight } from "lucide-react";
import { ProductGridCard } from "@/components/ProductListingCard";
import QuickAddToCart, { type QuickAddProduct } from "@/components/QuickAddToCart";
import { shortDescription } from "@/lib/categoryCatalog";
import type { Product } from "@/lib/productsStorage";
import type { ReviewSummary } from "@shared/reviews";
import { formatUSD } from "@shared/format-price";
import { isHiddenProduct } from "@shared/hidden-products";

/**
 * /products/collection/revilab only (local preview v3, Dec 2026): responsive
 * editorial introduction — stacked "rēvilab / Preparations" heading, frameless
 * product-family photograph, intro paragraph — followed by a concise educational
 * body, a 4-card highlighted shelf with Add to Cart, and the full shoppable
 * grouped catalog behind "View All". Other collection, system and goal pages are
 * unchanged.
 * Guardrails: Revilab SL = "oral liquid drops"; Pro Elements is non-peptide;
 * Serum №5 is cosmetic / skin appearance only.
 */

type SubGroup = { label: string; note: string; match: (id: string) => boolean };
type Group = { id: string; heading: string; note?: string; subs: SubGroup[] };

const GROUPS: Group[] = [
  {
    id: "revilab-multi-peptide",
    heading: "Multi-Peptide Combination Formulas",
    subs: [
      { label: "Revilab ML 01–09", note: "Oral capsules", match: (id) => id.startsWith("revilab-ml-") },
      { label: "Revilab SL 01–10", note: "Oral liquid drops", match: (id) => id.startsWith("revilab-sl-") },
    ],
  },
  {
    id: "revilab-nutritional",
    heading: "Complementary Nutritional Formulas",
    note: "Non-peptide",
    subs: [
      { label: "Revilab Anti-A.G.E.", note: "Antioxidant capsules with carnosine", match: (id) => id === "revilab-anti-age" },
      { label: "Revilab Pro Elements", note: "Amino acids, vitamins & minerals", match: (id) => id === "revilab-pro-elements" },
    ],
  },
  {
    id: "revilab-cosmetic",
    heading: "Cosmetic Skincare",
    subs: [
      {
        label: "Revilab Evolution Anti-A.G.E. Serum №5",
        note: "Cosmetic serum for skin appearance",
        match: (id) => id === "revilab-anti-age-serum-5",
      },
    ],
  },
];

/** Highlighted shelf: in-stock Revilab preparations (catalog order as listed). */
const HIGHLIGHT_IDS = ["revilab-ml-01", "revilab-ml-03", "revilab-ml-04", "revilab-anti-age"] as const;

const HIGHLIGHT_IMAGE: Readonly<Record<string, string>> = {
  "revilab-ml-01": "/images/shelf/revilab-ml-01.png",
  "revilab-ml-03": "/images/shelf/revilab-ml-03.png",
  "revilab-ml-04": "/images/shelf/revilab-ml-04.png",
  "revilab-anti-age": "/images/shelf/revilab-anti-age.png",
};

const GRID = "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-5";
const INTER = { fontFamily: "'Inter', 'Inter Fallback', sans-serif" } as const;
const GEOMETRIC = { fontFamily: "'Inter', 'Inter Fallback', system-ui, sans-serif" } as const;

const FAMILY_SRCSET =
  "/images/revilab/revilab-family-640.webp 640w, /images/revilab/revilab-family-960.webp 960w, /images/revilab/revilab-family-1280.webp 1280w";

/**
 * Single responsive grid, one copy of each element:
 * mobile  — title, photo, intro (stacked)
 * md+     — title + intro on the left (~44%), photo on the right (~56%)
 */
export function RevilabCollectionIntro() {
  return (
    <div
      className="grid grid-cols-1 gap-y-4 [grid-template-areas:'title'_'photo'_'intro'] md:grid-cols-[44fr_56fr] md:gap-x-5 md:gap-y-0 md:[grid-template-areas:'title_photo'_'intro_photo'] lg:gap-x-6"
      data-testid="revilab-collection-intro"
    >
      <h1 className="self-end [grid-area:title] md:pb-2" style={GEOMETRIC}>
        <span
          className="block font-light leading-[0.95] tracking-[-0.02em] text-gray-900"
          style={{ fontSize: "clamp(3rem, 1.6rem + 4.6vw, 5.25rem)" }}
        >
          rēvilab
        </span>
        <span
          className="mt-1 block font-normal leading-[1.05] tracking-[-0.01em] text-gray-800"
          style={{ fontSize: "clamp(2.1rem, 1.2rem + 3vw, 3.6rem)" }}
        >
          Preparations
        </span>
      </h1>

      <div className="flex items-center justify-center [grid-area:photo]" data-testid="revilab-family-visual">
        <img
          src="/images/revilab/revilab-family-1280.webp"
          srcSet={FAMILY_SRCSET}
          sizes="(min-width: 1280px) 690px, (min-width: 768px) 54vw, 100vw"
          width={1280}
          height={600}
          alt="Revilab preparations: Anti-A.G.E. box and jar, Revilab ML 01, ML 03 and ML 04 boxes, and Pro Elements bottle and box"
          loading="eager"
          fetchPriority="high"
          decoding="async"
          className="h-auto w-full max-w-[720px] object-contain"
          style={{
            WebkitMaskImage:
              "linear-gradient(to right, transparent 0, #000 7%, #000 93%, transparent 100%), linear-gradient(to bottom, transparent 0, #000 8%, #000 92%, transparent 100%)",
            WebkitMaskComposite: "source-in",
            maskImage:
              "linear-gradient(to right, transparent 0, #000 7%, #000 93%, transparent 100%), linear-gradient(to bottom, transparent 0, #000 8%, #000 92%, transparent 100%)",
            maskComposite: "intersect",
          }}
        />
      </div>

      <p className="max-w-xl self-start text-[15px] leading-relaxed text-stone-600 [grid-area:intro] md:pt-3 md:text-base">
        A product family developed with the St. Petersburg Institute of Bioregulation and Gerontology, bringing together
        multi-peptide formulas, complementary nutritional formulas and a cosmetic serum.
      </p>
    </div>
  );
}

function HighlightCard({ product }: { product: Product }) {
  const href = "/products/" + product.id;
  const src = HIGHLIGHT_IMAGE[product.id] ?? product.image;
  return (
    <div
      className="flex h-full w-[72vw] max-w-[280px] shrink-0 snap-start flex-col overflow-hidden rounded-lg border border-stone-200 bg-white sm:w-auto sm:max-w-none"
      data-testid="revilab-highlight-card"
    >
      <Link href={href} className="flex flex-1 flex-col focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500">
        <div className="flex h-36 items-center justify-center px-4 py-3" style={{ backgroundColor: "#F7F5F1" }}>
          {src ? (
            <img
              src={src}
              alt={product.imageAlt || product.name}
              width={400}
              height={400}
              loading="lazy"
              decoding="async"
              className="max-h-[116px] max-w-[82%] object-contain mix-blend-multiply"
            />
          ) : null}
        </div>
        <div className="px-4 pt-3">
          <h3 className="text-base font-semibold leading-tight text-gray-900">{product.name}</h3>
          <p className="mt-1 text-sm font-semibold text-gray-900" style={INTER} data-testid="revilab-highlight-price">
            {formatUSD(product.priceUSD)}
          </p>
        </div>
      </Link>
      <div className="px-4 pb-4 pt-3">
        <QuickAddToCart product={product as unknown as QuickAddProduct} compact fullWidth />
      </div>
    </div>
  );
}

export default function RevilabCollectionGroups({
  items,
  reviewSummaries,
}: {
  items: Product[];
  reviewSummaries: Record<string, ReviewSummary>;
}) {
  const grouped = new Set<string>();
  const sections = GROUPS.map((g) => ({
    ...g,
    subs: g.subs
      .map((sub) => {
        const products = items.filter((p) => sub.match(p.id));
        products.forEach((p) => grouped.add(p.id));
        return { ...sub, products };
      })
      .filter((sub) => sub.products.length > 0),
  })).filter((g) => g.subs.length > 0);
  const rest = items.filter((p) => !grouped.has(p.id));
  const highlights = HIGHLIGHT_IDS.map((id) => items.find((p) => p.id === id)).filter(
    (p): p is Product => Boolean(p) && !isHiddenProduct(p),
  );

  const card = (product: Product) => (
    <ProductGridCard
      key={product.id}
      product={{ ...product, description: shortDescription(product.id) }}
      reviewSummary={reviewSummaries[product.id]}
    />
  );

  return (
    <div data-testid="revilab-collection-groups">
      {/* Educational body */}
      <section className="max-w-3xl space-y-3 text-[15px] leading-relaxed text-stone-700" aria-labelledby="revilab-about">
        <h2 id="revilab-about" className="text-2xl leading-tight text-gray-900">
          About the Revilab preparations
        </h2>
        <p>
          Revilab formulas follow the peptide bioregulation research of Professor Vladimir Khavinson and his colleagues
          at the St. Petersburg Institute of Bioregulation and Gerontology. Rather than focusing on a single tissue,
          the multi-peptide preparations bring several short peptides together in one formula, paired with
          complementary nutrients.
        </p>
        <p>
          <strong className="font-semibold text-gray-900">Revilab ML 01–09</strong> are oral capsules pairing 3–4
          synthesized short peptides with targeted nutrients such as omega-3s, vitamins or botanical extracts.{" "}
          <strong className="font-semibold text-gray-900">Revilab SL 01–10</strong> are oral liquid drops pairing 2–4
          synthesized short peptides in a botanical base.
        </p>
        <p>
          The line also includes Revilab Anti-A.G.E. (antioxidant capsules built around carnosine), Revilab Pro
          Elements (a non-peptide formula of amino acids, vitamins and minerals) and Revilab Evolution Anti-A.G.E.
          Serum №5 (a cosmetic serum for skin appearance).
        </p>
      </section>

      {/* Highlighted shelf */}
      {highlights.length > 0 && (
        <section className="mt-8" aria-labelledby="revilab-highlights" data-testid="revilab-highlights">
          <h2 id="revilab-highlights" className="text-2xl leading-tight text-gray-900">
            Highlighted Revilab preparations
          </h2>
          <div className="-mx-4 mt-4 flex snap-x snap-mandatory gap-3.5 overflow-x-auto px-4 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-5 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4">
            {highlights.map((p) => (
              <HighlightCard key={p.id} product={p} />
            ))}
          </div>
          <div className="mt-4">
            <a
              href="#revilab-all-products"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-700 underline-offset-4 hover:text-orange-600 hover:underline"
              data-testid="revilab-view-all"
            >
              View All <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </section>
      )}

      {/* Full shoppable catalog */}
      <div id="revilab-all-products" className="mt-10 scroll-mt-24" data-testid="revilab-all-products">
          <nav aria-label="Revilab preparations" className="mb-8 flex flex-wrap gap-2">
            {sections.map((g) => (
              <a
                key={g.id}
                href={"#" + g.id}
                className="inline-block rounded-full border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:border-gray-400 hover:text-gray-900"
              >
                {g.heading}
              </a>
            ))}
          </nav>

          <div className="space-y-12">
            {sections.map((g) => (
              <section key={g.id} id={g.id} aria-label={g.heading} className="scroll-mt-24">
                <h2 className="text-2xl leading-tight text-gray-900 md:text-3xl">
                  {g.heading}
                  {g.note && (
                    <span className="ml-2 text-base font-normal text-gray-500" style={INTER}>
                      ({g.note})
                    </span>
                  )}
                </h2>
                <div className="mt-5 space-y-8">
                  {g.subs.map((sub) => (
                    <div key={sub.label}>
                      <h3 className="mb-3 text-base font-semibold text-gray-900" style={INTER}>
                        {sub.label}
                        <span className="ml-2 text-sm font-normal text-gray-500">{sub.note}</span>
                      </h3>
                      <div className={GRID}>{sub.products.map(card)}</div>
                    </div>
                  ))}
                </div>
              </section>
            ))}

            {rest.length > 0 && (
              <section aria-label="More from Revilab">
                <h2 className="mb-5 text-2xl leading-tight text-gray-900 md:text-3xl">More from Revilab</h2>
                <div className={GRID}>{rest.map(card)}</div>
              </section>
            )}
          </div>
      </div>

      <p className="mt-10 max-w-3xl text-xs leading-relaxed text-gray-500" data-testid="revilab-fda-disclaimer">
        *These statements have not been evaluated by the Food and Drug Administration. These products are not intended
        to diagnose, treat, cure, or prevent any disease.
      </p>
    </div>
  );
}
