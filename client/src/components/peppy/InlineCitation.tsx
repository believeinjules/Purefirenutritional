import { useEffect, useId, useRef, useState } from "react";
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

export function classifySourceCategory(
  source: PeppySourceCard
): "Peer-reviewed research" | "Regulatory / manufacturer documentation" {
  if (
    source.kind === "pubmed" ||
    /pubmed\.ncbi\.nlm\.nih\.gov|pmc\.ncbi\.nlm\.nih\.gov|doi\.org/i.test(source.url)
  ) {
    return "Peer-reviewed research";
  }
  return "Regulatory / manufacturer documentation";
}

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

function resolveFullTextUrl(source: PeppySourceCard): string | null {
  if (/pmc\.ncbi\.nlm\.nih\.gov|\.pdf(\?|$)/i.test(source.url)) {
    return source.url;
  }
  return null;
}

function SourceEntry({ source, headingId, compact = false }: { source: PeppySourceCard; headingId?: string; compact?: boolean }) {
  const category = classifySourceCategory(source);
  const evidenceScope = classifyEvidenceScope(source);
  const studyDesign = classifyStudyDesign(source);
  const fullTextUrl = resolveFullTextUrl(source);
  const doiUrl = source.doi
    ? source.doi.startsWith("http")
      ? source.doi
      : `https://doi.org/${source.doi}`
    : null;

  return (
    <div className="space-y-2 text-left text-xs leading-relaxed text-stone-700">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex rounded-full bg-[#6E1F33]/10 px-2 py-0.5 text-[10px] font-semibold text-[#6E1F33]">
          {category}
        </span>
      </div>

      <dl className="grid grid-cols-1 gap-1 rounded-lg border border-stone-200/80 bg-[#FAF7F2] px-2.5 py-2 text-[11px]">
        <div className="flex flex-wrap items-baseline gap-1">
          <dt className="font-semibold text-stone-700">Evidence scope:</dt>
          <dd className="text-stone-800" data-testid="citation-evidence-scope">
            {evidenceScope}
          </dd>
        </div>
        <div className="flex flex-wrap items-baseline gap-1">
          <dt className="font-semibold text-stone-700">Study design:</dt>
          <dd className="text-stone-800" data-testid="citation-study-design">
            {studyDesign}
          </dd>
        </div>
      </dl>

      <div>
        <h4 id={headingId} className="font-serif text-sm font-semibold leading-snug text-stone-900">
          {source.title}
        </h4>
        <p className="mt-1 text-[11px] text-stone-500">
          {[source.authors, source.journal, source.year ? String(source.year) : null]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>

      {source.finding && (
        <p className={compact ? "line-clamp-3 text-xs leading-relaxed text-stone-700" : "text-xs leading-relaxed text-stone-700"}>
          {source.finding}
        </p>
      )}

      {!compact && source.limitation && (
        <p className="rounded-lg border border-stone-200/80 bg-[#FAF7F2] px-2.5 py-1.5 text-[11px] leading-snug text-stone-600">
          <span className="font-semibold text-stone-700">Limitation: </span>
          {source.limitation}
        </p>
      )}

      {!compact && (
        <div className="flex flex-wrap items-center gap-3 border-t border-stone-100 pt-2">
          <a
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#6E1F33] hover:underline"
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            {source.pmid ? `PubMed ${source.pmid}` : "View source"}
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>

          {doiUrl && (
            <a
              href={doiUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 hover:text-[#6E1F33] hover:underline"
            >
              DOI
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          )}

          {fullTextUrl && (
            <a
              href={fullTextUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#6E1F33] hover:underline"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              Full-text PDF
            </a>
          )}
        </div>
      )}
    </div>
  );
}

export interface InlineCitationProps {
  phrase: string;
  sources: readonly PeppySourceCard[];
  citationKey?: string;
}

/**
 * Universal contextual inline scientific hyperlink (desktop hover preview + click-pinned
 * interactive card; mobile/touch tap opens responsive bottom sheet). Zero numbered superscripts.
 */
export default function InlineCitation({ phrase, sources, citationKey = "1" }: InlineCitationProps) {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [isFinePointer, setIsFinePointer] = useState(true);
  const [placeBelow, setPlaceBelow] = useState(true);
  const [alignRight, setAlignRight] = useState(false);

  const containerRef = useRef<HTMLSpanElement>(null);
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
  const closeAll = () => {
    setHovered(false);
    setPinned(false);
  };

  const updatePlacement = () => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || typeof window === "undefined") return;
    setPlaceBelow(rect.top < 420);
    setAlignRight(rect.left > window.innerWidth - 360);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeAll();
    };
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        closeAll();
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDocClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDocClick);
    };
  }, [open]);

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
  const headerLabel = multiple
    ? `${sources.length} supporting references`
    : "Supporting reference";

  return (
    <span
      ref={containerRef}
      className="relative inline align-baseline"
      onMouseEnter={() => {
        if (!isFinePointer) return;
        cancelClose();
        updatePlacement();
        setHovered(true);
      }}
      onMouseLeave={() => {
        if (!isFinePointer) return;
        scheduleHoverClose();
      }}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${phrase} — view ${sources.length} supporting scientific reference${multiple ? "s" : ""}`}
        data-testid={`inline-citation-link-${citationKey}`}
        onClick={e => {
          e.stopPropagation();
          cancelClose();
          updatePlacement();
          setPinned(v => !v);
          setHovered(false);
        }}
        className="inline cursor-pointer rounded-xs font-inherit text-inherit text-[#6E1F33] underline decoration-[#6E1F33]/40 decoration-[1px] underline-offset-[3px] transition-colors hover:decoration-[#6E1F33] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E1F33]"
      >
        {phrase}
      </button>

      {/* Desktop compact hover preview (only on fine pointer when hovered and not pinned) */}
      {isFinePointer && hovered && !pinned && (
        <div
          role="tooltip"
          data-testid={`inline-citation-preview-${citationKey}`}
          onMouseEnter={cancelClose}
          onMouseLeave={scheduleHoverClose}
          className={`hidden sm:block absolute z-50 w-80 max-w-[85vw] rounded-xl border border-stone-200 bg-white p-3.5 shadow-lg ${
            placeBelow ? "top-full mt-2" : "bottom-full mb-2"
          } ${alignRight ? "right-0" : "left-0"}`}
        >
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6E1F33]">
              {headerLabel}
            </span>
            <span className="text-[10px] text-stone-400">Click for full details</span>
          </div>
          <SourceEntry source={sources[0]} compact />
          {multiple && (
            <p className="mt-2 border-t border-stone-100 pt-1.5 text-[11px] font-medium text-[#6E1F33]">
              +{sources.length - 1} more supporting {sources.length - 1 === 1 ? "study" : "studies"} — click to view all
            </p>
          )}
        </div>
      )}

      {/* Desktop persistent interactive reference card (when clicked/pinned) */}
      {pinned && (
        <div
          role="dialog"
          aria-labelledby={headingId}
          data-testid={`inline-citation-card-${citationKey}`}
          className={`hidden sm:block absolute z-50 w-[340px] max-w-[88vw] max-h-[70vh] overflow-y-auto rounded-xl border border-stone-200 bg-white p-4 shadow-xl ${
            placeBelow ? "top-full mt-2" : "bottom-full mb-2"
          } ${alignRight ? "right-0" : "left-0"}`}
        >
          <div className="mb-2 flex items-center justify-between border-b border-stone-100 pb-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6E1F33]">
              {headerLabel}
            </span>
            <button
              type="button"
              onClick={closeAll}
              aria-label="Close reference card"
              className="rounded p-0.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <div className="space-y-4">
            {sources.map((src, idx) => (
              <div key={src.id} className={idx > 0 ? "border-t border-stone-200/80 pt-3.5" : ""}>
                <SourceEntry source={src} headingId={idx === 0 ? headingId : undefined} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Mobile / touch responsive bottom sheet (opened by tap) */}
      {pinned && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/45 sm:hidden"
          onClick={closeAll}
          data-testid={`inline-citation-sheet-${citationKey}`}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={headingId}
            onClick={e => e.stopPropagation()}
            className="w-full max-h-[82vh] overflow-y-auto rounded-t-2xl border-t border-stone-200 bg-white p-4 pb-6 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between border-b border-stone-100 pb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#6E1F33]">
                {headerLabel}
              </span>
              <button
                type="button"
                onClick={closeAll}
                aria-label="Close reference sheet"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-stone-200 text-stone-600"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="space-y-4">
              {sources.map((src, idx) => (
                <div key={src.id} className={idx > 0 ? "border-t border-stone-200/80 pt-3.5" : ""}>
                  <SourceEntry source={src} headingId={idx === 0 ? headingId : undefined} />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </span>
  );
}
