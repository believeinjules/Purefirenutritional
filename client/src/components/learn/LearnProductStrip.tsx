import { useEffect, useId, useRef, useState } from "react";
import { Link } from "wouter";
import { Check, ShoppingCart } from "lucide-react";
import { fetchProducts, type Product } from "@/lib/productsStorage";
import { products as catalogProducts, type Product as CartProduct } from "@/data/products";
import { useCart } from "@/contexts/CartContext";
import { toastAddedToCart } from "@/lib/cartToast";
import { getProductFacts, packageCountLabel } from "@/lib/productFacts";
import {
  getDefaultCartSize,
  getSizeOptions,
  hasMultipleSizes,
  variantToCartSize,
  type CartSize,
} from "@/lib/productSize";
import { formatUSD } from "@shared/format-price";
import { getCartLineUnitUSD } from "@shared/product-prices";
import { isHiddenProduct } from "@shared/hidden-products";

/**
 * "Products discussed in this guide" — a calm editorial product strip for
 * product-focused Longevity Journal articles. Names, images, pack info, prices
 * and stock come from the live catalog (fetchProducts), never hardcoded.
 * Hidden products (shared/hidden-products.ts) are never rendered.
 */

export const LEARN_PRODUCT_STRIP_HEADING = "Products discussed in this guide";
const ADDED_FEEDBACK_MS = 2000;

/**
 * Pack size for single-format products with no size variants, from the
 * manufacturer formulation (same shelf-only labels as GuidedSystemShelf).
 */
const PACK_COUNT_LABEL: Readonly<Record<string, string>> = {
  "revilab-ml-01": "30 Capsules",
  "revilab-ml-03": "30 Capsules",
  "revilab-ml-04": "30 Capsules",
  "revilab-ml-06": "30 Capsules",
  "revilab-anti-age": "30 Capsules",
};

/** Neutral formula descriptors (same wording as GuidedSystemShelf). */
const FORMULA_LINE: Readonly<Record<string, string>> = {
  "revilab-ml-01": "Neuroendocrine, Immune & Liver Multi-Peptide Complex",
  "revilab-ml-03": "Nervous System, Retina & Vascular Multi-Peptide Complex",
};

export interface LearnProductStripProps {
  /** Catalog product ids, rendered in this order. */
  productIds: readonly string[];
  heading?: string;
  subheading?: string;
}

/** Requested ids in order → catalog products, dropping missing and hidden ones. */
export function selectStripProducts(catalog: readonly Product[], productIds: readonly string[]): Product[] {
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const seen = new Set<string>();
  const result: Product[] = [];
  for (const id of productIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const product = byId.get(id);
    if (product && !isHiddenProduct(product)) result.push(product);
  }
  return result;
}

/** Repo stock convention (shared/fulfillment.ts): product `in_stock: false` or the chosen size `inStock: false`. */
export function isStripOutOfStock(product: Product, size: CartSize): boolean {
  if (product.in_stock === false) return true;
  const variants = product.variants ?? [];
  if (variants.length === 0) return false;
  if (variants.every((v) => v.inStock === false)) return true;
  const chosen = variants.find((v) => variantToCartSize(v) === size);
  return chosen ? chosen.inStock === false : false;
}

function packLabel(product: Product, size: CartSize, multi: boolean): string | undefined {
  if (multi) return packageCountLabel(product, size);
  return (
    packageCountLabel(product) ??
    PACK_COUNT_LABEL[product.id] ??
    getProductFacts(product, undefined, product.priceUSD).sizeLabel
  );
}

// Build-time prerender (no window): use the code catalog so the static HTML
// carries the product links. In the browser, load the live catalog.
const initialCatalog = (): Product[] =>
  typeof window === "undefined" ? (catalogProducts as unknown as Product[]) : [];

function StripCard({ product }: { product: Product }) {
  const { addToCart } = useCart();
  const multi = hasMultipleSizes(product);
  const options = getSizeOptions(product);
  const [size, setSize] = useState<CartSize>(() => getDefaultCartSize(product));
  const [added, setAdded] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const groupId = useId();

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const href = "/products/" + product.id;
  const unitUSD = getCartLineUnitUSD(product, multi ? size : getDefaultCartSize(product));
  const outOfStock = isStripOutOfStock(product, size) || unitUSD === undefined;
  const pack = packLabel(product, size, multi);
  const formula = FORMULA_LINE[product.id];

  const handleAdd = () => {
    if (outOfStock) return;
    const cartSize = multi ? size : getDefaultCartSize(product);
    addToCart(product as unknown as CartProduct, 1, cartSize);
    const sizeLabel = multi ? options.find((o) => o.size === cartSize)?.label : undefined;
    toastAddedToCart(`${product.name} added to cart`, sizeLabel);
    setAdded(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setAdded(false), ADDED_FEEDBACK_MS);
  };

  return (
    <li
      className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-stone-200 bg-white"
      data-testid="learn-product-strip-card"
      data-product-id={product.id}
    >
      <Link
        href={href}
        tabIndex={-1}
        aria-hidden="true"
        className="flex h-28 items-center justify-center px-4 py-2 sm:h-52 sm:py-4"
        style={{ backgroundColor: "#F7F5F1" }}
      >
        {product.image ? (
          <img
            src={product.image}
            alt={product.name}
            width={400}
            height={400}
            loading="lazy"
            decoding="async"
            className="max-h-full max-w-[85%] object-contain"
            style={{ mixBlendMode: "multiply" }}
          />
        ) : null}
      </Link>

      <div className="flex flex-1 flex-col px-4 pb-4 pt-3.5">
        <h3 className="text-lg font-semibold leading-tight text-gray-900">
          <Link
            href={href}
            className="rounded-sm transition-colors hover:text-orange-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2"
          >
            {product.name}
          </Link>
        </h3>
        {formula ? <p className="mt-1.5 text-[13px] leading-snug text-stone-600">{formula}</p> : null}
        {pack && !multi ? <p className="mt-0.5 text-[13px] leading-snug text-stone-600">{pack}</p> : null}

        {multi ? (
          <div
            role="radiogroup"
            aria-label={`Size for ${product.name}`}
            className="mt-3 inline-flex self-start rounded-lg border border-stone-200 p-0.5"
          >
            {options.map((opt) => {
              const selected = opt.size === size;
              return (
                <button
                  key={opt.size}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  id={`${groupId}-${opt.size}`}
                  onClick={() => setSize(opt.size)}
                  className={
                    "min-h-[36px] rounded-md px-3 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 " +
                    (selected ? "bg-gray-900 text-white" : "text-stone-700 hover:bg-stone-100")
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        ) : null}

        <p className="mt-3 text-lg font-semibold text-gray-900" data-testid="learn-product-strip-price">
          {unitUSD !== undefined ? formatUSD(unitUSD) : "Price unavailable"}
        </p>

        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-3">
          <button
            type="button"
            data-add-to-cart
            onClick={handleAdd}
            disabled={outOfStock}
            aria-label={
              outOfStock
                ? `${product.name} is out of stock`
                : `Add ${product.name}${multi ? " (" + (options.find((o) => o.size === size)?.label ?? "") + ")" : ""} to cart`
            }
            className={
              "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-medium text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 " +
              (outOfStock
                ? "cursor-not-allowed bg-gray-300 text-gray-600"
                : added
                  ? "bg-green-700 hover:bg-green-700"
                  : "bg-gray-900 hover:bg-orange-600")
            }
          >
            {added ? <Check className="h-4 w-4" aria-hidden="true" /> : <ShoppingCart className="h-4 w-4" aria-hidden="true" />}
            {outOfStock ? "Out of stock" : added ? "Added to Cart" : "Add to Cart"}
          </button>
          <Link
            href={href}
            className="text-sm font-medium text-stone-700 underline-offset-4 transition-colors hover:text-orange-600 hover:underline"
            aria-label={`View ${product.name}`}
          >
            View product
          </Link>
        </div>
        <span className="sr-only" aria-live="polite">
          {added ? `${product.name} added to cart` : ""}
        </span>
      </div>
    </li>
  );
}

export default function LearnProductStrip({
  productIds,
  heading = LEARN_PRODUCT_STRIP_HEADING,
  subheading,
}: LearnProductStripProps) {
  const [catalog, setCatalog] = useState<Product[]>(initialCatalog);
  const headingId = useId();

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

  const items = selectStripProducts(catalog, productIds);
  if (items.length === 0) return null;

  return (
    <section
      aria-labelledby={headingId}
      className="not-prose my-10 rounded-lg border border-[#E9E1D4] bg-[#FAF6EF] p-4 sm:p-6"
      data-testid="learn-product-strip"
    >
      <p className="text-xs font-semibold uppercase tracking-widest text-orange-500">Pure Fire Nutritional</p>
      <h2 id={headingId} className="mt-1.5 text-xl font-semibold text-gray-900 sm:text-2xl">
        {heading}
      </h2>
      {subheading ? <p className="mt-2 text-sm leading-relaxed text-stone-600">{subheading}</p> : null}
      <ul className={"mt-4 grid grid-cols-1 gap-4 " + (items.length > 1 ? "sm:grid-cols-2" : "")}>
        {items.map((product) => (
          <StripCard key={product.id} product={product} />
        ))}
      </ul>
    </section>
  );
}
