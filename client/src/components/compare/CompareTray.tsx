import { useEffect, useMemo, useState } from "react";
import { Scale, X } from "lucide-react";
import { useCompare, MAX_COMPARE_ITEMS } from "@/contexts/CompareContext";
import { products as staticProducts, type Product } from "@/data/products";
import { fetchProducts } from "@/lib/productsStorage";

/**
 * Unobtrusive floating comparison tray shown ONLY after 1+ product is selected.
 * Positioned to avoid overlapping sticky headers, cart controls, Daily Fire, or mobile nav.
 */
export default function CompareTray() {
  const { items, isOpen, removeProduct, clear, openCompare } = useCompare();
  const [catalog, setCatalog] = useState<Product[]>(staticProducts);

  useEffect(() => {
    let active = true;
    fetchProducts()
      .then(live => {
        if (active && live.length > 0) setCatalog(live);
      })
      .catch(() => {
        // Keep static catalog fallback silently.
      });
    return () => {
      active = false;
    };
  }, []);

  const byId = useMemo(() => new Map(catalog.map(p => [p.id, p])), [catalog]);

  if (items.length === 0 || isOpen) return null;

  return (
    <aside
      aria-label="Selected products for comparison"
      data-testid="compare-tray"
      className="fixed bottom-3 left-1/2 z-40 w-[calc(100%-1.5rem)] max-w-2xl -translate-x-1/2 rounded-2xl border border-[#7B1E2B]/20 bg-[#FAF7F2]/95 px-3 py-2.5 shadow-xl backdrop-blur-md sm:bottom-4 sm:px-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#7B1E2B]">
            <Scale className="h-3.5 w-3.5" aria-hidden="true" />
            Compare ({items.length}/{MAX_COMPARE_ITEMS})
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {items.map(item => {
              const prod = byId.get(item.productId);
              const label = prod?.name ?? item.productId;
              return (
                <span
                  key={item.productId}
                  className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white py-0.5 pl-1 pr-2 text-xs font-medium text-stone-800 shadow-xs"
                >
                  {prod?.image && (
                    <img
                      src={prod.image}
                      alt=""
                      className="h-5 w-5 rounded-full object-contain bg-stone-50"
                    />
                  )}
                  <span className="max-w-[110px] truncate sm:max-w-[140px]">{label}</span>
                  <button
                    type="button"
                    onClick={() => removeProduct(item.productId)}
                    aria-label={`Remove ${label} from comparison`}
                    className="rounded-full p-0.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </span>
              );
            })}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={clear}
            className="min-h-[36px] rounded-full px-2.5 text-xs font-medium text-stone-600 hover:bg-stone-200/70 hover:text-stone-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
          >
            Clear
          </button>
          <button
            type="button"
            data-testid="compare-tray-open"
            onClick={() => openCompare("tray")}
            className="min-h-[36px] rounded-full bg-brand-gradient px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B] focus-visible:ring-offset-2"
          >
            Compare with Pepita
          </button>
        </div>
      </div>
    </aside>
  );
}
