import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { PeppySourceCard, StudyType } from "@shared/peppy/types";
import { citationRelevance } from "@shared/peppy/citations";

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


function safeUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
}

function resolveFullTextUrl(source: PeppySourceCard): string | null {
  const full = safeUrl(source.fullTextUrl);
  if (full) return full;
  if (/pmc\.ncbi\.nlm\.nih\.gov|\.pdf(\?|$)/i.test(source.url)) return safeUrl(source.url);
  return null;
}

function SourceEntry({
  source,
  claim,
  headingId,
  preview = false,
}: {
  source: PeppySourceCard;
  claim: string;
  headingId?: string;
  preview?: boolean;
}) {
  const { relevance, limitations } = citationRelevance(claim, source);
  const readUrl = safeUrl(source.url);
  const fullTextUrl = resolveFullTextUrl(source);
  const byline = [source.authors?.trim(), source.journal?.trim(), source.year ? String(source.year).trim() : ""]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="space-y-3.5 text-left text-[13.5px] leading-[1.55] text-stone-800 [overflow-wrap:anywhere]">
      <div className="border-b border-[#E5DCCF] pb-3.5">
        <h4 id={headingId} className="font-serif text-[16px] font-bold leading-[1.3] text-stone-900">
          {source.title}
        </h4>
        {byline && <p className="mt-1.5 text-[12px] leading-snug text-stone-600">{byline}</p>}
      </div>

      {source.finding && (
        <p data-testid="citation-finding">
          <span className="font-semibold text-[#6E1F33]">Finding: </span>
          {source.finding}
        </p>
      )}

      <p data-testid="citation-relevance">
        <span className="font-semibold text-[#6E1F33]">Relevance: </span>
        {relevance}
        {limitations && (
          <span className="mt-1.5 block text-[12.5px] italic text-stone-600" data-testid="citation-research-scope">
            Limitations: {limitations}
          </span>
        )}
      </p>

      {!preview && (readUrl || fullTextUrl) && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-[#E5DCCF] pt-2.5">
          {readUrl && (
            <a
              href={readUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[36px] items-center text-[13px] font-semibold text-[#6E1F33] underline decoration-[#6E1F33]/35 underline-offset-4 hover:decoration-[#6E1F33] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E1F33]"
            >
              Read study<span className="sr-only"> (opens in a new tab)</span>
            </a>
          )}
          {fullTextUrl && (
            <a
              href={fullTextUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[36px] items-center text-[13px] font-semibold text-[#6E1F33] underline decoration-[#6E1F33]/35 underline-offset-4 hover:decoration-[#6E1F33] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E1F33]"
            >
              Full text / PDF<span className="sr-only"> (opens in a new tab)</span>
            </a>
          )}
        </div>
      )}
    </div>
  );
}

interface FixedBoxStyle {
  top: number;
  left: number;
  maxHeight: number;
}

const DESKTOP_CARD_WIDTH = 400;
const DESKTOP_PREVIEW_WIDTH = 360;
const VIEWPORT_MARGIN = 16;
const TRIGGER_GAP = 8;

interface ScrollSnapshot {
  x: number;
  y: number;
  ancestors: Array<{ el: Element; top: number; left: number }>;
}

function captureScroll(from: Element | null): ScrollSnapshot {
  const ancestors: ScrollSnapshot["ancestors"] = [];
  for (let el = from?.parentElement ?? null; el; el = el.parentElement) {
    if (el.scrollTop || el.scrollLeft || el.scrollHeight > el.clientHeight) {
      ancestors.push({ el, top: el.scrollTop, left: el.scrollLeft });
    }
  }
  return { x: window.scrollX, y: window.scrollY, ancestors };
}

function restoreScroll(snap: ScrollSnapshot) {
  for (const a of snap.ancestors) {
    if (a.el.scrollTop !== a.top) a.el.scrollTop = a.top;
    if (a.el.scrollLeft !== a.left) a.el.scrollLeft = a.left;
  }
  if (window.scrollX !== snap.x || window.scrollY !== snap.y) {
    window.scrollTo({ left: snap.x, top: snap.y, behavior: "instant" });
  }
}

export interface InlineCitationProps {
  source: PeppySourceCard;
  /** The specific statement this citation supports. */
  claim: string;
  number: number;
  citationKey?: string;
}

/**
 * Numbered, claim-specific citation that opens exactly one study.
 * Desktop and tablet: compact popover anchored to the citation, kept inside the viewport.
 * Mobile: bottom sheet with a fixed header.
 */
export default function InlineCitation({ source, claim, number, citationKey = String(number) }: InlineCitationProps) {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [isFinePointer, setIsFinePointer] = useState(true);
  const [boxStyle, setBoxStyle] = useState<FixedBoxStyle>({ top: 80, left: VIEWPORT_MARGIN, maxHeight: 600 });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | null>(null);
  const scrollRef = useRef<ScrollSnapshot | null>(null);
  const headingId = useId();
  const sheetHeadingId = useId();

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    setIsFinePointer(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setIsFinePointer(e.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  useEffect(() => () => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
  }, []);

  const open = pinned || (isFinePointer && hovered);

  const closeAll = useCallback((returnFocus = true) => {
    setHovered(false);
    setPinned(false);
    const snap = scrollRef.current;
    scrollRef.current = null;
    if (!snap) return;
    if (returnFocus) triggerRef.current?.focus({ preventScroll: true });
    restoreScroll(snap);
    requestAnimationFrame(() => restoreScroll(snap));
  }, []);

  const computeFixedBox = useCallback(
    (mode?: "card" | "preview") => {
      const el = triggerRef.current;
      if (!el || typeof window === "undefined") return;
      const rect = el.getBoundingClientRect();
      const vw = document.documentElement.clientWidth || window.innerWidth;
      const vh = window.innerHeight;
      const isCard = mode ? mode === "card" : pinned;
      const cardWidth = Math.min(isCard ? DESKTOP_CARD_WIDTH : DESKTOP_PREVIEW_WIDTH, vw - VIEWPORT_MARGIN * 2);
      const maxHeight = Math.max(120, Math.floor(vh - VIEWPORT_MARGIN * 2));

      const activeEl = isCard ? cardRef.current : previewRef.current;
      let neededHeight = 340;
      if (activeEl) {
        const headerEl = activeEl.firstElementChild as HTMLElement | null;
        const bodyEl = activeEl.children[1] as HTMLElement | null;
        if (headerEl && bodyEl) {
          const cs = getComputedStyle(activeEl);
          const borders = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
          neededHeight = Math.ceil(headerEl.offsetHeight + bodyEl.scrollHeight + borders);
        }
      }
      const height = Math.min(neededHeight, maxHeight);
      const clampLeft = (x: number) => Math.round(Math.min(Math.max(VIEWPORT_MARGIN, x), Math.max(VIEWPORT_MARGIN, vw - cardWidth - VIEWPORT_MARGIN)));
      const clampTop = (y: number) => Math.round(Math.min(Math.max(VIEWPORT_MARGIN, y), Math.max(VIEWPORT_MARGIN, vh - height - VIEWPORT_MARGIN)));
      const alignedLeft = clampLeft(rect.left - 12);

      const below = rect.bottom + TRIGGER_GAP;
      const above = rect.top - TRIGGER_GAP - height;
      if (below + height <= vh - VIEWPORT_MARGIN) {
        setBoxStyle({ top: Math.round(below), left: alignedLeft, maxHeight });
        return;
      }
      if (above >= VIEWPORT_MARGIN) {
        setBoxStyle({ top: Math.round(above), left: alignedLeft, maxHeight });
        return;
      }
      // Neither side fits: sit beside the citation when there is room, otherwise overlap-shift nearby.
      const right = rect.right + TRIGGER_GAP;
      const leftSide = rect.left - TRIGGER_GAP - cardWidth;
      const sideTop = clampTop(rect.top + rect.height / 2 - height / 2);
      if (right + cardWidth <= vw - VIEWPORT_MARGIN) {
        setBoxStyle({ top: sideTop, left: Math.round(right), maxHeight });
        return;
      }
      if (leftSide >= VIEWPORT_MARGIN) {
        setBoxStyle({ top: sideTop, left: Math.round(leftSide), maxHeight });
        return;
      }
      setBoxStyle({ top: clampTop(below), left: alignedLeft, maxHeight });
    },
    [pinned]
  );

  useLayoutEffect(() => {
    if (!open) return;
    computeFixedBox(pinned ? "card" : "preview");
  }, [open, pinned, computeFixedBox]);

  useEffect(() => {
    if (!pinned) return;
    const panel = [cardRef.current, sheetRef.current].find(el => el && el.getClientRects().length > 0);
    panel?.querySelector<HTMLButtonElement>("button[data-citation-close]")?.focus({ preventScroll: true });
  }, [pinned]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Capture-phase stop ensures dismissing the research popover does not also close Compare with Pepita
        e.preventDefault();
        e.stopImmediatePropagation();
        closeAll();
        return;
      }
      if (e.key === "Tab" && pinned) {
        const panel = [cardRef.current, sheetRef.current].find(el => el && el.getClientRects().length > 0);
        if (!panel || !panel.contains(document.activeElement)) return;
        const items = Array.from(panel.querySelectorAll<HTMLElement>("button, a[href]"));
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus({ preventScroll: true });
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus({ preventScroll: true });
        }
      }
    };
    const onDocMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        cardRef.current?.contains(target) ||
        previewRef.current?.contains(target) ||
        sheetRef.current?.contains(target)
      ) {
        return;
      }
      closeAll(false);
    };
    let userScrolled = false;
    const onUserScroll = (e: Event) => {
      const target = e.target as Node;
      if (cardRef.current?.contains(target) || sheetRef.current?.contains(target)) return;
      userScrolled = true;
    };
    const onViewportChange = () => {
      // Keep the reader's own scrolling on desktop; never adopt a jump caused by opening the panel.
      if (pinned && userScrolled && scrollRef.current && cardRef.current?.getClientRects().length) {
        scrollRef.current = captureScroll(triggerRef.current);
      }
      computeFixedBox(pinned ? "card" : "preview");
    };
    window.addEventListener("wheel", onUserScroll, { passive: true, capture: true });
    window.addEventListener("touchmove", onUserScroll, { passive: true, capture: true });
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onViewportChange);
    window.addEventListener("scroll", onViewportChange, true);
    document.addEventListener("mousedown", onDocMouseDown);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("wheel", onUserScroll, true);
      window.removeEventListener("touchmove", onUserScroll, true);
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("scroll", onViewportChange, true);
      document.removeEventListener("mousedown", onDocMouseDown);
    };
  }, [open, pinned, closeAll, computeFixedBox]);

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

  const canPortal = typeof document !== "undefined" && !!document.body;
  const surface = "overflow-hidden rounded-2xl border border-[#D8CEC0] bg-[#FFFDF9] opacity-100 shadow-[0_18px_44px_-12px_rgba(32,20,16,0.24),0_4px_14px_-4px_rgba(32,20,16,0.10)]";
  const headerBar = "flex shrink-0 items-center justify-between gap-3 border-b border-[#E5DCCF] bg-[#F5EFE6] px-5 py-2.5";
  const headerLabel = "text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E1F33]";
  const closeButton = (
    <button
      type="button"
      data-citation-close=""
      onClick={e => {
        e.stopPropagation();
        closeAll();
      }}
      aria-label="Close supporting research"
      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#DFD5C7] bg-[#FFFDF9] text-stone-700 transition-colors hover:border-stone-400 hover:text-stone-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E1F33]"
    >
      <X className="h-4 w-4" aria-hidden="true" />
    </button>
  );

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
          left: boxStyle.left,
          maxHeight: boxStyle.maxHeight,
          width: `min(${DESKTOP_PREVIEW_WIDTH}px, calc(100vw - ${VIEWPORT_MARGIN * 2}px))`,
          backgroundColor: "#FFFDF9",
        }}
        className={`hidden sm:flex sm:flex-col z-[70] ${surface}`}
      >
        <div className={headerBar}>
          <span className={headerLabel}>Supporting Research</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto bg-[#FFFDF9] px-5 py-4">
          <SourceEntry source={source} claim={claim} preview />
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
        left: boxStyle.left,
        maxHeight: boxStyle.maxHeight,
        width: `min(${DESKTOP_CARD_WIDTH}px, calc(100vw - ${VIEWPORT_MARGIN * 2}px))`,
        backgroundColor: "#FFFDF9",
      }}
      className={`hidden sm:flex sm:flex-col z-[70] ${surface}`}
    >
      <div className={headerBar}>
        <span className={headerLabel}>Supporting Research</span>
        {closeButton}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#FFFDF9] px-5 py-4">
        <SourceEntry source={source} claim={claim} headingId={headingId} />
      </div>
    </div>
  ) : null;

  const mobileSheet = pinned ? (
    <div
      className="fixed inset-0 z-[70] flex items-end bg-black/45 sm:hidden"
      onClick={() => closeAll()}
      data-testid={`inline-citation-sheet-${citationKey}`}
    >
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={sheetHeadingId}
        onClick={e => e.stopPropagation()}
        style={{ backgroundColor: "#FFFDF9" }}
        className="flex max-h-[82vh] w-full flex-col overflow-hidden rounded-t-2xl border-t border-[#D8CEC0] bg-[#FFFDF9] shadow-2xl"
      >
        <div className={headerBar}>
          <span className={headerLabel}>Supporting Research</span>
          {closeButton}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#FFFDF9] px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4">
          <SourceEntry source={source} claim={claim} headingId={sheetHeadingId} />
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
        aria-haspopup="dialog"
        aria-expanded={pinned}
        aria-label={`Citation ${number}: view supporting research`}
        data-testid={`inline-citation-link-${citationKey}`}
        data-citation-number={number}
        data-source-id={source.id}
        onClick={e => {
          e.stopPropagation();
          cancelClose();
          if (pinned) {
            closeAll();
            return;
          }
          scrollRef.current = captureScroll(triggerRef.current);
          computeFixedBox("card");
          setPinned(true);
          setHovered(false);
        }}
        className={`relative inline cursor-pointer whitespace-nowrap rounded-[3px] px-[2px] align-baseline font-sans text-[0.85em] font-semibold leading-none text-[#6E1F33] underline decoration-[#6E1F33]/40 underline-offset-2 transition-colors after:absolute after:-inset-x-1 after:-inset-y-1.5 after:content-[''] hover:bg-[#6E1F33]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E1F33] ${pinned ? "bg-[#6E1F33]/10" : ""}`}
      >
        [{number}]
      </button>

      {canPortal ? createPortal(<>{desktopPreview}{desktopCard}{mobileSheet}</>, document.body) : null}
    </span>
  );
}
