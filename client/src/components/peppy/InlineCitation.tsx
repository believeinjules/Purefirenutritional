import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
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


function safeUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
}

const CYRILLIC_LOOKALIKES: Record<string, string> = {
  "А": "A", "В": "B", "С": "C", "Е": "E", "Н": "H", "К": "K", "М": "M", "О": "O", "Р": "P", "Т": "T", "Х": "X",
  "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "х": "x",
};

/** PubMed occasionally stores a Cyrillic look-alike letter inside a Latin surname. */
function latinizeLookalikes(value: string): string {
  return value.replace(/[\u0400-\u04FF]/g, ch => CYRILLIC_LOOKALIKES[ch] ?? ch);
}

function surnameOf(author: string): string {
  const tokens = latinizeLookalikes(author).trim().split(/\s+/).filter(Boolean);
  // Drop trailing initials such as "VK" or "VKh", keeping multi-word surnames such as "de Miranda".
  while (tokens.length > 1) {
    const last = tokens[tokens.length - 1].replace(/\./g, "");
    const letters = /^[A-Za-z\u00C0-\u024F]+$/.test(last);
    const initials = letters && last.length <= 4 && (last === last.toUpperCase() || /^[A-Z][A-Za-z]*[A-Z]/.test(last));
    if (!initials) break;
    tokens.pop();
  }
  return tokens.join(" ");
}

/**
 * Short byline for the citation panel, e.g. "Kraskovskaya et al. · 2024".
 * Falls back to the journal or publisher when no authors are recorded, and omits missing parts.
 */
export function shortCitationByline(source: Pick<PeppySourceCard, "authors" | "journal" | "year">): string {
  const raw = source.authors?.trim() ?? "";
  const year = source.year?.trim().match(/\b(19|20)\d{2}\b/)?.[0] ?? "";
  let who = "";
  if (raw) {
    const parts = raw.split(/\s*,\s*|\s+and\s+/).map(p => p.trim()).filter(Boolean);
    const more = parts.some(p => /^et\.?\s*al\.?$/i.test(p));
    const names = parts.filter(p => !/^et\.?\s*al\.?$/i.test(p)).map(surnameOf).filter(Boolean);
    if (names.length === 0) who = latinizeLookalikes(raw);
    else if (more || names.length >= 3) who = `${names[0]} et al.`;
    else if (names.length === 2) who = `${names[0]} and ${names[1]}`;
    else who = names[0];
  } else {
    who = source.journal?.trim() ?? "";
  }
  return [who, year].filter(Boolean).join(" · ");
}

function studyTypeLabel(source: PeppySourceCard): string {
  const described = `${source.title} ${source.finding ?? ""}`;
  if (
    source.studyType !== "guidance" &&
    /computer model|molecular docking|in[- ]silico/i.test(described) &&
    (/^(computer model|molecular docking)/i.test((source.finding ?? "").trim()) ||
      /in-silico|docking only|computer modelling/i.test(source.limitation ?? ""))
  ) {
    return "Computer-modelling study";
  }
  switch (source.studyType) {
    case "rct":
      return "Randomized trial in people";
    case "clinical":
      return "Clinical study in people";
    case "observational":
      return "Observational study in people";
    case "systematic-review":
      return "Systematic review";
    case "review":
      return "Review";
    case "animal":
      return "Animal study";
    case "in-vitro":
      return /cell/i.test(`${described} ${source.limitation ?? ""}`) ? "Cell-culture study" : "Laboratory study";
    case "guidance":
      return "Health guidance";
    default:
      return "Study";
  }
}

function sentenceCase(value: string): string {
  const trimmed = value.trim().replace(/[.;,\s]+$/, "");
  if (!trimmed) return "";
  return trimmed[0].toUpperCase() + trimmed.slice(1);
}

/** Drops a leading clause that only repeats the study type. Later clauses stay intact. */
function withoutRepeatedDesign(limitation: string, label: string): string {
  const trimmed = limitation.trim();
  if (/^(cell[- ]culture|cell-model|lab|laboratory) study only\.?$/i.test(trimmed)) return "";
  const clauses = trimmed.split(/;\s*/);
  if (clauses.length < 2) return trimmed;
  const first = clauses[0].trim();
  const generic =
    /^(cell[- ]culture|cell-model|lab|laboratory) (study|result only|result)\b/i.test(first) &&
    first.split(/\s+/).length <= 4 &&
    /cell|laboratory/i.test(label);
  return generic ? clauses.slice(1).join("; ") : trimmed;
}

/**
 * Short line under the finding: the study type and its important verified limitation.
 * Peptide studies that did not test a finished product keep that distinction.
 */
export function citationEvidenceLine(source: PeppySourceCard): string {
  const label = studyTypeLabel(source);
  const own = (source.limitation ?? "").trim();
  const parts: string[] = [];
  const cleaned = sentenceCase(withoutRepeatedDesign(own, label));
  if (cleaned && cleaned.toLowerCase() !== label.toLowerCase()) parts.push(cleaned);

  const combined = `${source.title} ${source.finding ?? ""}`;
  const peptideWork =
    /peptide|bioregulat/i.test(combined) ||
    /\b(pinealon|edr|epitalon|epithalon|aedg|vesugen|ked|cartalax|aed|ovagen|edl|chonluten|edg|crystagen|edp|vilon|thymalin|cortexin|epithalamin)\b/i.test(combined);
  const alreadySays = /oral|finished|commercial|capsule|supplement|product|formula/i.test(`${own} ${source.finding ?? ""}`);
  if (peptideWork && source.studyType !== "guidance" && !alreadySays) {
    parts.push("Did not evaluate the finished commercial formulation");
  }
  return [label, ...parts].join(" · ");
}

/** Verified original study page. Never a direct PDF download. */
export function originalStudyUrl(source: Pick<PeppySourceCard, "url" | "pmid">): string | null {
  const url = safeUrl(source.url);
  if (url && !/\.pdf(\?|#|$)/i.test(url)) return url;
  if (source.pmid && /^\d+$/.test(source.pmid)) return `https://pubmed.ncbi.nlm.nih.gov/${source.pmid}/`;
  return null;
}

function StudyPanel({
  source,
  headingId,
  onClose,
}: {
  source: PeppySourceCard;
  headingId: string;
  onClose: () => void;
}) {
  const byline = shortCitationByline(source);
  const evidence = citationEvidenceLine(source);
  const studyUrl = originalStudyUrl(source);
  const finding = source.finding?.trim();

  return (
    <div className="relative px-5 pb-4 pt-5 text-left [overflow-wrap:normal] [word-break:normal]">
      <button
        type="button"
        data-citation-close=""
        onClick={e => {
          e.stopPropagation();
          onClose();
        }}
        aria-label="Close supporting research"
        className="absolute right-2 top-2 inline-flex h-10 w-10 items-center justify-center rounded-full text-stone-500 transition-colors hover:bg-stone-900/5 hover:text-stone-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E1F33]"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
      <h4 id={headingId} className="pr-9 font-serif text-[17px] font-bold leading-[1.3] text-stone-900">
        {source.title}
      </h4>
      {byline && <p className="mt-2 text-[13px] leading-snug text-stone-500">{byline}</p>}
      {finding && (
        <p className="mt-4 text-[14.5px] leading-[1.55] text-stone-800" data-testid="citation-finding">
          {finding}
        </p>
      )}
      {evidence && (
        <p className="mt-3 text-[13px] leading-snug text-stone-500" data-testid="citation-evidence">
          {evidence}
        </p>
      )}
      {studyUrl && (
        <a
          href={studyUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 inline-flex min-h-[40px] items-center text-[14px] font-semibold text-[#6E1F33] underline decoration-[#6E1F33]/35 underline-offset-4 hover:decoration-[#6E1F33] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E1F33]"
        >
          View original study<span className="sr-only"> (opens in a new tab)</span>
        </a>
      )}
    </div>
  );
}

interface FixedBoxStyle {
  top: number;
  left: number;
  maxHeight: number;
}

const DESKTOP_CARD_WIDTH = 392;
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
 * Mobile: compact bottom sheet with a natural height.
 */
export default function InlineCitation({ source, number, citationKey = String(number) }: InlineCitationProps) {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [isFinePointer, setIsFinePointer] = useState(true);
  const [boxStyle, setBoxStyle] = useState<FixedBoxStyle>({ top: 80, left: VIEWPORT_MARGIN, maxHeight: 600 });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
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
    () => {
      const el = triggerRef.current;
      if (!el || typeof window === "undefined") return;
      const rect = el.getBoundingClientRect();
      const vw = document.documentElement.clientWidth || window.innerWidth;
      const vh = window.innerHeight;
      const cardWidth = Math.min(DESKTOP_CARD_WIDTH, vw - VIEWPORT_MARGIN * 2);
      const maxHeight = Math.max(120, Math.floor(vh - VIEWPORT_MARGIN * 2));

      const activeEl = cardRef.current;
      let neededHeight = 280;
      if (activeEl) {
        const cs = getComputedStyle(activeEl);
        const borders = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
        neededHeight = Math.ceil(activeEl.scrollHeight + borders);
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
    []
  );

  useLayoutEffect(() => {
    if (!open) return;
    computeFixedBox();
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
      computeFixedBox();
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
  const desktopOpen = pinned || (isFinePointer && hovered);

  const desktopCard = desktopOpen ? (
    <div
      ref={cardRef}
      role="dialog"
      aria-labelledby={headingId}
      data-testid={pinned ? `inline-citation-card-${citationKey}` : `inline-citation-preview-${citationKey}`}
      data-citation-pinned={pinned ? "true" : "false"}
      onMouseEnter={cancelClose}
      onMouseLeave={() => {
        if (!pinned) scheduleHoverClose();
      }}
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
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#FFFDF9]">
        <StudyPanel source={source} headingId={headingId} onClose={() => closeAll()} />
      </div>
    </div>
  ) : null;

  const mobileSheet = pinned ? (
    <div
      className="fixed inset-0 z-[70] flex items-end bg-black/20 sm:hidden"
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
        <div className="min-h-0 overflow-y-auto overscroll-contain bg-[#FFFDF9] pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          <StudyPanel source={source} headingId={sheetHeadingId} onClose={() => closeAll()} />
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
        computeFixedBox();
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
          computeFixedBox();
          setPinned(true);
          setHovered(false);
        }}
        className={`relative inline cursor-pointer whitespace-nowrap rounded-[3px] px-[2px] align-baseline font-sans text-[0.85em] font-semibold leading-none text-[#6E1F33] underline decoration-[#6E1F33]/40 underline-offset-2 transition-colors after:absolute after:-inset-x-1 after:-inset-y-1.5 after:content-[''] hover:bg-[#6E1F33]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E1F33] ${pinned ? "bg-[#6E1F33]/10" : ""}`}
      >
        [{number}]
      </button>

      {canPortal ? createPortal(<>{desktopCard}{mobileSheet}</>, document.body) : null}
    </span>
  );
}
