import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "wouter";
import { ArrowRight } from "lucide-react";
import { fetchProducts, type Product } from "@/lib/productsStorage";
import { products as catalogProducts } from "@/data/products";
import { packageCountLabel } from "@/lib/productFacts";
import { formatUSD } from "@shared/format-price";
import { isHiddenProduct } from "@shared/hidden-products";

/**
 * "Guided by System. Grounded in Science." — interactive category tabs with an
 * asymmetrical 50/25/25 curated shelf (preview v2, Dec 2026). The first product
 * of each category is the featured Revilab preparation; the next two are
 * complementary preparations. Product names, capsule counts, availability and
 * prices come from the live catalog (fetchProducts), never hardcoded.
 * v3 (Dec 2026): compact heights — desktop cards target about 240–260px.
 */

export const REVILAB_COLLECTION_PATH = "/products/collection/revilab";

export type GuidedCategory = {
  id: string;
  title: string;
  description: string;
  /** Exactly three catalog product ids: [featured Revilab, companion, companion]. */
  productIds: readonly [string, string, string];
};

/** Concise, compliant formula descriptors (manufacturer-verified systems / product type only). */
const FORMULA_LINE: Readonly<Record<string, string>> = {
  "revilab-ml-01": "Neuroendocrine, Immune & Liver Multi-Peptide Complex",
  "revilab-ml-03": "Nervous System, Retina & Vascular Multi-Peptide Complex",
  "revilab-ml-04": "Cardiovascular & Vascular Multi-Peptide Complex",
  "revilab-ml-06": "Digestive, Liver & Pancreas Multi-Peptide Complex",
  cerluten: "Natural Brain Peptide Bioregulator",
  pinealon: "Synthesized Brain Peptide",
  gotratix: "Natural Muscle Peptide Bioregulator",
  chelohart: "Natural Heart Peptide Bioregulator",
  endoluten: "Natural Pineal Peptide Bioregulator",
  "revilab-anti-age": "Antioxidant Nutritional Complex",
  svetinorm: "Natural Liver Peptide Bioregulator",
  pielotax: "Natural Kidney Peptide Bioregulator",
};

/**
 * Pack size for single-format products with no size variants, from the
 * manufacturer formulation in shared/product-facts.json ("30 caps").
 * Variant products use packageCountLabel (e.g. "20 or 60 Capsules").
 */
const PACK_COUNT_LABEL: Readonly<Record<string, string>> = {
  "revilab-ml-01": "30 Capsules",
  "revilab-ml-03": "30 Capsules",
  "revilab-ml-04": "30 Capsules",
  "revilab-ml-06": "30 Capsules",
  "revilab-anti-age": "30 Capsules",
};

/**
 * Shelf-only copies of the featured product photos, tightly cropped to the
 * product so little blank margin is left around each box. Endoluten and
 * Pielotax are transparent cutouts; the others keep a white background and use
 * multiply blending. products.ts and the product pages are untouched.
 */
const SHELF_IMAGE_OVERRIDE: Readonly<Record<string, string>> = {
  "revilab-ml-01": "/images/shelf/revilab-ml-01.png",
  "revilab-ml-03": "/images/shelf/revilab-ml-03.png",
  "revilab-ml-04": "/images/shelf/revilab-ml-04.png",
  "revilab-ml-06": "/images/shelf/revilab-ml-06.png",
  cerluten: "/images/shelf/cerluten.png",
  pinealon: "/images/shelf/pinealon.png",
  gotratix: "/images/shelf/gotratix.png",
  chelohart: "/images/shelf/chelohart.png",
  endoluten: "/images/shelf/endoluten.png",
  "revilab-anti-age": "/images/shelf/revilab-anti-age.png",
  svetinorm: "/images/shelf/svetinorm.png",
  pielotax: "/images/shelf/pielotax.png",
};

/** Transparent cutouts: no multiply blending, so white box faces stay bright. */
const SHELF_TRANSPARENT: ReadonlySet<string> = new Set(["endoluten", "pielotax"]);

export function formulaLine(product: Pick<Product, "id" | "category">): string {
  return FORMULA_LINE[product.id] ?? product.category;
}

const initialCatalog = (): Product[] =>
  typeof window === "undefined" ? (catalogProducts as unknown as Product[]) : [];

const INTER = { fontFamily: "'Inter', 'Inter Fallback', sans-serif" } as const;

function ShelfCard({ product, featured }: { product: Product; featured: boolean }) {
  const href = "/products/" + product.id;
  const count = packageCountLabel(product) ?? PACK_COUNT_LABEL[product.id];
  const src = SHELF_IMAGE_OVERRIDE[product.id] ?? product.image;
  const blend = SHELF_TRANSPARENT.has(product.id) ? undefined : { mixBlendMode: "multiply" as const };

  return (
    <Link
      href={href}
      aria-label={product.name + " — view formula"}
      data-testid={featured ? "guided-shelf-featured" : "guided-shelf-card"}
      className={
        "group flex h-full overflow-hidden rounded-lg border transition-shadow hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 " +
        (featured
          ? "flex-row border-[#E9E1D4] bg-[#FAF6EF]"
          : "flex-col border-stone-200 bg-white md:flex-row lg:flex-col")
      }
    >
      {/* Product photography */}
      <div
        className={
          "relative flex flex-shrink-0 items-center justify-center " +
          (featured
            ? "w-[38%] px-3 py-3 sm:w-[40%] md:w-[42%] md:px-5 md:py-4 lg:w-[46%] lg:px-5"
            : "h-[104px] px-3 py-2 md:h-auto md:w-[42%] lg:h-[120px] lg:w-auto")
        }
        style={{ backgroundColor: featured ? "#FAF6EF" : "#F7F5F1" }}
      >
        {src ? (
          <img
            src={src}
            alt={product.imageAlt || product.name}
            width={400}
            height={400}
            loading="lazy"
            decoding="async"
            className={
              "object-contain " +
              (featured
                ? "max-h-[112px] max-w-[88%] md:max-h-[180px] md:max-w-[80%] lg:max-h-[196px] lg:max-w-[90%]"
                : "max-h-[88px] max-w-[86%] md:max-h-[150px] lg:max-h-[102px] lg:max-w-[82%]")
            }
            style={blend}
          />
        ) : null}
      </div>

      {/* Text — grouped tightly, vertically centered (no stretched price row) */}
      <div
        className={
          "flex min-w-0 flex-1 flex-col justify-center " +
          (featured ? "px-4 py-3.5 md:px-7 md:py-5 lg:py-5 lg:pl-3 lg:pr-6" : "px-3.5 py-3 md:px-5 md:py-4 lg:px-4 lg:pb-4 lg:pt-3")
        }
      >
        {featured ? (
          <p
            className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#8A6A3B]"
            style={INTER}
            data-testid="guided-shelf-featured-label"
          >
            Featured Formulation
          </p>
        ) : null}
        <h3
          className={
            "font-semibold leading-tight text-gray-900 transition-colors group-hover:text-orange-700 " +
            (featured ? "text-lg md:text-2xl" : "text-[15px] md:text-lg lg:text-base")
          }
        >
          {product.name}
        </h3>
        <p className={"mt-1 leading-snug text-stone-600 " + (featured ? "text-[13px] md:text-[15px]" : "text-[12px] md:text-[13px]")}>
          {formulaLine(product)}
        </p>
        {count ? <p className="mt-0.5 text-[12px] leading-snug text-stone-600 md:text-[13px]">{count}</p> : null}
        <div className="mt-2.5 flex items-baseline justify-between gap-3">
          <span
            className={"font-semibold text-gray-900 " + (featured ? "text-base md:text-lg" : "text-[15px] md:text-base")}
            style={INTER}
            data-testid="guided-shelf-price"
          >
            {formatUSD(product.priceUSD)}
          </span>
          <ArrowRight
            aria-hidden="true"
            className="h-4 w-4 self-center text-stone-500 transition-transform group-hover:translate-x-0.5 group-hover:text-orange-600"
          />
        </div>
      </div>
    </Link>
  );
}

export default function GuidedSystemShelf({ categories }: { categories: readonly GuidedCategory[] }) {
  const [activeId, setActiveId] = useState(categories[0]?.id);
  const [catalog, setCatalog] = useState<Product[]>(initialCatalog);
  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    let cancelled = false;
    fetchProducts()
      .then((list) => {
        if (!cancelled && list.length > 0) setCatalog(list);
      })
      .catch(() => {
        if (!cancelled) setCatalog(catalogProducts as unknown as Product[]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const activeIndex = Math.max(0, categories.findIndex((c) => c.id === activeId));
  const active = categories[activeIndex];
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const shelf = active.productIds
    .map((id) => byId.get(id))
    .filter((p): p is Product => Boolean(p) && !isHiddenProduct(p));

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = categories.length - 1;
    let next: number | null = null;
    if (event.key === "ArrowRight") next = index === last ? 0 : index + 1;
    else if (event.key === "ArrowLeft") next = index === 0 ? last : index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    if (next === null) return;
    event.preventDefault();
    setActiveId(categories[next].id);
    tabRefs.current[next]?.focus();
  };

  const tabId = (id: string) => baseId + "-tab-" + id;
  const panelId = baseId + "-panel";

  return (
    <div data-testid="guided-system-shelf">
      {/* Category tabs: horizontally scrollable row on mobile, four equal columns on md+ */}
      <div
        role="tablist"
        aria-label="Shop by system"
        className="-mx-4 flex gap-6 overflow-x-auto whitespace-nowrap border-b border-gray-200 px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:grid md:grid-cols-4 md:gap-0 md:overflow-visible md:px-0"
      >
        {categories.map((c, i) => {
          const selected = i === activeIndex;
          return (
            <button
              key={c.id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={tabId(c.id)}
              aria-selected={selected}
              aria-controls={panelId}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActiveId(c.id)}
              onKeyDown={(e) => onTabKeyDown(e, i)}
              className={
                "-mb-px shrink-0 border-b-2 px-1 pb-2.5 pt-1.5 text-center text-sm leading-snug transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 focus-visible:ring-offset-2 md:px-2 md:text-[15px] " +
                (selected
                  ? "border-[#E8622A] font-semibold text-gray-900"
                  : "border-transparent font-medium text-gray-500 hover:text-gray-800")
              }
              style={INTER}
            >
              {c.title}
            </button>
          );
        })}
      </div>

      {/* Active category panel */}
      <div role="tabpanel" id={panelId} aria-labelledby={tabId(active.id)} tabIndex={0} className="focus:outline-none">
        <p className="mx-auto mt-4 max-w-2xl text-center text-sm leading-relaxed text-stone-600">{active.description}</p>

        {/* Mobile: compact horizontal featured card, then the two companions in a 2-column grid.
            Tablet: featured on top, two companions below. Desktop: 50/25/25. */}
        <div
          className="mt-4 grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4"
          aria-label={active.title + " featured formulas"}
          data-testid="guided-shelf-row"
        >
          {shelf.map((product, i) => (
            <div
              key={product.id}
              className={i === 0 ? "col-span-2" : "col-span-1"}
            >
              <ShelfCard product={product} featured={i === 0} />
            </div>
          ))}
        </div>

        {/* Single compact action row */}
        <div
          className="mt-5 flex flex-wrap items-center justify-center gap-x-8 gap-y-3"
          data-testid="guided-shelf-actions"
        >
          <Link
            href={REVILAB_COLLECTION_PATH}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-700 underline-offset-4 transition-colors hover:text-orange-600 hover:underline"
            data-testid="guided-shelf-revilab-link"
          >
            Discover the Revilab Collection <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link href="/products" className="btn-primary" data-testid="guided-shelf-view-all">
            View All Products →
          </Link>
        </div>
      </div>
    </div>
  );
}
