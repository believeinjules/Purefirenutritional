import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "wouter";
import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronDown,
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
  buildCompareFollowUps,
  buildCompareRecord,
  buildPepitasTake,
  compareCitationSources,
  compareResearchClaims,
  type CompareProductRecord,
} from "@shared/compare";
import { isHiddenProduct } from "@shared/hidden-products";
import type { PeppyHistoryTurn, PeppyResponse } from "@shared/peppy/types";
import { createCitationNumbering, resolveCitations } from "@shared/peppy/citations";
import { inline } from "@/components/peppy/RichText";
import { useCompare, MAX_COMPARE_ITEMS } from "@/contexts/CompareContext";
import { useCart } from "@/contexts/CartContext";
import { products as staticProducts, type Product, type ProductVariant } from "@/data/products";
import { fetchProducts } from "@/lib/productsStorage";
import { toastAddedToCart } from "@/lib/cartToast";
import { askPeppy } from "@/lib/peppyClient";
import { trackCompareEvent } from "@/lib/compareAnalytics";
import PeppyAnswer from "@/components/peppy/PeppyAnswer";
import PepitaAvatar from "@/components/peppy/PepitaAvatar";
import CompareProductPicker from "./CompareProductPicker";

const SUGGESTED_COMPARE_PROMPTS = [
  "Compare ingredients",
  "Explain formula types",
  "Compare available research",
  "Identify listed ingredient overlap",
  "Compare package cost",
  "What remains unknown?",
] as const;

type AccordionId = "overlap" | "composition" | "research" | "directions" | "safety";

interface ResolvedCompareColumn {
  product: Product;
  variant: ProductVariant | null;
  priceUSD: number;
  inStock: boolean;
  record: CompareProductRecord;
}

function formatDirectEvidenceLabel(status: string): string {
  if (/finished[- ]product.*rct|human.*trial/i.test(status) && !/no finished|limited|none/i.test(status)) {
    return "Finished product studied in humans";
  }
  return "Peptide studied; finished capsule not trialed";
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
    removeProduct,
    setVariant,
    setSelection,
    closeCompare,
    conversationContext,
    continueInChat,
  } = useCompare();
  const { addToCart } = useCart();

  const titleId = useId();
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const researchAccRef = useRef<HTMLDivElement>(null);
  const pepitaInputRef = useRef<HTMLInputElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const cardsSectionRef = useRef<HTMLElement>(null);
  const [showMobileSticky, setShowMobileSticky] = useState(false);

  const [catalog, setCatalog] = useState<Product[]>(staticProducts);
  const [differencesOnly, setDifferencesOnly] = useState(false);
  const [addedIds, setAddedIds] = useState<Record<string, boolean>>({});
  const [pickerOpen, setPickerOpen] = useState(false);
  const [openAccordions, setOpenAccordions] = useState<Record<AccordionId, boolean>>({
    overlap: false,
    composition: false,
    research: false,
    directions: false,
    safety: false,
  });

  // Mobile 2-of-3 side-by-side switcher state (keeps all 3 products in CompareContext)
  const [mobilePair, setMobilePair] = useState<[number, number]>([0, 1]);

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
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !pickerOpen) closeCompare();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, pickerOpen, closeCompare]);

  const selectionKey = productIds.join(",");
  useEffect(() => {
    setQaTurns([]);
    setQaError(null);
    setMobilePair([0, 1]);
  }, [selectionKey]);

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
        const inStock = variant
          ? variant.inStock !== false
          : variants.length > 0
          ? variants.some(v => v.inStock !== false)
          : true;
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

  // Keep mobilePair indices valid when columns change
  const safeMobileIndices = useMemo<[number, number]>(() => {
    if (columns.length <= 2) return [0, Math.min(1, Math.max(0, columns.length - 1))];
    const [a, b] = mobilePair;
    if (a >= 0 && a < columns.length && b >= 0 && b < columns.length && a !== b) {
      return [a, b];
    }
    return [0, 1];
  }, [columns.length, mobilePair]);

  const handleMobileSwitch = (index: number) => {
    if (columns.length < 3) return;
    const [a, b] = safeMobileIndices;
    if (index === a || index === b) return;
    // Swap the tapped 3rd product into the second slot while keeping slot 1 pinned
    setMobilePair([a, index]);
  };

  const overlap = useMemo(
    () => analyzeCompareOverlap(columns.map(c => c.record)),
    [columns]
  );

  const desktopTakeSources = useMemo(
    () => compareCitationSources(columns.map(c => c.record)),
    [columns]
  );

  const pepitasTake = useMemo(
    () =>
      buildPepitasTake(columns.map(c => c.record), overlap, {
        ...conversationContext,
        includeInlineLinks: desktopTakeSources.length > 0,
      }),
    [columns, overlap, conversationContext, desktopTakeSources]
  );

  const mobileVisibleColumns = useMemo(() => {
    if (columns.length <= 2) return columns;
    return [columns[safeMobileIndices[0]], columns[safeMobileIndices[1]]];
  }, [columns, safeMobileIndices]);

  const mobileVisibleRecords = useMemo(
    () => mobileVisibleColumns.map(c => c.record),
    [mobileVisibleColumns]
  );

  const mobileTakeSources = useMemo(
    () => compareCitationSources(mobileVisibleRecords),
    [mobileVisibleRecords]
  );

  const mobilePepitasTake = useMemo(() => {
    const mOverlap = analyzeCompareOverlap(mobileVisibleRecords);
    return buildPepitasTake(mobileVisibleRecords, mOverlap, {
      ...conversationContext,
      includeInlineLinks: mobileTakeSources.length > 0,
    });
  }, [mobileVisibleRecords, conversationContext, mobileTakeSources]);

  const dynamicFollowUps = useMemo(
    () => buildCompareFollowUps(columns.map(c => c.record), overlap),
    [columns, overlap]
  );

  const toggleAccordion = (id: AccordionId) => {
    setOpenAccordions(prev => ({ ...prev, [id]: !prev[id] }));
  };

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
      const ids = columns.map(c => c.product.id);
      if (continueInChat(clean, ids)) {
        setQaInput("");
        return;
      }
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
          "Pepita's live explanation is temporarily unavailable. The verified comparison guide above remains complete and accurate."
        );
      } finally {
        setQaLoading(false);
        setQaInput("");
      }
    },
    [columns, qaLoading, qaTurns, continueInChat]
  );

  const onQaSubmit = (e: FormEvent) => {
    e.preventDefault();
    void askComparePepita(qaInput);
  };

  if (!isOpen) return null;

  const desktopGridCols = columns.length >= 3 ? "md:grid-cols-3" : "md:grid-cols-2";
  const isColumnVisibleOnMobile = (idx: number) =>
    columns.length <= 2 || idx === safeMobileIndices[0] || idx === safeMobileIndices[1];

  const colVisibilityClass = (idx: number) =>
    isColumnVisibleOnMobile(idx) ? "block" : "hidden md:block";

  const valuesDiffer = (vals: string[]) =>
    new Set(vals.map(v => v.trim().toLowerCase())).size > 1;

  // Core glanceable editorial sections (no redundant family / bare price / bare stock rows)
  const allDosageNotes = columns.map(
    c => buildCompareCostSummary(c.record, c.priceUSD, c.variant?.name).perDoseNote
  );
  const sharedDosageNote =
    allDosageNotes.length >= 2 && new Set(allDosageNotes).size === 1 ? allDosageNotes[0] : null;

  const mobileDosageNotes = mobileVisibleColumns.map(
    c => buildCompareCostSummary(c.record, c.priceUSD, c.variant?.name).perDoseNote
  );
  const mobileSharedDosageNote =
    !sharedDosageNote && mobileDosageNotes.length >= 2 && new Set(mobileDosageNotes).size === 1
      ? mobileDosageNotes[0]
      : null;

  const glanceableSections: Array<{
    key: string;
    label: string;
    differs: boolean;
    renderCell: (col: ResolvedCompareColumn) => React.ReactNode;
    sharedFooter?: React.ReactNode;
  }> = [
    {
      key: "core-composition",
      label: "Core composition & peptide codes",
      differs: valuesDiffer(
        columns.map(c => c.record.ingredients.map(i => i.exactKey).join("|"))
      ),
      renderCell: col => {
        const codes = col.record.ingredients.filter(i => i.code);
        const extras = col.record.ingredients.filter(i => !i.code);
        return (
          <div className="space-y-2 text-xs leading-relaxed text-stone-700 sm:text-sm">
            {codes.length > 0 ? (
              <div className="space-y-1.5">
                {codes.map((ing, i) => (
                  <div key={i} className="flex flex-wrap items-baseline gap-1.5">
                    <span
                      data-testid={`peptide-code-badge-${ing.code}`}
                      className="inline-flex rounded bg-[#7B1E2B]/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#7B1E2B]"
                    >
                      {ing.sequence ? `${ing.code} / ${ing.sequence}` : ing.code}
                    </span>
                    <span className="text-stone-800">{ing.raw}</span>
                  </div>
                ))}
              </div>
            ) : col.record.ingredients.length > 0 ? (
              <p className="text-stone-800">
                {col.record.ingredients.slice(0, 3).map(i => i.raw).join(", ")}
              </p>
            ) : (
              <p className="text-stone-500">Not disclosed by manufacturer — see label.</p>
            )}
            {extras.length > 0 && (
              <p className="text-xs text-stone-500">
                + {extras.length} supportive nutrient{extras.length > 1 ? "s" : ""} (
                {extras
                  .slice(0, 2)
                  .map(e => e.raw)
                  .join(", ")}
                {extras.length > 2 ? "…" : ""})
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: "biological-focus",
      label: "Biological focus",
      differs: valuesDiffer(columns.map(c => c.record.biologicalAssociation)),
      renderCell: col => (
        <p className="text-xs font-medium leading-relaxed text-stone-800 sm:text-sm">
          {col.record.biologicalAssociation}
        </p>
      ),
    },
    {
      key: "dosage-context",
      label: "Dosage form & course context",
      differs: valuesDiffer(
        columns.map(c => {
          const cost = buildCompareCostSummary(c.record, c.priceUSD, c.variant?.name);
          return `${c.record.dosageForm}|${cost.verifiedCourseEstimate ?? cost.perDoseNote}`;
        })
      ),
      renderCell: col => {
        const cost = buildCompareCostSummary(col.record, col.priceUSD, col.variant?.name);
        return (
          <div className="space-y-1 text-xs leading-relaxed sm:text-sm">
            <p className="font-medium text-stone-800">{col.record.dosageForm}</p>
            {!sharedDosageNote && (
              <p className={`text-xs text-stone-600 ${mobileSharedDosageNote ? "hidden md:block" : ""}`}>
                {cost.perDoseNote}
              </p>
            )}
          </div>
        );
      },
      sharedFooter: sharedDosageNote ? (
        <p
          data-testid="compare-shared-note-dosage-context"
          className="mt-2.5 text-xs leading-relaxed text-stone-500"
        >
          {sharedDosageNote}
        </p>
      ) : mobileSharedDosageNote ? (
        <p
          data-testid="compare-shared-note-dosage-context"
          className="mt-2.5 text-xs leading-relaxed text-stone-500 md:hidden"
        >
          {mobileSharedDosageNote}
        </p>
      ) : undefined,
    },
    {
      key: "research-glance",
      label: "Research at a glance",
      differs: valuesDiffer(
        columns.map(
          c =>
            `${c.record.evidence.relatedResearchStatus}|${c.record.evidence.directOralEvidenceStatus}|${c.record.evidence.sources.length}`
        )
      ),
      renderCell: col => (
        <div className="space-y-1.5 text-xs" data-testid={`compare-research-badges-${col.product.id}`}>
          <div className="flex flex-wrap gap-1.5">
            <span className="inline-flex rounded-full border border-stone-200 bg-[#FAF7F2] px-2 py-0.5 text-[11px] font-medium text-stone-800">
              {col.record.evidence.relatedResearchStatus}
            </span>
            <span className="inline-flex rounded-full border border-amber-200/80 bg-amber-50/70 px-2 py-0.5 text-[11px] font-medium leading-snug text-amber-900">
              {formatDirectEvidenceLabel(col.record.evidence.directOralEvidenceStatus)}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-stone-600">
            {col.record.evidence.sources.length} cited PubMed reference
            {col.record.evidence.sources.length === 1 ? "" : "s"} below.
          </p>
        </div>
      ),
    },
  ];

  const visibleGlanceable = differencesOnly
    ? glanceableSections.filter(s => s.differs)
    : glanceableSections;

  // One citation numbering across Pepita's Take and the research section.
  const citationContext = { numbering: createCitationNumbering() };
  const desktopTakeBody = inline(pepitasTake, null, desktopTakeSources, citationContext);
  const mobileTakeBody = inline(mobilePepitasTake, null, mobileTakeSources, citationContext);
  const researchClaims = new Map(
    columns.map(col => {
      const ownIds = new Set(col.record.evidence.sources.map(s => s.id));
      const ownSources = desktopTakeSources.filter(s => ownIds.has(s.id));
      const related = resolveCitations(col.record.evidence.relatedIngredient, ownSources, { autoCite: true });
      const relatedCited = related.some(s => s.type === "citation");
      const claims = relatedCited ? [] : compareResearchClaims(col.record, desktopTakeSources, { max: 2 });
      return [
        col.product.id,
        {
          related: inline(col.record.evidence.relatedIngredient, null, ownSources, { ...citationContext, autoCite: true }),
          claims: claims.length ? inline(claims.join(" "), null, desktopTakeSources, citationContext) : null,
        },
      ] as const;
    })
  );

  // 5 Expandable Deep-Dive Sections
  const totalSources = new Set(
    columns.flatMap(c => c.record.evidence.sources.map(s => s.id))
  ).size;

  const overlapPreview =
    overlap.confirmedSharedIngredients.length > 0
      ? `${overlap.confirmedSharedIngredients.length} confirmed shared ingredient${overlap.confirmedSharedIngredients.length > 1 ? "s" : ""}`
      : overlap.potentialFocusOverlap.hasOverlap
      ? "Shared biological focus · not confirmed equivalent"
      : "No documented overlap";

  const accordionSections: Array<{
    id: AccordionId;
    title: string;
    preview: string;
    differs: boolean;
    content: React.ReactNode;
  }> = [
    {
      id: "overlap",
      title: "Ingredient overlap & code distinctions",
      preview: overlapPreview,
      differs: true,
      content: (
        <div className="space-y-3" data-testid="compare-overlap-callout">
          {overlap.confirmedSharedIngredients.length > 0 && (
            <div className="rounded-xl border border-stone-200 bg-[#FAF7F2] p-3.5 text-xs text-stone-700 sm:text-sm">
              <p className="font-semibold text-stone-900">Confirmed listed ingredient overlap</p>
              <p className="mt-1">
                Shared documented ingredient(s):{" "}
                {overlap.confirmedSharedIngredients.map(i => i.ingredient).join(", ")}.
              </p>
            </div>
          )}
          {overlap.potentialFocusOverlap.hasOverlap ? (
            <div className="rounded-xl border border-[#7B1E2B]/15 bg-[#FAF7F2] p-3.5">
              <div className="flex items-start gap-2.5">
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#7B1E2B]"
                  aria-hidden="true"
                />
                <div className="space-y-1.5 text-xs sm:text-sm">
                  <p className="font-semibold text-stone-900">
                    {overlap.potentialFocusOverlap.headline}
                  </p>
                  <p className="text-stone-700">{overlap.potentialFocusOverlap.note}</p>
                  <ul className="space-y-1 pt-1 text-xs text-stone-600">
                    {overlap.potentialFocusOverlap.pairs.map((pair, idx) => (
                      <li key={idx}>• {pair.reason}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          ) : (
            overlap.confirmedSharedIngredients.length === 0 && (
              <p className="text-xs text-stone-600 sm:text-sm">
                No identical listed ingredients or overlapping biological system focus documented
                across the selected formulations.
              </p>
            )
          )}
        </div>
      ),
    },
    {
      id: "composition",
      title: "Detailed composition",
      preview: `Full ingredient breakdown (${columns.length} formulations)`,
      differs: valuesDiffer(
        columns.map(c => c.record.ingredients.map(i => i.raw).join("|"))
      ),
      content: (
        <div className={`grid grid-cols-2 gap-4 ${desktopGridCols} sm:gap-6`}>
          {columns.map((col, idx) => (
            <div key={col.product.id} className={`min-w-0 ${colVisibilityClass(idx)}`}>
              <p className="mb-2 font-serif text-sm font-bold text-stone-900">
                {col.product.name}
              </p>
              <ul className="space-y-1.5 text-xs leading-relaxed text-stone-700">
                {col.record.ingredients.length > 0 ? (
                  col.record.ingredients.map((ing, i) => (
                    <li key={i} className="flex flex-wrap items-baseline gap-1.5">
                      {ing.code && (
                        <span className="inline-flex rounded bg-[#7B1E2B]/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#7B1E2B]">
                          {ing.code}
                        </span>
                      )}
                      <span>{ing.raw}</span>
                    </li>
                  ))
                ) : (
                  <li className="text-stone-500">Not disclosed by manufacturer — see label.</li>
                )}
              </ul>
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "research",
      title: "Scientific references & research status",
      preview: `${totalSources} cited PubMed reference${totalSources === 1 ? "" : "s"}`,
      differs: valuesDiffer(
        columns.map(c => `${c.record.evidence.exactOralFormulation}|${c.record.evidence.relatedIngredient}`)
      ),
      content: (
        <div className={`grid grid-cols-2 gap-4 ${desktopGridCols} sm:gap-6`}>
          {columns.map((col, idx) => (
            <div key={col.product.id} className={`min-w-0 space-y-2.5 text-xs ${colVisibilityClass(idx)}`}>
              <p className="font-serif text-sm font-bold text-stone-900">{col.product.name}</p>
              <p className="leading-relaxed text-stone-700">
                <span className="font-semibold text-stone-900">Finished oral product: </span>
                {col.record.evidence.exactOralFormulation}
              </p>
              <p className="leading-relaxed text-stone-600">
                <span className="font-semibold text-stone-800">Related research: </span>
                {researchClaims.get(col.product.id)?.related}
              </p>
              {researchClaims.get(col.product.id)?.claims && (
                <p className="leading-relaxed text-stone-700" data-testid={`compare-research-claims-${col.product.id}`}>
                  {researchClaims.get(col.product.id)?.claims}
                </p>
              )}
              <p className="leading-relaxed text-stone-600">
                <span className="font-semibold text-stone-800">Unestablished: </span>
                {col.record.evidence.unestablished}
              </p>
              {col.record.evidence.sources.length > 0 && (
                <ul className="space-y-1.5 pt-1">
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
                        <span className="break-words">
                          {src.title}
                          {src.year ? ` (${src.year})` : ""}
                        </span>
                        <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "directions",
      title: "Manufacturer label directions",
      preview: columns.some(c => c.record.labelDirectionsVerified)
        ? "Verified label directions where confirmed"
        : "See product label for each bottle",
      differs: valuesDiffer(columns.map(c => c.record.labelDirections)),
      content: (
        <div className={`grid grid-cols-2 gap-4 ${desktopGridCols} sm:gap-6`}>
          {columns.map((col, idx) => (
            <div key={col.product.id} className={`min-w-0 space-y-1 text-xs ${colVisibilityClass(idx)}`}>
              <p className="font-serif text-sm font-bold text-stone-900">{col.product.name}</p>
              <p className="leading-relaxed text-stone-700">{col.record.labelDirections}</p>
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "safety",
      title: "Safety & authenticity documentation",
      preview: "Cautions, Batch Passport & Authorized U.S. Retailer #296389",
      differs: valuesDiffer(columns.map(c => c.record.cautionsAndUnknowns.join("|"))),
      content: (
        <div className={`grid grid-cols-2 gap-4 ${desktopGridCols} sm:gap-6`}>
          {columns.map((col, idx) => (
            <div key={col.product.id} className={`min-w-0 space-y-2.5 text-xs ${colVisibilityClass(idx)}`}>
              <p className="font-serif text-sm font-bold text-stone-900">{col.product.name}</p>
              <ul className="list-disc space-y-1 pl-4 text-stone-600">
                {col.record.cautionsAndUnknowns.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <Link
                  href={col.record.batchPassportPath}
                  onClick={closeCompare}
                  className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:border-[#7B1E2B]/40 hover:text-[#7B1E2B]"
                >
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  Batch Passport
                </Link>
                <Link
                  href={col.record.authenticityPath}
                  onClick={closeCompare}
                  className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:border-[#7B1E2B]/40 hover:text-[#7B1E2B]"
                >
                  Authorized Retailer #296389
                </Link>
              </div>
            </div>
          ))}
        </div>
      ),
    },
  ];

  const visibleAccordions = differencesOnly
    ? accordionSections.filter(a => a.differs)
    : accordionSections;

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/55 backdrop-blur-xs sm:p-4 md:p-6"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="compare-with-pepita-dialog"
      >
        <div className="flex h-full w-full max-w-5xl flex-col overflow-hidden bg-[#FFFDF9] shadow-2xl sm:rounded-2xl">
          {/* Compact Top Bar */}
          <header className="flex items-center justify-between gap-2 border-b border-stone-200/80 bg-[#FAF7F2] px-4 py-2.5 sm:px-6 sm:py-3.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#7B1E2B]/10 text-[#7B1E2B]">
                <Scale className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2
                  id={titleId}
                  className="truncate font-serif text-base font-bold text-stone-900 sm:text-xl"
                >
                  Compare with Pepita
                </h2>
                <p className="hidden text-xs text-stone-600 sm:block">
                  Compare formulations, ingredients and research.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                aria-pressed={differencesOnly}
                data-testid="compare-differences-toggle"
                onClick={() => setDifferencesOnly(v => !v)}
                className={`hidden sm:inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B] ${
                  differencesOnly
                    ? "border-[#7B1E2B] bg-[#7B1E2B] text-white shadow-sm"
                    : "border-stone-300 bg-white text-stone-700 hover:border-[#7B1E2B]/50"
                }`}
              >
                {differencesOnly && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>Differences only</span>
              </button>

              {columns.length < MAX_COMPARE_ITEMS && (
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="hidden min-h-[34px] items-center gap-1 rounded-full border border-stone-300 bg-white px-3 py-1 text-xs font-medium text-stone-700 hover:border-[#7B1E2B]/50 hover:text-[#7B1E2B] sm:inline-flex"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add product
                </button>
              )}

              <button
                ref={closeBtnRef}
                type="button"
                onClick={closeCompare}
                aria-label="Close Compare with Pepita"
                data-testid="compare-close-btn"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </header>

          {/* Naturally Scrolling Editorial Body (no oversized sticky headers or footers) */}
          <div
            ref={scrollContainerRef}
            onScroll={() => {
              const scroller = scrollContainerRef.current;
              const cardsEl = cardsSectionRef.current;
              if (!scroller || !cardsEl) return;
              const scrollerTop = scroller.getBoundingClientRect().top;
              const cardsBottom = cardsEl.getBoundingClientRect().bottom;
              setShowMobileSticky(cardsBottom < scrollerTop + 12);
            }}
            className="relative flex-1 overflow-y-auto overflow-x-hidden px-4 py-3.5 sm:px-6 sm:py-6"
          >
            {/* Compact Mobile Sticky Product-Name Strip (only appears after scrolling past product cards) */}
            {showMobileSticky && mobileVisibleColumns.length >= 2 && (
              <div
                data-testid="compare-mobile-sticky-header"
                className="sticky -top-3.5 z-10 -mx-4 -mt-3.5 mb-3 border-b border-stone-200/90 bg-white/95 px-4 py-2 shadow-xs backdrop-blur-sm md:hidden"
              >
                <div className="grid grid-cols-2 gap-3">
                  {mobileVisibleColumns.slice(0, 2).map(col => (
                    <div key={col.product.id} className="flex min-w-0 items-baseline justify-between gap-1">
                      <span className="truncate font-serif text-xs font-bold text-stone-900">
                        {col.product.name}
                      </span>
                      <span className="shrink-0 text-[11px] font-semibold text-[#7B1E2B]">
                        ${col.priceUSD}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {columns.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-[#FAF7F2] p-8 text-center">
                <p className="font-serif text-lg font-bold text-stone-900">
                  Select 2 to 3 formulations to compare
                </p>
                <p className="mt-1 text-xs text-stone-600">
                  Explore verified compositions, code distinctions, and published references side by side.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSelection(BRAIN_PILOT_COMPARE_IDS.map(productId => ({ productId })))
                    }
                    className="min-h-[38px] rounded-full bg-brand-gradient px-4 py-2 text-xs font-semibold text-white"
                  >
                    Compare Formulations (Brain Pilot)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickerOpen(true)}
                    className="min-h-[38px] rounded-full border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-700"
                  >
                    Choose Different Products
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Mobile 2-of-3 Product Switcher + compact Differences only toggle */}
                {columns.length === 3 ? (
                  <div
                    className="rounded-xl border border-stone-200/80 bg-[#FAF7F2] p-2.5 md:hidden"
                    data-testid="compare-mobile-switcher"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-[11px] font-medium text-stone-600">
                        Select two to compare
                      </p>
                      <button
                        type="button"
                        aria-pressed={differencesOnly}
                        data-testid="compare-differences-toggle-mobile"
                        onClick={() => setDifferencesOnly(v => !v)}
                        className={`inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B] sm:hidden ${
                          differencesOnly
                            ? "border-[#7B1E2B] bg-[#7B1E2B] text-white shadow-xs"
                            : "border-stone-300 bg-white text-stone-700 hover:border-[#7B1E2B]/50"
                        }`}
                      >
                        {differencesOnly && <Check className="h-3 w-3" aria-hidden="true" />}
                        <span>Differences only</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {columns.map((col, idx) => {
                        const active = isColumnVisibleOnMobile(idx);
                        return (
                          <button
                            key={col.product.id}
                            type="button"
                            aria-pressed={active}
                            data-testid={`mobile-switch-${col.product.id}`}
                            onClick={() => handleMobileSwitch(idx)}
                            className={`flex min-h-[36px] min-w-0 items-center justify-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B] ${
                              active
                                ? "border-[#7B1E2B] bg-[#7B1E2B] text-white"
                                : "border-stone-300 bg-white text-stone-700 hover:border-[#7B1E2B]/50"
                            }`}
                          >
                            <span className="truncate">{col.product.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="flex justify-end sm:hidden">
                    <button
                      type="button"
                      aria-pressed={differencesOnly}
                      data-testid="compare-differences-toggle-mobile"
                      onClick={() => setDifferencesOnly(v => !v)}
                      className={`inline-flex min-h-[30px] items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B] ${
                        differencesOnly
                          ? "border-[#7B1E2B] bg-[#7B1E2B] text-white shadow-xs"
                          : "border-stone-300 bg-white text-stone-700 hover:border-[#7B1E2B]/50"
                      }`}
                    >
                      {differencesOnly && <Check className="h-3 w-3" aria-hidden="true" />}
                      <span>Differences only</span>
                    </button>
                  </div>
                )}

                {/* Editorial Product Headers (Larger photography, consistent hierarchy, zero gridlines) */}
                <section
                  ref={cardsSectionRef}
                  aria-label="Selected products"
                  className={`grid grid-cols-2 gap-2.5 ${desktopGridCols} sm:gap-6`}
                >
                  {columns.map((col, idx) => (
                    <article
                      key={col.product.id}
                      data-testid={`compare-col-${col.product.id}`}
                      className={`min-w-0 flex flex-col justify-between rounded-2xl border border-stone-200/80 bg-white p-2.5 sm:p-5 ${colVisibilityClass(idx)}`}
                    >
                      <div>
                        <div className="relative flex h-[76px] items-center justify-center overflow-hidden rounded-xl bg-[#FAF7F2] p-0.5 sm:h-[160px] sm:p-1.5">
                          <Link
                            href={`/products/${col.product.id}`}
                            onClick={closeCompare}
                            className="flex items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
                          >
                            <img
                              src={col.product.image}
                              alt={col.product.name}
                              className="h-[72px] w-[72px] scale-[1.18] object-contain transition-transform duration-200 hover:scale-[1.22] sm:h-[146px] sm:w-[146px]"
                            />
                          </Link>
                          <button
                            type="button"
                            onClick={() => removeProduct(col.product.id)}
                            aria-label={`Remove ${col.product.name}`}
                            className="absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-white/85 text-stone-400 hover:bg-white hover:text-stone-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B] sm:right-2 sm:top-2 sm:h-7 sm:w-7"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="mt-2.5 sm:mt-4">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#7B1E2B] sm:text-[11px]">
                            <span className="sm:hidden">{col.record.shortFamily}</span>
                            <span className="hidden sm:inline">{col.record.family}</span>
                          </p>
                          <h3 className="mt-0.5 font-serif text-base font-bold leading-snug text-stone-900 sm:text-xl">
                            <Link
                              href={`/products/${col.product.id}`}
                              onClick={closeCompare}
                              className="hover:text-[#7B1E2B] hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
                            >
                              {col.product.name}
                            </Link>
                          </h3>
                          <p className="mt-1 text-[11px] leading-snug text-stone-600 sm:text-xs sm:leading-relaxed">
                            <span className="sm:hidden">{col.record.shortFormulaType}</span>
                            <span className="hidden sm:inline">{col.record.formulaType}</span>
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 space-y-2 border-t border-stone-100 pt-2.5 sm:mt-4 sm:space-y-2.5 sm:pt-3">
                        <div className="flex flex-wrap items-baseline justify-between gap-1">
                          <span className="text-base font-bold text-stone-900 sm:text-lg">
                            ${col.priceUSD}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-800">
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                col.inStock ? "bg-emerald-600" : "bg-stone-400"
                              }`}
                              aria-hidden="true"
                            />
                            {col.inStock ? "In stock" : "Unavailable"}
                          </span>
                        </div>

                        {col.product.variants && col.product.variants.length > 1 ? (
                          <div>
                            <label htmlFor={`variant-${col.product.id}`} className="sr-only">
                              Size for {col.product.name}
                            </label>
                            <select
                              id={`variant-${col.product.id}`}
                              value={col.variant?.id ?? ""}
                              onChange={e => setVariant(col.product.id, e.target.value)}
                              className="h-9 w-full rounded-lg border border-stone-300 bg-[#FAF7F2]/60 px-2 text-xs text-stone-800 focus-visible:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
                            >
                              {col.product.variants.map(v => (
                                <option key={v.id} value={v.id}>
                                  {v.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <div
                            data-testid={`package-slot-${col.product.id}`}
                            className="flex h-9 w-full items-center rounded-lg border border-stone-200/80 bg-[#FAF7F2]/60 px-2.5 text-xs font-medium text-stone-700"
                          >
                            {col.record.verifiedPackageLabel}
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={!col.inStock}
                          data-testid={`compare-add-to-cart-${col.product.id}`}
                          onClick={() => handleAddToCart(col)}
                          className="inline-flex h-9 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-brand-gradient px-3 text-xs font-semibold text-white shadow-xs transition-opacity hover:opacity-95 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
                        >
                          {addedIds[col.product.id] ? (
                            <>
                              <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              Added
                            </>
                          ) : (
                            <>
                              <ShoppingCart className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              Add to Cart
                            </>
                          )}
                        </button>
                      </div>
                    </article>
                  ))}
                </section>

                {/* Pepita's Take Editorial Summary (synced to visible pair on mobile) */}
                {columns.length >= 2 && pepitasTake && (
                  <section
                    aria-label="Pepita's take"
                    data-testid="compare-pepitas-take"
                    className="rounded-2xl border border-[#7B1E2B]/15 bg-[#FAF7F2] px-4 py-3.5 sm:px-6 sm:py-4"
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-3">
                      <div className="flex items-center gap-2 sm:block">
                        <PepitaAvatar size={32} className="shrink-0 sm:mt-0.5 sm:h-9 sm:w-9" />
                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E1F33] sm:hidden">
                          Pepita’s Take
                        </p>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="hidden text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E1F33] sm:block">
                          Pepita’s Take
                        </p>
                        <div
                          data-testid="compare-pepitas-take-mobile"
                          className="mt-1 text-xs leading-relaxed text-stone-800 md:hidden"
                        >
                          {mobileTakeBody}
                        </div>
                        <div
                          data-testid="compare-pepitas-take-desktop"
                          className="mt-1 hidden text-sm leading-relaxed text-stone-800 md:block"
                        >
                          {desktopTakeBody}
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-stone-200/80 pt-2.5 text-xs">
                          <button
                            type="button"
                            data-testid="compare-explore-research-link"
                            onClick={() => {
                              setOpenAccordions(prev => ({ ...prev, research: true }));
                              window.setTimeout(() => {
                                researchAccRef.current?.scrollIntoView({
                                  behavior: "smooth",
                                  block: "start",
                                });
                              }, 40);
                            }}
                            className="font-medium text-[#7B1E2B] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
                          >
                            Explore the research
                          </button>
                          <button
                            type="button"
                            data-testid="compare-ask-pepita-link"
                            onClick={() => {
                              pepitaInputRef.current?.scrollIntoView({
                                behavior: "smooth",
                                block: "center",
                              });
                              pepitaInputRef.current?.focus();
                            }}
                            className="font-medium text-[#7B1E2B] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
                          >
                            Ask Pepita a question
                          </button>
                        </div>
                      </div>
                    </div>
                  </section>
                )}

                {/* Core Glanceable Comparison — Full-width Labels Above Aligned Values, Subtle Hairlines Only */}
                <section aria-label="Core comparison" data-testid="compare-verified-table">
                  {visibleGlanceable.map(row => (
                    <div
                      key={row.key}
                      data-testid={`compare-row-${row.key}`}
                      className="border-t border-stone-200/80 py-4 sm:py-5"
                    >
                      <h4 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E1F33]">
                        {row.label}
                      </h4>
                      <div className={`grid grid-cols-2 gap-4 ${desktopGridCols} sm:gap-6`}>
                        {columns.map((col, idx) => (
                          <div
                            key={col.product.id}
                            className={`min-w-0 ${colVisibilityClass(idx)}`}
                          >
                            {row.renderCell(col)}
                          </div>
                        ))}
                      </div>
                      {row.sharedFooter}
                    </div>
                  ))}
                </section>

                {/* 5 Expandable Deep-Dive Sections */}
                <section aria-label="Detailed comparison sections" className="border-t border-stone-200/80">
                  {visibleAccordions.map(sec => {
                    const expanded = openAccordions[sec.id];
                    return (
                      <div
                        key={sec.id}
                        ref={sec.id === "research" ? researchAccRef : undefined}
                        data-testid={`compare-accordion-${sec.id}`}
                        className="border-b border-stone-200/80"
                      >
                        <button
                          type="button"
                          aria-expanded={expanded}
                          onClick={() => toggleAccordion(sec.id)}
                          className="flex min-h-[48px] w-full items-center justify-between gap-3 py-3.5 text-left transition-colors hover:text-[#7B1E2B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
                        >
                          <div className="min-w-0">
                            <span className="block font-serif text-sm font-bold text-stone-900 sm:text-base">
                              {sec.title}
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-stone-500">
                              {sec.preview}
                            </span>
                          </div>
                          <ChevronDown
                            className={`h-4 w-4 shrink-0 text-stone-500 transition-transform duration-200 ${
                              expanded ? "rotate-180 text-[#7B1E2B]" : ""
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                        {expanded && (
                          <div className="pb-5 pt-1">{sec.content}</div>
                        )}
                      </div>
                    );
                  })}
                </section>

                {/* Pepita Comparison Q&A Panel */}
                {columns.length >= 2 && (
                  <section
                    aria-label="Ask Pepita about these formulations"
                    data-testid="compare-pepita-panel"
                    className="rounded-2xl border border-stone-200/80 bg-[#FAF7F2]/80 p-4 sm:p-5"
                  >
                    <div className="flex items-center gap-2.5">
                      <PepitaAvatar size={36} />
                      <div>
                        <h3 className="flex items-center gap-1.5 font-serif text-base font-bold text-stone-900">
                          <Sparkles className="h-4 w-4 text-[#7B1E2B]" aria-hidden="true" />
                          Continue with Pepita
                        </h3>
                        <p className="text-xs text-stone-600">
                          Selected products are automatically included in the conversation.
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {dynamicFollowUps.map(prompt => (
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
                      <div
                        className="mt-3 flex items-center gap-2 text-xs text-stone-600"
                        role="status"
                      >
                        <Loader2 className="h-4 w-4 animate-spin text-[#7B1E2B] motion-reduce:animate-none" />
                        Comparing verified product records…
                      </div>
                    )}

                    <form onSubmit={onQaSubmit} className="mt-3 flex gap-2">
                      <label htmlFor="compare-pepita-input" className="sr-only">
                        Ask Pepita about the selected products
                      </label>
                      <input
                        ref={pepitaInputRef}
                        id="compare-pepita-input"
                        type="text"
                        value={qaInput}
                        onChange={e => setQaInput(e.target.value)}
                        placeholder="Ask about these formulations..."
                        className="min-h-[40px] min-w-0 flex-1 rounded-full border border-stone-300 bg-white px-4 text-xs text-stone-900 placeholder:text-stone-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
                      />
                      <button
                        type="submit"
                        disabled={qaLoading || !qaInput.trim()}
                        aria-label="Send comparison question"
                        className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full bg-[#7B1E2B] px-4 text-xs font-semibold text-white hover:bg-[#651822] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
                      >
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        Ask
                      </button>
                    </form>
                  </section>
                )}

                {/* Natural-scroll FDA & Privacy Footer (never crowds mobile viewport) */}
                <footer className="border-t border-stone-200/80 pt-4 text-[11px] leading-relaxed text-stone-500">
                  Educational information, not medical advice. Like other dietary supplements, these
                  products are not subject to FDA premarket approval for effectiveness and are not
                  intended to diagnose, treat, cure, or prevent any disease. Comparison selections
                  stay on your device.
                </footer>
              </div>
            )}
          </div>
        </div>
      </div>

      <CompareProductPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onLaunchCompare={() => setPickerOpen(false)}
      />
    </>
  );
}
