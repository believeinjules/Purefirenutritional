import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "wouter";
import { ChevronRight } from "lucide-react";
import { fetchProducts, type Product } from "@/lib/productsStorage";
import { products as catalogProducts } from "@/data/products";
import { tagsFor } from "@/data/productTags";
import { packageCountLabel } from "@/lib/productFacts";
import { responsiveImage } from "@/lib/responsiveImage";
import { formatUSD } from "@shared/format-price";
import { isHiddenProduct } from "@shared/hidden-products";

/**
 * "Guided by System. Grounded in Science." — interactive category tabs with a
 * three-card product shelf (preview, Dec 2026). Replaces the four category
 * panels with text-only product pills. Product names, images, capsule counts
 * and prices come from the live catalog (fetchProducts), never hardcoded.
 */

export type GuidedCategory = {
  id: string;
  title: string;
  description: string;
  /** Exactly three featured catalog product ids, in display order. */
  productIds: readonly [string, string, string];
  href: string;
  cta: string;
};

/** Discreet class label derived from the product's collection tag. */
export function classificationLabel(productId: string): string | undefined {
  const tags = tagsFor(productId);
  if (tags.includes("collection:khavinson-cytomaxes")) return "Cytomax";
  if (tags.includes("collection:khavinson-cytogens")) return "Cytogen";
  if (tags.includes("collection:revilab")) return "Revilab";
  if (tags.includes("collection:prime-peptide")) return "Prime Peptide";
  if (productId.startsWith("gpl-")) return "GPL";
  return undefined;
}

/** Concise, compliant one-line formula description (structure / educational wording only). */
const FORMULA_LINE: Readonly<Record<string, string>> = {
  "prime-peptide-brain": "Brain Peptide Complex Formula",
  cerluten: "Natural Brain Peptide Bioregulator",
  pinealon: "Synthesized Brain Peptide",
  gotratix: "Natural Muscle Peptide Bioregulator",
  chelohart: "Natural Heart Peptide Bioregulator",
  "revilab-ml-04": "Multi-Peptide Cardiovascular Formula",
  endoluten: "Natural Pineal Peptide Bioregulator",
  "revilab-anti-age": "Antioxidant Nutritional Formula",
  "gpl-man": "Multi-Peptide Formula for Men",
  "gpl-femme": "Multi-Peptide Formula for Women",
  vladonix: "Natural Thymus Peptide Bioregulator",
  svetinorm: "Natural Liver Peptide Bioregulator",
  thyreogen: "Natural Thyroid Peptide Bioregulator",
  pielotax: "Natural Kidney Peptide Bioregulator",
};

/** Transparent cutout PNGs for shelf products whose catalog photo has a non-white backdrop. */
const SHELF_IMAGE_OVERRIDE: Readonly<Record<string, string>> = {
  "prime-peptide-brain": "/images/shelf/prime-peptide-brain.png",
  endoluten: "/images/shelf/endoluten.png",
  pielotax: "/images/shelf/pielotax.png",
};

export function formulaLine(product: Pick<Product, "id" | "category">): string {
  return FORMULA_LINE[product.id] ?? product.category;
}

type CatalogProduct = Product;

const initialCatalog = (): CatalogProduct[] =>
  typeof window === "undefined" ? (catalogProducts as unknown as CatalogProduct[]) : [];

export default function GuidedSystemShelf({ categories }: { categories: readonly GuidedCategory[] }) {
  const [activeId, setActiveId] = useState(categories[0]?.id);
  const [catalog, setCatalog] = useState<CatalogProduct[]>(initialCatalog);
  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    let cancelled = false;
    fetchProducts()
      .then((list) => {
        if (!cancelled && list.length > 0) setCatalog(list);
      })
      .catch(() => {
        if (!cancelled) setCatalog(catalogProducts as unknown as CatalogProduct[]);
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
    .filter((p): p is CatalogProduct => Boolean(p) && !isHiddenProduct(p));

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
      {/* Category tabs */}
      <div
        role="tablist"
        aria-label="Shop by system"
        className="grid grid-cols-2 gap-x-4 gap-y-1 border-b border-gray-200 md:flex md:justify-center md:gap-10"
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
                "-mb-px border-b-2 px-1 pb-3 pt-2 text-center text-sm leading-snug transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 focus-visible:ring-offset-2 md:text-[15px] " +
                (selected
                  ? "border-[#E8622A] font-semibold text-gray-900"
                  : "border-transparent font-medium text-gray-500 hover:text-gray-800")
              }
              style={{ fontFamily: "'Inter', 'Inter Fallback', sans-serif" }}
            >
              {c.title}
            </button>
          );
        })}
      </div>

      {/* Active category panel */}
      <div role="tabpanel" id={panelId} aria-labelledby={tabId(active.id)} tabIndex={0} className="focus:outline-none">
        <p className="mx-auto mt-6 max-w-2xl text-center text-sm leading-relaxed text-gray-500 md:text-base">
          {active.description}
        </p>

        <ul className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-6" aria-label={active.title + " featured formulas"}>
          {shelf.map((product) => {
            const href = "/products/" + product.id;
            const badge = classificationLabel(product.id);
            const count = packageCountLabel(product);
            const line = formulaLine(product);
            const cutoutSrc = SHELF_IMAGE_OVERRIDE[product.id];
            const imageSrc = cutoutSrc ?? product.image;
            return (
              <li
                key={product.id}
                className="flex items-stretch gap-4 rounded-2xl border border-gray-100 bg-white p-3 md:flex-col md:gap-0 md:p-0 md:overflow-hidden"
                data-testid="guided-shelf-card"
              >
                <Link
                  href={href}
                  aria-label={"View " + product.name}
                  className="relative block w-[112px] flex-shrink-0 self-stretch overflow-hidden rounded-xl md:w-auto md:rounded-none focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2"
                  style={{ backgroundColor: "#F7F5F1" }}
                >
                  <span className="block aspect-square w-full md:aspect-[4/3]">
                    {imageSrc ? (
                      <img
                        {...(cutoutSrc
                          ? { src: cutoutSrc }
                          : responsiveImage(imageSrc, "(min-width: 768px) 30vw, 112px", 640))}
                        alt={product.imageAlt || product.name}
                        width={400}
                        height={400}
                        loading="lazy"
                        decoding="async"
                        className="absolute inset-0 h-full w-full object-contain p-3 md:p-5"
                        style={cutoutSrc ? undefined : { mixBlendMode: "multiply" }}
                      />
                    ) : null}
                  </span>
                  {badge ? (
                    <span
                      className="hidden md:inline-block absolute left-3 top-3 rounded-full border border-stone-200 bg-white/85 px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.12em] text-stone-600"
                      data-testid="guided-shelf-badge"
                    >
                      {badge}
                    </span>
                  ) : null}
                </Link>

                <div className="flex min-w-0 flex-1 flex-col justify-center py-1 md:p-5">
                  {badge ? (
                    <span className="mb-1 inline-block w-fit rounded-full border border-stone-200 bg-[#F7F5F1] px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.1em] text-stone-600 md:hidden">
                      {badge}
                    </span>
                  ) : null}
                  <Link href={href} className="block focus:outline-none focus-visible:underline">
                    <h3 className="text-xl font-semibold leading-tight text-gray-900 transition-colors hover:text-orange-600 md:text-2xl">
                      {product.name}
                    </h3>
                  </Link>
                  <p className="mt-1 text-xs leading-snug text-gray-500 md:text-sm">
                    {line}
                    {count ? (
                      <>
                        {" · "}
                        <span className="whitespace-nowrap">{count}</span>
                      </>
                    ) : null}
                  </p>
                  <div className="mt-3 flex items-baseline justify-between gap-3">
                    <span className="text-base font-semibold text-gray-900" data-testid="guided-shelf-price">
                      {formatUSD(product.priceUSD)}
                    </span>
                    <Link
                      href={href}
                      className="text-xs font-medium text-gray-600 underline-offset-4 transition-colors hover:text-orange-600 hover:underline md:text-sm"
                      aria-label={"View formula: " + product.name}
                    >
                      View Formula →
                    </Link>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="mt-8 flex flex-col items-center justify-center gap-3 text-center sm:flex-row sm:gap-8">
          <Link href={active.href}>
            <button
              type="button"
              className="flex items-center gap-1.5 text-sm font-semibold text-orange-600 transition-colors hover:text-orange-700"
            >
              {active.cta} <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </Link>
          <p className="text-sm text-gray-500">
            Not sure which peptide fits your cycle?{" "}
            <Link href="/ai-assistant" className="font-medium text-gray-700 underline underline-offset-4 hover:text-orange-600">
              Ask Pepita AI
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
