import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "wouter";
import {
  AlertCircle,
  BookOpen,
  Check,
  ExternalLink,
  Loader2,
  Plus,
  Scale,
  Send,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  X,
} from "lucide-react";
import {
  analyzeCompareOverlap,
  BRAIN_PILOT_COMPARE_IDS,
  buildCompareCostSummary,
  buildCompareRecord,
  type CompareProductRecord,
} from "@shared/compare";
import { isHiddenProduct } from "@shared/hidden-products";
import type { PeppyHistoryTurn, PeppyResponse } from "@shared/peppy/types";
import { useCompare, MAX_COMPARE_ITEMS } from "@/contexts/CompareContext";
import { useCart } from "@/contexts/CartContext";
import { products as staticProducts, type Product, type ProductVariant } from "@/data/products";
import { fetchProducts } from "@/lib/productsStorage";
import { toastAddedToCart } from "@/lib/cartToast";
import { askPeppy } from "@/lib/peppyClient";
import { trackCompareEvent } from "@/lib/compareAnalytics";
import PeppyAnswer from "@/components/peppy/PeppyAnswer";
import PepitaAvatar from "@/components/peppy/PepitaAvatar";

const SUGGESTED_COMPARE_PROMPTS = [
  "Compare ingredients",
  "Explain formula types",
  "Compare available research",
  "Identify listed ingredient overlap",
  "Compare package cost",
  "What remains unknown?",
] as const;

interface ResolvedCompareColumn {
  product: Product;
  variant: ProductVariant | null;
  priceUSD: number;
  inStock: boolean;
  record: CompareProductRecord;
}

function resolveSizeForCart(variant: ProductVariant | null): "20" | "60" | undefined {
  if (!variant) return undefined;
  if (/\b60\b/.test(variant.id) || /\b60\b/.test(variant.name)) return "60";
  if (/\b20\b/.test(variant.id) || /\b20\b/.test(variant.name)) return "20";
  return undefined;
}

export default function CompareWithPepita() {
  const {
    items,
    productIds,
    isOpen,
    addProduct,
    removeProduct,
    setVariant,
    setSelection,
    closeCompare,
  } = useCompare();
  const { addToCart } = useCart();

  const titleId = useId();
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const [catalog, setCatalog] = useState<Product[]>(staticProducts);
  const [differencesOnly, setDifferencesOnly] = useState(false);
  const [addedIds, setAddedIds] = useState<Record<string, boolean>>({});
  const [pickerValue, setPickerValue] = useState("");

  // Pepita comparison Q&A state
  const [qaInput, setQaInput] = useState("");
  const [qaLoading, setQaLoading] = useState(false);
  const [qaError, setQaError] = useState<string | null>(null);
  const [qaTurns, setQaTurns] = useState<
    Array<{ id: string; question: string; answer: PeppyResponse }>
  >([]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    fetchProducts()
      .then(live => {
        if (active && live.length > 0) setCatalog(live);
      })
      .catch(() => {
        // Static catalog fallback remains active.
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  // Escape to close + lock body scroll + focus close button on open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeCompare();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, closeCompare]);

  // Reset Q&A turns when selection changes so explanations always match current columns
  const selectionKey = productIds.join(",");
  useEffect(() => {
    setQaTurns([]);
    setQaError(null);
  }, [selectionKey]);

  const selectableCatalog = useMemo(
    () =>
      catalog
        .filter(p => !isHiddenProduct(p))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [catalog]
  );

  const byId = useMemo(() => new Map(catalog.map(p => [p.id, p])), [catalog]);

  const columns: ResolvedCompareColumn[] = useMemo(() => {
    return items
      .map((sel): ResolvedCompareColumn | null => {
        const product = byId.get(sel.productId);
        if (!product || isHiddenProduct(product)) return null;
        const variants = product.variants ?? [];
        const variant: ProductVariant | null =
          (sel.variantId ? variants.find(v => v.id === sel.variantId) : undefined) ??
          variants[0] ??
          null;
        const priceUSD = variant?.priceUSD ?? product.priceUSD;
        const inStock = variant ? variant.inStock !== false : (variants.length > 0 ? variants.some(v => v.inStock !== false) : true);
        const record = buildCompareRecord({
          id: product.id,
          name: product.name,
          category: product.category,
          image: product.image,
          priceUSD,
          inStock,
          ingredients: product.ingredients,
          description: product.description,
          variants: product.variants,
        });
        return { product, variant, priceUSD, inStock, record };
      })
      .filter((c): c is ResolvedCompareColumn => Boolean(c));
  }, [items, byId]);

  const overlap = useMemo(
    () => analyzeCompareOverlap(columns.map(c => c.record)),
    [columns]
  );

  const handleAddToCart = useCallback(
    (col: ResolvedCompareColumn) => {
      const size = resolveSizeForCart(col.variant);
      addToCart(col.product, 1, size);
      toastAddedToCart(
        col.variant ? `${col.product.name} (${col.variant.name})` : col.product.name
      );
      setAddedIds(prev => ({ ...prev, [col.product.id]: true }));
      window.setTimeout(() => {
        setAddedIds(prev => ({ ...prev, [col.product.id]: false }));
      }, 1800);
    },
    [addToCart]
  );

  const askComparePepita = useCallback(
    async (question: string) => {
      const clean = question.trim();
      if (!clean || columns.length < 2 || qaLoading) return;
      setQaLoading(true);
      setQaError(null);
      const history: PeppyHistoryTurn[] = qaTurns.flatMap(t => [
        { role: "user" as const, content: t.question },
        { role: "assistant" as const, content: t.answer.summary },
      ]);
      try {
        const answer = await askPeppy({
          message: clean,
          history,
          compareProductIds: columns.map(c => c.product.id),
        });
        setQaTurns(prev => [...prev, { id: `cmp-${Date.now()}`, question: clean, answer }]);
        trackCompareEvent({
          name: "compare_complete",
          product_ids: columns.map(c => c.product.id),
          selection_count: columns.length,
        });
      } catch {
        setQaError(
          "Pepita's live explanation is temporarily unavailable. The verified comparison table above remains complete and accurate."
        );
      } finally {
        setQaLoading(false);
        setQaInput("");
      }
    },
    [columns, qaLoading, qaTurns]
  );

  const onQaSubmit = (e: FormEvent) => {
    e.preventDefault();
    void askComparePepita(qaInput);
  };

  if (!isOpen) return null;

  const isBrainPilotActive =
    productIds.length === 3 &&
    BRAIN_PILOT_COMPARE_IDS.every(id => productIds.includes(id));

  const rowValuesDiffer = (vals: string[]) => new Set(vals.map(v => v.trim().toLowerCase())).size > 1;

  const rows: Array<{
    key: string;
    label: string;
    differs: boolean;
    renderCell: (col: ResolvedCompareColumn) => React.ReactNode;
  }> = [
    {
      key: "family",
      label: "Formula family & type",
      differs: rowValuesDiffer(columns.map(c => `${c.record.family}|${c.record.formulaType}`)),
      renderCell: col => (
        <div>
          <p className="font-semibold text-stone-900">{col.record.family}</p>
          <p className="mt-0.5 text-xs text-stone-600">{col.record.formulaType}</p>
        </div>
      ),
    },
    {
      key: "cost",
      label: "Package price & size",
      differs: rowValuesDiffer(
        columns.map(c => `${c.priceUSD}|${c.variant?.name ?? ""}`)
      ),
      renderCell: col => {
        const cost = buildCompareCostSummary(col.record, col.priceUSD, col.variant?.name);
        return (
          <div>
            <p className="font-semibold text-stone-900">{cost.packagePriceLabel}</p>
            <p className="mt-0.5 text-xs text-stone-600">{cost.perDoseNote}</p>
          </div>
        );
      },
    },
    {
      key: "availability",
      label: "Availability",
      differs: rowValuesDiffer(columns.map(c => (c.inStock ? "in-stock" : "out-of-stock"))),
      renderCell: col => (
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
            col.inStock
              ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
              : "bg-stone-100 text-stone-600 border border-stone-200"
          }`}
        >
          {col.inStock ? "In stock" : "Currently unavailable"}
        </span>
      ),
    },
    {
      key: "ingredients",
      label: "Documented ingredients & codes",
      differs: rowValuesDiffer(
        columns.map(c => c.record.ingredients.map(i => i.exactKey).join("|"))
      ),
      renderCell: col => (
        <ul className="space-y-1 text-xs text-stone-700">
          {col.record.ingredients.length > 0 ? (
            col.record.ingredients.map((ing, idx) => (
              <li key={idx} className="flex flex-wrap items-center gap-1.5">
                {ing.code && (
                  <span className="inline-flex rounded bg-[#7B1E2B]/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#7B1E2B]">
                    {ing.code}
                  </span>
                )}
                <span>{ing.raw}</span>
              </li>
            ))
          ) : (
            <li className="text-stone-500">Not disclosed by manufacturer — see product label.</li>
          )}
        </ul>
      ),
    },
    {
      key: "dosageForm",
      label: "Dosage form",
      differs: rowValuesDiffer(columns.map(c => c.record.dosageForm)),
      renderCell: col => <span className="text-xs text-stone-700">{col.record.dosageForm}</span>,
    },
    {
      key: "biologicalAssociation",
      label: "Biological association",
      differs: rowValuesDiffer(columns.map(c => c.record.biologicalAssociation)),
      renderCell: col => (
        <span className="text-xs font-medium text-stone-800">
          {col.record.biologicalAssociation}
        </span>
      ),
    },
    {
      key: "directions",
      label: "Label directions",
      differs: rowValuesDiffer(columns.map(c => c.record.labelDirections)),
      renderCell: col => (
        <p className="text-xs leading-relaxed text-stone-700">{col.record.labelDirections}</p>
      ),
    },
    {
      key: "research",
      label: "Research at a glance",
      differs: rowValuesDiffer(
        columns.map(
          c =>
            `${c.record.evidence.relatedResearchStatus}|${c.record.evidence.directOralEvidenceStatus}|${c.record.evidence.exactOralFormulation}`
        )
      ),
      renderCell: col => (
        <div className="space-y-2 text-xs">
          <div className="flex flex-wrap gap-1.5">
            <span className="inline-flex items-center rounded-md border border-stone-200 bg-[#FAF7F2] px-2 py-0.5 text-[11px] font-medium text-stone-800">
              Related peptide research: {col.record.evidence.relatedResearchStatus}
            </span>
            <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50/70 px-2 py-0.5 text-[11px] font-medium text-amber-900">
              Direct oral evidence: {col.record.evidence.directOralEvidenceStatus}
            </span>
          </div>
          <p className="leading-relaxed text-stone-600">
            {col.record.evidence.exactOralFormulation}
          </p>
          {col.record.evidence.sources.length > 0 && (
            <div className="space-y-1 pt-1">
              <p className="font-medium text-stone-800">Supporting citations:</p>
              <ul className="space-y-1">
                {col.record.evidence.sources.map(src => (
                  <li key={src.id}>
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() =>
                        trackCompareEvent({
                          name: "evidence_source_open",
                          product_id: col.product.id,
                          source_id: src.id,
                        })
                      }
                      className="inline-flex items-start gap-1 text-[#7B1E2B] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
                    >
                      <BookOpen className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>
                        {src.title}
                        {src.year ? ` (${src.year})` : ""}
                      </span>
                      <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ),
    },
    {
      key: "cautions",
      label: "Key cautions & unknowns",
      differs: rowValuesDiffer(columns.map(c => c.record.cautionsAndUnknowns.join("|"))),
      renderCell: col => (
        <ul className="list-disc space-y-1 pl-4 text-xs text-stone-600">
          {col.record.cautionsAndUnknowns.map((line, idx) => (
            <li key={idx}>{line}</li>
          ))}
        </ul>
      ),
    },
    {
      key: "authenticity",
      label: "Provenance & verification",
      differs: false,
      renderCell: col => (
        <div className="flex flex-wrap gap-2 text-xs">
          <Link
            href={col.record.batchPassportPath}
            onClick={closeCompare}
            className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white px-2.5 py-1 text-stone-700 hover:border-[#7B1E2B]/40 hover:text-[#7B1E2B]"
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Batch Passport
          </Link>
          <Link
            href={col.record.authenticityPath}
            onClick={closeCompare}
            className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white px-2.5 py-1 text-stone-700 hover:border-[#7B1E2B]/40 hover:text-[#7B1E2B]"
          >
            Authorized U.S. Retailer
          </Link>
        </div>
      ),
    },
  ];

  const visibleRows = differencesOnly ? rows.filter(r => r.differs) : rows;

  return (
    <div
      className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/55 backdrop-blur-xs sm:p-4 md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="compare-with-pepita-dialog"
    >
      <div className="flex h-full w-full max-w-6xl flex-col overflow-hidden bg-white shadow-2xl sm:rounded-2xl">
        {/* Top bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 bg-[#FAF7F2] px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-gradient text-white shadow-xs">
              <Scale className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id={titleId} className="font-serif text-lg font-bold text-stone-900 sm:text-xl">
                Compare with Pepita
              </h2>
              <p className="text-xs text-stone-600">
                Verified composition, live pricing, and research transparency — up to {MAX_COMPARE_ITEMS} products.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isBrainPilotActive && (
              <button
                type="button"
                data-testid="compare-load-brain-pilot"
                onClick={() =>
                  setSelection(BRAIN_PILOT_COMPARE_IDS.map(productId => ({ productId })))
                }
                className="min-h-[36px] rounded-full border border-[#7B1E2B]/30 bg-white px-3 py-1.5 text-xs font-medium text-[#7B1E2B] hover:bg-[#7B1E2B]/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
              >
                Brain pilot: Cerluten · Pinealon · Revilab ML 03
              </button>
            )}

            <button
              type="button"
              role="switch"
              aria-checked={differencesOnly}
              data-testid="compare-differences-toggle"
              onClick={() => setDifferencesOnly(v => !v)}
              className={`min-h-[36px] rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B] ${
                differencesOnly
                  ? "border-[#7B1E2B] bg-[#7B1E2B] text-white"
                  : "border-stone-300 bg-white text-stone-700 hover:border-stone-400"
              }`}
            >
              Show differences only
            </button>

            <button
              ref={closeBtnRef}
              type="button"
              onClick={closeCompare}
              aria-label="Close Compare with Pepita"
              data-testid="compare-close-btn"
              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {/* Add-product picker when fewer than 3 products selected */}
          {columns.length < MAX_COMPARE_ITEMS && (
            <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 bg-[#FAF7F2]/70 p-3">
              <label htmlFor="compare-add-select" className="text-xs font-medium text-stone-700">
                Add a product to compare ({columns.length}/{MAX_COMPARE_ITEMS}):
              </label>
              <select
                id="compare-add-select"
                value={pickerValue}
                onChange={e => setPickerValue(e.target.value)}
                className="min-h-[36px] flex-1 rounded-lg border border-stone-300 bg-white px-2.5 text-xs text-stone-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B] sm:max-w-xs"
              >
                <option value="">Select a Pure Fire product…</option>
                {selectableCatalog
                  .filter(p => !productIds.includes(p.id))
                  .map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name} — ${p.priceUSD}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                disabled={!pickerValue}
                onClick={() => {
                  if (!pickerValue) return;
                  addProduct(pickerValue);
                  setPickerValue("");
                }}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#7B1E2B] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add
              </button>
            </div>
          )}

          {/* Neutral Overlap Callout (matches Julia's screenshot) */}
          {columns.length >= 2 &&
            (overlap.confirmedSharedIngredients.length > 0 ||
              overlap.potentialFocusOverlap.hasOverlap) && (
              <div
                data-testid="compare-overlap-callout"
                className="mb-4 rounded-xl border border-stone-200 bg-[#FAF7F2] p-3.5"
              >
                {overlap.confirmedSharedIngredients.length > 0 && (
                  <div className="mb-2">
                    <p className="text-xs font-semibold text-stone-900">
                      Confirmed listed ingredient overlap
                    </p>
                    <p className="mt-0.5 text-xs text-stone-700">
                      Shared documented ingredient(s):{" "}
                      {overlap.confirmedSharedIngredients.map(i => i.ingredient).join(", ")}.
                    </p>
                  </div>
                )}
                {overlap.potentialFocusOverlap.hasOverlap && (
                  <div className="flex items-start gap-2.5">
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#7B1E2B]"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-xs font-semibold text-stone-900">
                        {overlap.potentialFocusOverlap.headline}
                      </p>
                      <p className="mt-0.5 text-xs text-stone-700">
                        {overlap.potentialFocusOverlap.note}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

          {columns.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50 p-8 text-center">
              <p className="text-sm font-medium text-stone-800">
                Select 2 to 3 products to compare side by side.
              </p>
              <button
                type="button"
                onClick={() =>
                  setSelection(BRAIN_PILOT_COMPARE_IDS.map(productId => ({ productId })))
                }
                className="mt-3 min-h-[38px] rounded-full bg-brand-gradient px-4 py-2 text-xs font-semibold text-white"
              >
                Try brain pilot: Cerluten · Pinealon · Revilab ML 03
              </button>
            </div>
          ) : (
            /* Deterministic Verified Comparison Table (scrollable container keeps mobile overflow-x = 0) */
            <div className="overflow-x-auto rounded-xl border border-stone-200">
              <table
                className="w-full min-w-[540px] border-collapse text-left"
                data-testid="compare-verified-table"
              >
                <thead>
                  <tr className="border-b border-stone-200 bg-[#FAF7F2]">
                    <th
                      scope="col"
                      className="sticky left-0 z-10 w-36 bg-[#FAF7F2] p-3 align-bottom text-xs font-semibold uppercase tracking-wide text-stone-500 sm:w-48"
                    >
                      Verified Facts
                    </th>
                    {columns.map(col => (
                      <th
                        key={col.product.id}
                        scope="col"
                        data-testid={`compare-col-${col.product.id}`}
                        className="min-w-[185px] border-l border-stone-200 p-3 align-top"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <img
                            src={col.product.image}
                            alt={col.product.name}
                            className="h-14 w-14 rounded-lg border border-stone-200 bg-white object-contain p-1"
                          />
                          <button
                            type="button"
                            onClick={() => removeProduct(col.product.id)}
                            aria-label={`Remove ${col.product.name}`}
                            className="rounded-full p-1 text-stone-400 hover:bg-stone-200/70 hover:text-stone-700"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        <p className="mt-2 font-serif text-base font-bold text-stone-900">
                          {col.product.name}
                        </p>
                        <p className="text-sm font-semibold text-[#7B1E2B]">${col.priceUSD}</p>

                        {col.product.variants && col.product.variants.length > 1 && (
                          <div className="mt-2">
                            <label
                              htmlFor={`variant-${col.product.id}`}
                              className="sr-only"
                            >
                              Size for {col.product.name}
                            </label>
                            <select
                              id={`variant-${col.product.id}`}
                              value={col.variant?.id ?? ""}
                              onChange={e => setVariant(col.product.id, e.target.value)}
                              className="w-full rounded-md border border-stone-300 bg-white px-2 py-1 text-xs font-normal text-stone-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
                            >
                              {col.product.variants.map(v => (
                                <option key={v.id} value={v.id}>
                                  {v.name} — ${v.priceUSD}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={!col.inStock}
                            data-testid={`compare-add-to-cart-${col.product.id}`}
                            onClick={() => handleAddToCart(col)}
                            className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-full bg-brand-gradient px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition-opacity hover:opacity-95 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
                          >
                            {addedIds[col.product.id] ? (
                              <>
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                Added
                              </>
                            ) : (
                              <>
                                <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
                                Add to Cart
                              </>
                            )}
                          </button>
                          <Link
                            href={`/products/${col.product.id}`}
                            onClick={closeCompare}
                            className="inline-flex min-h-[34px] items-center justify-center rounded-full border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:border-[#7B1E2B]/40 hover:text-[#7B1E2B]"
                          >
                            View
                          </Link>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200 bg-white">
                  {visibleRows.map(row => (
                    <tr key={row.key} data-testid={`compare-row-${row.key}`}>
                      <th
                        scope="row"
                        className="sticky left-0 z-10 bg-white p-3 align-top text-xs font-semibold text-stone-800"
                      >
                        {row.label}
                      </th>
                      {columns.map(col => (
                        <td
                          key={col.product.id}
                          className="border-l border-stone-200 p-3 align-top"
                        >
                          {row.renderCell(col)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pepita Comparison Explanation Panel */}
          {columns.length >= 2 && (
            <section
              aria-label="Ask Pepita about these products"
              data-testid="compare-pepita-panel"
              className="mt-5 rounded-xl border border-stone-200 bg-[#FAF7F2]/60 p-4"
            >
              <div className="flex items-center gap-2.5">
                <PepitaAvatar size={36} />
                <div>
                  <h3 className="flex items-center gap-1.5 font-serif text-base font-bold text-stone-900">
                    <Sparkles className="h-4 w-4 text-[#7B1E2B]" aria-hidden="true" />
                    Ask Pepita to explain the differences
                  </h3>
                  <p className="text-xs text-stone-600">
                    Grounded in the exact verified records above — every selected product is included.
                  </p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {SUGGESTED_COMPARE_PROMPTS.map(prompt => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={qaLoading}
                    onClick={() => void askComparePepita(prompt)}
                    className="min-h-[34px] rounded-full border border-stone-300 bg-white px-3 py-1 text-xs font-medium text-stone-700 transition-colors hover:border-[#7B1E2B] hover:text-[#7B1E2B] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
                  >
                    {prompt}
                  </button>
                ))}
              </div>

              {qaError && (
                <div
                  role="alert"
                  className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
                >
                  {qaError}
                </div>
              )}

              {qaTurns.length > 0 && (
                <div className="mt-4 space-y-3">
                  {qaTurns.map(turn => (
                    <div key={turn.id} className="space-y-2">
                      <div className="flex justify-end">
                        <p className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#7B1E2B] px-3 py-2 text-xs font-medium text-white">
                          {turn.question}
                        </p>
                      </div>
                      <div className="rounded-xl border border-stone-200 bg-white p-3.5 text-sm shadow-xs">
                        <PeppyAnswer
                          answer={turn.answer}
                          question={turn.question}
                          onAsk={q => void askComparePepita(q)}
                          disabled={qaLoading}
                          headingId={`cmp-ans-${turn.id}`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {qaLoading && (
                <div className="mt-3 flex items-center gap-2 text-xs text-stone-600" role="status">
                  <Loader2 className="h-4 w-4 animate-spin text-[#7B1E2B] motion-reduce:animate-none" />
                  Comparing verified product records…
                </div>
              )}

              <form onSubmit={onQaSubmit} className="mt-3 flex gap-2">
                <label htmlFor="compare-pepita-input" className="sr-only">
                  Ask Pepita about the selected products
                </label>
                <input
                  id="compare-pepita-input"
                  type="text"
                  value={qaInput}
                  onChange={e => setQaInput(e.target.value)}
                  placeholder="Ask about ingredients, research, label directions, or package cost…"
                  className="min-h-[40px] flex-1 rounded-full border border-stone-300 bg-white px-4 text-xs text-stone-900 placeholder:text-stone-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
                />
                <button
                  type="submit"
                  disabled={qaLoading || !qaInput.trim()}
                  aria-label="Send comparison question"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-brand-gradient px-4 text-xs font-semibold text-white disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  Ask
                </button>
              </form>
            </section>
          )}
        </div>

        {/* Consistent FDA & privacy footer */}
        <footer className="border-t border-stone-200 bg-[#FAF7F2] px-4 py-2.5 text-[11px] leading-relaxed text-stone-500 sm:px-6">
          Educational information, not medical advice. Like other dietary supplements, these products
          are not subject to FDA premarket approval for effectiveness and are not intended to
          diagnose, treat, cure, or prevent any disease. Comparison selections stay on your device.
        </footer>
      </div>
    </div>
  );
}
