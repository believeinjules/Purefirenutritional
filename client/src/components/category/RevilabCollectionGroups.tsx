import { ProductGridCard } from "@/components/ProductListingCard";
import { shortDescription } from "@/lib/categoryCatalog";
import type { Product } from "@/lib/productsStorage";
import type { ReviewSummary } from "@shared/reviews";

/**
 * /products/collection/revilab only (local preview, Dec 2026): catalogue-inspired
 * introductory collection view — editorial header with a product-family visual,
 * a concise explanation of each Revilab preparation, then the shoppable grouped
 * selection. Other collection, system and goal pages are unchanged.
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

const PREPARATIONS: { name: string; text: string; target: string }[] = [
  {
    name: "Revilab ML 01–09",
    text: "Oral capsules that pair 3–4 synthesized short peptides with complementary nutrients such as omega-3s, vitamins or botanical extracts. Each number is formulated around a different combination of body systems.",
    target: "revilab-multi-peptide",
  },
  {
    name: "Revilab SL 01–10",
    text: "Oral liquid drops that pair 2–4 synthesized short peptides in a botanical base. The same multi-peptide idea as the ML series, in liquid form.",
    target: "revilab-multi-peptide",
  },
  {
    name: "Revilab Anti-A.G.E.",
    text: "Antioxidant capsules built around carnosine, with astaxanthin, alpha-lipoic acid, rosemary extract and taurine.",
    target: "revilab-nutritional",
  },
  {
    name: "Revilab Pro Elements",
    text: "A non-peptide formula of amino acids, vitamins and minerals.",
    target: "revilab-nutritional",
  },
  {
    name: "Revilab Evolution Anti-A.G.E. Serum №5",
    text: "A cosmetic serum formulated for skin appearance.",
    target: "revilab-cosmetic",
  },
];

const FAMILY: { src: string; alt: string; className: string }[] = [
  { src: "/images/shelf/revilab-anti-age.png", alt: "Revilab Anti-A.G.E. box and jar", className: "w-[34%] self-end" },
  { src: "/images/shelf/revilab-ml-03.png", alt: "Revilab ML 03 box", className: "w-[30%] self-end" },
  { src: "/products/RevilabSL4.png", alt: "Revilab SL oral liquid drops bottle", className: "w-[16%] self-end" },
  { src: "/images/shelf/revilab-pro-elements.png", alt: "Revilab Pro Elements bottle and box", className: "w-[20%] self-end" },
];

const GRID = "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-5";
const INTER = { fontFamily: "'Inter', 'Inter Fallback', sans-serif" } as const;

export function RevilabCollectionIntro() {
  return (
    <div className="grid items-center gap-8 md:grid-cols-[1.1fr_1fr] md:gap-12" data-testid="revilab-collection-intro">
      <div>
        <p className="section-label mb-3">The Revilab Collection</p>
        <h1 className="text-4xl font-bold tracking-tight text-gray-900 md:text-5xl">Revilab Peptide Formulas</h1>
        <p className="mt-4 max-w-xl leading-relaxed text-stone-600">
          Revilab is a product family developed with the St. Petersburg Institute of Bioregulation and Gerontology.
          Its multi-peptide formulas combine several synthesized short peptides in one preparation, and the line also
          includes complementary nutritional formulas and a cosmetic serum.
        </p>
        <dl className="mt-6 divide-y divide-[#E9E1D4] border-y border-[#E9E1D4]">
          {PREPARATIONS.map((p) => (
            <div key={p.name} className="grid gap-1 py-3 sm:grid-cols-[200px_1fr] sm:gap-4">
              <dt className="text-sm font-semibold text-gray-900" style={INTER}>
                <a href={"#" + p.target} className="hover:text-orange-700">
                  {p.name}
                </a>
              </dt>
              <dd className="text-sm leading-relaxed text-stone-600">{p.text}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div
        className="flex h-64 items-end justify-center gap-3 rounded-lg border border-[#E9E1D4] px-6 pb-8 pt-6 sm:h-80 md:h-[380px]"
        style={{ backgroundColor: "#FAF6EF" }}
        data-testid="revilab-family-visual"
      >
        {FAMILY.map((f) => (
          <img
            key={f.src}
            src={f.src}
            alt={f.alt}
            loading="eager"
            decoding="async"
            className={f.className + " max-h-full object-contain mix-blend-multiply"}
          />
        ))}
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

  const card = (product: Product) => (
    <ProductGridCard
      key={product.id}
      product={{ ...product, description: shortDescription(product.id) }}
      reviewSummary={reviewSummaries[product.id]}
    />
  );

  return (
    <div data-testid="revilab-collection-groups">
      <nav aria-label="Revilab preparations" className="mb-10 flex flex-wrap gap-2">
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
  );
}
