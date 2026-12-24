import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, Search, X } from "lucide-react";
import { BRAIN_PILOT_COMPARE_IDS, buildCompareRecord } from "@shared/compare";
import { isHiddenProduct } from "@shared/hidden-products";
import { products as staticProducts, type Product } from "@/data/products";
import { fetchProducts } from "@/lib/productsStorage";
import { MAX_COMPARE_ITEMS, useCompare } from "@/contexts/CompareContext";

interface CompareProductPickerProps {
  open: boolean;
  onClose: () => void;
  onLaunchCompare: () => void;
}

export default function CompareProductPicker({
  open,
  onClose,
  onLaunchCompare,
}: CompareProductPickerProps) {
  const { productIds, toggleProduct, setSelection } = useCompare();
  const [catalog, setCatalog] = useState<Product[]>(staticProducts);
  const [query, setQuery] = useState("");
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    fetchProducts()
      .then(live => {
        if (active && live.length > 0) setCatalog(live);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  const indexed = useMemo(() => {
    return catalog
      .filter(p => !isHiddenProduct(p))
      .map(product => {
        const rec = buildCompareRecord({
          id: product.id,
          name: product.name,
          category: product.category,
          ingredients: product.ingredients,
          description: product.description,
        });
        const codes = rec.ingredients.map(i => i.code).filter(Boolean).join(" ");
        const searchBlob = `${product.name} ${rec.family} ${rec.biologicalAssociation} ${codes} ${rec.ingredients.map(i => i.raw).join(" ")}`.toLowerCase();
        return { product, rec, codes, searchBlob };
      })
      .sort((a, b) => a.product.name.localeCompare(b.product.name));
  }, [catalog]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return indexed;
    return indexed.filter(item => item.searchBlob.includes(q));
  }, [indexed, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="compare-product-picker-dialog"
    >
      <div className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-[#FFFDF9] shadow-2xl">
        <header className="flex items-center justify-between border-b border-stone-200/80 bg-[#FAF7F2] px-4 py-3 sm:px-5">
          <div>
            <h2 id={titleId} className="font-serif text-lg font-bold text-stone-900">
              Choose Products to Compare
            </h2>
            <p className="text-xs text-stone-600">
              Select 2 or {MAX_COMPARE_ITEMS} formulations by name, family, or peptide code.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product picker"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        <div className="border-b border-stone-200/80 bg-white px-4 py-3 sm:px-5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
              aria-hidden="true"
            />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search Cerluten, Pinealon, A-5, AC-5, AA-5, Revilab…"
              aria-label="Search products to compare"
              data-testid="compare-picker-search"
              className="min-h-[40px] w-full rounded-full border border-stone-300 bg-[#FAF7F2]/60 pl-9 pr-4 text-sm text-stone-900 placeholder:text-stone-400 focus-visible:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3 sm:px-5">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-stone-500">
              No matching formulations found.
            </p>
          ) : (
            <ul className="divide-y divide-stone-200/70">
              {filtered.map(({ product, rec, codes }) => {
                const selected = productIds.includes(product.id);
                const disabled = !selected && productIds.length >= MAX_COMPARE_ITEMS;
                return (
                  <li key={product.id} className="py-2">
                    <button
                      type="button"
                      disabled={disabled}
                      aria-pressed={selected}
                      data-testid={`picker-item-${product.id}`}
                      onClick={() => toggleProduct(product.id)}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B] ${
                        selected
                          ? "bg-[#7B1E2B]/8 ring-1 ring-[#7B1E2B]/30"
                          : "hover:bg-[#FAF7F2]"
                      } disabled:cursor-not-allowed disabled:opacity-45`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <img
                          src={product.image}
                          alt=""
                          className="h-11 w-11 shrink-0 rounded-lg border border-stone-200/80 bg-white object-contain p-1"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-serif text-sm font-bold text-stone-900">
                            {product.name}
                          </p>
                          <p className="truncate text-xs text-stone-600">
                            {rec.family}
                            {codes ? ` · ${codes}` : ""}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2.5">
                        <span className="text-xs font-semibold text-stone-800">
                          ${product.priceUSD}
                        </span>
                        <span
                          className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                            selected
                              ? "border-[#7B1E2B] bg-[#7B1E2B] text-white"
                              : "border-stone-300 bg-white"
                          }`}
                        >
                          {selected && <Check className="h-3 w-3" aria-hidden="true" />}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200/80 bg-[#FAF7F2] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium text-stone-700">
              {productIds.length}/{MAX_COMPARE_ITEMS} selected
            </span>
            <button
              type="button"
              onClick={() =>
                setSelection(BRAIN_PILOT_COMPARE_IDS.map(productId => ({ productId })))
              }
              className="text-xs font-medium text-[#7B1E2B] underline-offset-2 hover:underline"
            >
              Brain pilot (3)
            </button>
          </div>
          <button
            type="button"
            disabled={productIds.length < 2}
            data-testid="compare-picker-launch"
            onClick={() => {
              onClose();
              onLaunchCompare();
            }}
            className="min-h-[38px] rounded-full bg-brand-gradient px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition-opacity hover:opacity-95 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
          >
            Compare Formulations ({productIds.length})
          </button>
        </footer>
      </div>
    </div>
  );
}
