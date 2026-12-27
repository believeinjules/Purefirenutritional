import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BookOpen, ExternalLink, FileText, X } from "lucide-react";
import type { PeppySourceCard, StudyType } from "@shared/peppy/types";

export type EvidenceScope =
  | "Exact peptide research"
  | "Peptide complex research"
  | "Individual ingredient research"
  | "Finished formulation research"
  | "Related biological or mechanistic research";

export type StudyDesignLabel =
  | "Human randomized controlled trial"
  | "Human observational study"
  | "Other human clinical research"
  | "Animal study"
  | "In vitro or cellular study"
  | "Systematic review"
  | "Narrative review"
  | "Mechanistic research"
  | "Regulatory guidance";

export function classifyEvidenceScope(source: PeppySourceCard): EvidenceScope {
  const combined = `${source.title} ${source.finding ?? ""}`;
  if (/\bfinished\s+oral\s+product\s+trial\b|\bmarketed\s+oral\s+formulation\s+trial\b/i.test(combined)) {
    return "Finished formulation research";
  }
  if (
    (source.studyType === "review" || source.studyType === "systematic-review") &&
    /\bgene\s+expression\b|\bepigenetic\b|\bpeptide\s+regulation\b|\bgeroprotect/i.test(source.title) &&
    !/\b(pinealon|cerluten|endoluten|epitalon|cortexin|vesugen|vladonix|edr|aedg|ked)\b/i.test(source.title)
  ) {
    return "Related biological or mechanistic research";
  }
  if (/\b(pinealon|edr|epitalon|epithalon|aedg|vesugen|ked\b|cartalax|aed\b|ovagen|edl\b|chonluten|edg\b|crystagen|edp\b|vilon|tripeptide|tetrapeptide)\b/i.test(combined)) {
    return "Exact peptide research";
  }
  if (/\b(cerluten|cortexin|endoluten|epithalamin|vladonix|ventfort|sigumir|visoluten|svetinorm|peptide\s+complex|tissue\s+extract|cytomax)\b/i.test(combined)) {
    return "Peptide complex research";
  }
  if (/\b(astaxanthin|lutein|zeaxanthin|choline|omega-3|resveratrol|vitamin\s+b|coenzyme)\b/i.test(combined)) {
    return "Individual ingredient research";
  }
  return "Related biological or mechanistic research";
}

export function classifyStudyDesign(source: PeppySourceCard): StudyDesignLabel {
  const map: Record<StudyType, StudyDesignLabel> = {
    rct: "Human randomized controlled trial",
    observational: "Human observational study",
    clinical: "Other human clinical research",
    animal: "Animal study",
    "in-vitro": "In vitro or cellular study",
    "systematic-review": "Systematic review",
    review: "Narrative review",
    guidance: "Regulatory guidance",
    other: "Mechanistic research",
  };
  if (
    source.studyType === "review" &&
    /\bmechanis|\bgene\s+expression\b|\bepigenetic\b/i.test(source.title)
  ) {
    return "Mechanistic research";
  }
  return map[source.studyType] ?? "Mechanistic research";
}

/** Derive a concise scientific domain line strictly from verified title/finding terms. */
function deriveScientificDomain(source: PeppySourceCard): string {
  const t = `${source.title} ${source.finding ?? ""}`.toLowerCase();
  if (/\bedr\b|pinealon/.test(t) && /neuron|brain|oxidative|free radical|alzheimer/.test(t)) {
    return "Short peptide EDR · Neuronal signaling";
  }
  if (/dna|chromatin/.test(t) && /gene expression|transcription/.test(t)) {
    return "Gene expression · Chromatin & DNA interactions";
  }
  if (/gene expression|transcription|epigenetic/.test(t)) {
    return "Gene expression · Molecular mechanisms";
  }
  if (/neuron|brain|cortex|serotonin/.test(t)) {
    return "Neuronal biology · Cellular signaling";
  }
  if (/retina|macular|eye|lutein/.test(t)) {
    return "Retinal biology · Visual pathways";
  }
  if (/melatonin|pineal|telomerase|telomere/.test(t)) {
    return "Pineal regulation · Cellular aging";
  }
  if (/vascular|cardiovascular|endothel/.test(t)) {
    return "Vascular biology · Cellular senescence";
  }
  if (/immune|thym|stem cell|macrophage/.test(t)) {
    return "Immune signaling · Cell differentiation";
  }
  return "Peptide bioregulation · Experimental biology";
}

/** Concise science-first explanation of why the study matters conceptually. */
function deriveWhyItMatters(source: PeppySourceCard, scope: EvidenceScope): string {
  if (scope === "Exact peptide research") {
    return "Explores how a defined short-peptide sequence interacts with cellular and molecular pathways, providing mechanistic context for why sequence-specific formulations are studied.";
  }
  if (scope === "Peptide complex research") {
    return "Examines tissue-derived peptide complexes in physiological and cellular models, illustrating the biological rationale behind organ-associated complexes.";
  }
  if (scope === "Individual ingredient research") {
    return "Clarifies the documented biological role of a specific non-peptide co-ingredient included alongside peptides in multi-component formulas.";
  }
  if (scope === "Finished formulation research") {
    return "Provides direct observations on the finished commercial preparation rather than relying solely on isolated-ingredient extrapolation.";
  }
  return "Provides foundational molecular and mechanistic context on how short regulatory peptides are proposed to interact with gene expression and cellular pathways.";
}

function resolveFullTextUrl(source: PeppySourceCard): string | null {
  if (source.fullTextUrl && /^https:\/\//i.test(source.fullTextUrl)) {
    return source.fullTextUrl;
  }
  if (/pmc\.ncbi\.nlm\.nih\.gov|\.pdf(\?|$)/i.test(source.url)) {
    return source.url;
  }
  return null;
}

function SourceEntry({
  source,
  headingId,
  compact = false,
  sheet = false,
}: {
  source: PeppySourceCard;
  headingId?: string;
  compact?: boolean;
  /** Mobile bottom sheet: keeps the published (1c1fa0c) mobile typography and layout unchanged. */
  sheet?: boolean;
}) {
  const scope = classifyEvidenceScope(source);
  const design = classifyStudyDesign(source);
  const domain = deriveScientificDomain(source);
  const whyItMatters = deriveWhyItMatters(source, scope);
  const fullTextUrl = resolveFullTextUrl(source);
  const readUrl = source.url;

  const scopeFooterText =
    scope === "Finished formulation research"
      ? `${scope} (${design}).`
      : `${scope} · ${design}. Not a direct evaluation of the commercial oral formulation.`;

  return (
    <div
      className={
        sheet
          ? "space-y-2.5 text-left text-xs leading-relaxed text-stone-700"
          : compact
            ? "space-y-2.5 text-left"
            : "space-y-3.5 text-left"
      }
    >
      {/* 1. Study Title + Publication Details + Scientific Domain */}
      <div>
        <h4
          id={headingId}
          className={
            compact || sheet
              ? "font-serif text-[15px] font-bold leading-snug text-stone-900"
              : "font-serif text-[16.5px] font-bold leading-[1.3] text-stone-900"
          }
        >
          {source.title}
        </h4>

        {/* 2. Authors · Journal · Year */}
        <p className={sheet ? "mt-1 text-[11px] text-stone-500" : "mt-1 text-[12px] leading-snug text-stone-500"}>
          {[source.authors, source.journal, source.year ? String(source.year) : null]
            .filter(Boolean)
            .join(" · ")}
        </p>

        {/* 3. Subtle burgundy scientific domain line */}
        <p
          className={
            sheet
              ? "mt-1 text-[11px] font-medium text-[#6E1F33]"
              : "mt-1.5 text-[11px] font-semibold tracking-[0.02em] text-[#6E1F33]"
          }
        >
          {domain}
        </p>
      </div>

      {/* 4. Findings — what was investigated / found */}
      {source.finding && (
        <p
          className={
            sheet
              ? "text-xs leading-relaxed text-stone-700"
              : compact
                ? "line-clamp-3 text-[12.5px] leading-relaxed text-stone-800"
                : "text-[13px] leading-[1.6] text-stone-800"
          }
        >
          {source.finding}
        </p>
      )}

      {/* 5. Relevance — Why it matters */}
      {!compact && (
        sheet ? (
          <div>
            <p className="text-[11px] font-semibold text-stone-900">Why it matters</p>
            <p className="mt-0.5 text-xs leading-relaxed text-stone-700">{whyItMatters}</p>
          </div>
        ) : (
          <div className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-stone-600">
              Why it matters
            </p>
            <p className="text-[13px] leading-[1.55] text-stone-700">{whyItMatters}</p>
          </div>
        )
      )}

      {/* 6. Quiet Research scope block */}
      <p
        className={
          compact || sheet
            ? "text-[11px] leading-snug text-stone-500"
            : "rounded-lg bg-[#F5EFE6] px-3 py-2 text-[11.5px] leading-snug text-stone-600"
        }
        data-testid="citation-research-scope"
      >
        <span className={sheet ? "font-medium text-stone-600" : "font-semibold text-stone-700"}>
          Research scope:{" "}
        </span>
        {scopeFooterText}
      </p>

      {/* 7. Bottom link bar — research & full-text links grouped together */}
      {!compact && (
        <div
          className={
            sheet
              ? "flex flex-wrap items-center gap-4 border-t border-stone-100 pt-2"
              : "flex flex-wrap items-center gap-5 border-t border-[#E8E0D4] pt-3"
          }
        >
          <a
            href={readUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={
              sheet
                ? "inline-flex items-center gap-1 text-xs font-semibold text-[#6E1F33] hover:underline"
                : "inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#6E1F33] hover:underline"
            }
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            Read study
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>

          {fullTextUrl && (
            <a
              href={fullTextUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={
                sheet
                  ? "inline-flex items-center gap-1 text-xs font-medium text-stone-700 hover:text-[#6E1F33] hover:underline"
                  : "inline-flex items-center gap-1.5 text-[12.5px] font-medium text-stone-700 hover:text-[#6E1F33] hover:underline"
              }
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              Full text / PDF
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          )}
        </div>
      )}
    </div>
  );
}

interface FixedBoxStyle {
  top?: number;
  bottom?: number;
  left: number;
  maxHeight: number;
}

const DESKTOP_CARD_WIDTH = 444;
const DESKTOP_PREVIEW_WIDTH = 424;
const VIEWPORT_MARGIN = 16;
const TRIGGER_GAP = 10;

export interface InlineCitationProps {
  phrase: string;
  sources: readonly PeppySourceCard[];
  citationKey?: string;
}

/**
 * Universal contextual inline scientific hyperlink:
 * - Editorial burgundy underlined phrase, zero numbered superscripts
 * - Desktop: opaque warm-ivory hover preview + click-pinned viewport-clamped SUPPORTING RESEARCH popover
 *   (natural height, intelligent positioning, fallback scrolling only when taller than available viewport)
 * - Mobile/touch: tap opens responsive SUPPORTING RESEARCH bottom sheet (fixed header, internal scroll)
 */
export default function InlineCitation({ phrase, sources, citationKey = "1" }: InlineCitationProps) {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [isFinePointer, setIsFinePointer] = useState(true);
  const [boxStyle, setBoxStyle] = useState<FixedBoxStyle>({
    top: 80,
    left: VIEWPORT_MARGIN,
    maxHeight: 680,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | null>(null);
  const headingId = useId();

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    setIsFinePointer(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setIsFinePointer(e.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  const open = pinned || (isFinePointer && hovered);
  const closeAll = useCallback(() => {
    setHovered(false);
    setPinned(false);
  }, []);

  const computeFixedBox = useCallback(
    (mode?: "card" | "preview") => {
      const el = triggerRef.current;
      if (!el || typeof window === "undefined") return;
      const rect = el.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const isCard = mode ? mode === "card" : pinned;
      const preferredWidth = isCard ? DESKTOP_CARD_WIDTH : DESKTOP_PREVIEW_WIDTH;
      const cardWidth = Math.min(preferredWidth, vw - VIEWPORT_MARGIN * 2);

      // Horizontal clamp: align to trigger left, shift inward when near right/left edges
      const left = Math.min(
        Math.max(VIEWPORT_MARGIN, rect.left),
        Math.max(VIEWPORT_MARGIN, vw - cardWidth - VIEWPORT_MARGIN)
      );

      // Measure actual natural content height when mounted, otherwise estimate cleanly
      const activeEl = isCard ? cardRef.current : previewRef.current;
      let neededHeight = isCard ? (sources.length > 1 ? 560 : 340) : 260;
      if (activeEl) {
        const headerEl = activeEl.firstElementChild as HTMLElement | null;
        const bodyEl = activeEl.children[1] as HTMLElement | null;
        if (headerEl && bodyEl) {
          const cs = getComputedStyle(activeEl);
          const borders =
            (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
          neededHeight = headerEl.offsetHeight + bodyEl.scrollHeight + borders;
        } else {
          neededHeight = activeEl.scrollHeight;
        }
      }

      const spaceBelow = Math.floor(vh - rect.bottom - VIEWPORT_MARGIN - TRIGGER_GAP);
      const spaceAbove = Math.floor(rect.top - VIEWPORT_MARGIN - TRIGGER_GAP);
      // Keep the usual viewport margin unless the content only fits by using the margin area;
      // internal scrolling is reserved for content taller than the whole viewport.
      const edgeInset = neededHeight <= vh - VIEWPORT_MARGIN * 2 ? VIEWPORT_MARGIN : 0;
      const fullViewportMax = Math.max(220, Math.floor(vh - edgeInset * 2));

      // 1. Prefer placing below if content fits completely without scrolling
      if (neededHeight <= spaceBelow) {
        setBoxStyle({
          top: Math.round(rect.bottom + TRIGGER_GAP),
          left: Math.round(left),
          maxHeight: Math.max(220, spaceBelow),
        });
        return;
      }

      // 2. Otherwise place above if content fits completely without scrolling
      if (neededHeight <= spaceAbove) {
        setBoxStyle({
          bottom: Math.round(vh - rect.top + TRIGGER_GAP),
          left: Math.round(left),
          maxHeight: Math.max(220, spaceAbove),
        });
        return;
      }

      // 3. Neither side fits the full content: shift the popover within the viewport,
      //    keeping it as close to the trigger as practical, so the full content is visible.
      //    Internal scrolling is only needed when the content exceeds the whole viewport.
      const targetHeight = Math.min(neededHeight, fullViewportMax);
      const minTop = edgeInset;
      const maxTop = Math.max(minTop, vh - edgeInset - targetHeight);
      const preferredTop = Math.round(rect.bottom + TRIGGER_GAP);
      const top = Math.min(Math.max(preferredTop, minTop), maxTop);
      setBoxStyle({
        top: Math.round(top),
        left: Math.round(left),
        maxHeight: fullViewportMax,
      });
    },
    [pinned, sources.length]
  );

  // Re-measure right after mounting the popover so natural height drives final placement before paint
  useLayoutEffect(() => {
    if (!open) return;
    computeFixedBox(pinned ? "card" : "preview");
  }, [open, pinned, computeFixedBox]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Capture-phase stop ensures dismissing the research popover does not also close Compare with Pepita
        e.preventDefault();
        e.stopImmediatePropagation();
        closeAll();
      }
    };
    const onDocMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        cardRef.current?.contains(target) ||
        previewRef.current?.contains(target)
      ) {
        return;
      }
      closeAll();
    };
    const onViewportChange = () => computeFixedBox(pinned ? "card" : "preview");
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onViewportChange);
    window.addEventListener("scroll", onViewportChange, true);
    document.addEventListener("mousedown", onDocMouseDown);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("scroll", onViewportChange, true);
      document.removeEventListener("mousedown", onDocMouseDown);
    };
  }, [open, pinned, closeAll, computeFixedBox]);

  if (!sources || sources.length === 0) {
    return <>{phrase}</>;
  }

  const cancelClose = () => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };

  const scheduleHoverClose = () => {
    cancelClose();
    if (pinned) return;
    closeTimer.current = window.setTimeout(() => setHovered(false), 160);
  };

  const multiple = sources.length > 1;
  const canPortal = typeof document !== "undefined" && !!document.body;

  const desktopPreview =
    isFinePointer && hovered && !pinned ? (
      <div
        ref={previewRef}
        role="tooltip"
        data-testid={`inline-citation-preview-${citationKey}`}
        onMouseEnter={cancelClose}
        onMouseLeave={scheduleHoverClose}
        style={{
          position: "fixed",
          top: boxStyle.top,
          bottom: boxStyle.bottom,
          left: boxStyle.left,
          maxHeight: boxStyle.maxHeight,
          width: `min(${DESKTOP_PREVIEW_WIDTH}px, calc(100vw - ${VIEWPORT_MARGIN * 2}px))`,
          backgroundColor: "#FFFDF9",
        }}
        className="hidden sm:flex sm:flex-col z-[70] overflow-hidden rounded-2xl border border-[#D8CEC0] bg-[#FFFDF9] opacity-100 ring-1 ring-stone-900/[0.06] shadow-[0_18px_42px_-12px_rgba(32,20,16,0.20),0_4px_14px_-2px_rgba(32,20,16,0.08)]"
      >
        <div
          style={{ backgroundColor: "#F5EFE6" }}
          className="flex shrink-0 items-center justify-between border-b border-[#E5DCCF] bg-[#F5EFE6] px-4 py-2.5"
        >
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#6E1F33]">
            Supporting Research
          </span>
          <span className="text-[10.5px] text-stone-500">Click for full details</span>
        </div>
        <div
          style={{ backgroundColor: "#FFFDF9" }}
          className="min-h-0 flex-1 overflow-y-auto bg-[#FFFDF9] px-4 py-3.5"
        >
          <SourceEntry source={sources[0]} compact />
          {multiple && (
            <p className="mt-2.5 border-t border-[#E8E0D4] pt-2 text-[11px] font-medium text-[#6E1F33]">
              +{sources.length - 1} more supporting {sources.length - 1 === 1 ? "study" : "studies"} — click to view all
            </p>
          )}
        </div>
      </div>
    ) : null;

  const desktopCard = pinned ? (
    <div
      ref={cardRef}
      role="dialog"
      aria-labelledby={headingId}
      data-testid={`inline-citation-card-${citationKey}`}
      style={{
        position: "fixed",
        top: boxStyle.top,
        bottom: boxStyle.bottom,
        left: boxStyle.left,
        maxHeight: boxStyle.maxHeight,
        width: `min(${DESKTOP_CARD_WIDTH}px, calc(100vw - ${VIEWPORT_MARGIN * 2}px))`,
        backgroundColor: "#FFFDF9",
      }}
      className="hidden sm:flex sm:flex-col z-[70] overflow-hidden rounded-2xl border border-[#D8CEC0] bg-[#FFFDF9] opacity-100 ring-1 ring-stone-900/[0.06] shadow-[0_22px_54px_-12px_rgba(32,20,16,0.26),0_6px_18px_-4px_rgba(32,20,16,0.10)]"
    >
      <div
        style={{ backgroundColor: "#F5EFE6" }}
        className="flex shrink-0 items-center justify-between border-b border-[#E5DCCF] bg-[#F5EFE6] px-5 py-3"
      >
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E1F33]">
          Supporting Research{multiple ? ` (${sources.length})` : ""}
        </span>
        <button
          type="button"
          onClick={e => {
            e.stopPropagation();
            closeAll();
          }}
          aria-label="Close supporting research"
          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#DFD5C7] bg-[#FFFDF9] text-stone-600 transition-colors hover:border-stone-400 hover:bg-stone-100 hover:text-stone-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E1F33]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
      <div
        style={{ backgroundColor: "#FFFDF9" }}
        className="min-h-0 flex-1 overflow-y-auto bg-[#FFFDF9] px-5 py-4"
      >
        <div className="space-y-5">
          {sources.map((src, idx) => (
            <div key={src.id} className={idx > 0 ? "border-t border-[#E5DCCF] pt-5" : ""}>
              <SourceEntry source={src} headingId={idx === 0 ? headingId : undefined} />
            </div>
          ))}
        </div>
      </div>
    </div>
  ) : null;

  const mobileSheet = pinned ? (
    <div
      className="fixed inset-0 z-[70] flex items-end bg-black/45 sm:hidden"
      onClick={closeAll}
      data-testid={`inline-citation-sheet-${citationKey}`}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        onClick={e => e.stopPropagation()}
        className="flex max-h-[82vh] w-full flex-col overflow-hidden rounded-t-2xl border-t border-stone-200 bg-white shadow-2xl"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-stone-200/80 bg-[#FAF7F2] px-4 py-3">
          <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6E1F33]">
            Supporting Research{multiple ? ` (${sources.length})` : ""}
          </span>
          <button
            type="button"
            onClick={closeAll}
            aria-label="Close supporting research"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-stone-200 bg-white text-stone-600"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 pb-6">
          <div className="space-y-4">
            {sources.map((src, idx) => (
              <div key={src.id} className={idx > 0 ? "border-t border-stone-200/80 pt-4" : ""}>
                <SourceEntry source={src} headingId={idx === 0 ? headingId : undefined} sheet />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <span
      className="inline align-baseline"
      onMouseEnter={() => {
        if (!isFinePointer) return;
        cancelClose();
        computeFixedBox("preview");
        setHovered(true);
      }}
      onMouseLeave={() => {
        if (!isFinePointer) return;
        scheduleHoverClose();
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-label={`${phrase} — view ${sources.length} supporting scientific reference${multiple ? "s" : ""}`}
        data-testid={`inline-citation-link-${citationKey}`}
        onClick={e => {
          e.stopPropagation();
          cancelClose();
          computeFixedBox("card");
          setPinned(v => !v);
          setHovered(false);
        }}
        className="inline cursor-pointer rounded-xs font-inherit text-inherit text-[#6E1F33] underline decoration-[#6E1F33]/40 decoration-[1px] underline-offset-[3px] transition-colors hover:decoration-[#6E1F33] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E1F33]"
      >
        {phrase}
      </button>

      {canPortal ? createPortal(<>{desktopPreview}{desktopCard}{mobileSheet}</>, document.body) : null}
    </span>
  );
}
