import { useEffect, useId, useRef, useState } from "react";
import { BookOpen, ExternalLink, FileText, X } from "lucide-react";
import type { PeppySourceCard, StudyType } from "@shared/peppy/types";

const STUDY_TYPE_LABELS: Record<StudyType, string> = {
  "systematic-review": "Systematic review",
  rct: "Randomized human study",
  clinical: "Human clinical study",
  observational: "Observational human study",
  review: "Scientific review",
  animal: "Laboratory / animal model",
  "in-vitro": "Laboratory / cell model",
  guidance: "Regulatory guidance",
  other: "Published study",
};

function classifySourceCategory(source: PeppySourceCard): "Peer-reviewed research" | "Regulatory / manufacturer documentation" {
  if (source.kind === "pubmed" || /pubmed.ncbi.nlm.nih.gov|pmc.ncbi.nlm.nih.gov|doi.org/i.test(source.url)) {
    return "Peer-reviewed research";
  }
  return "Regulatory / manufacturer documentation";
}

function classifyResearchScope(source: PeppySourceCard): "Related peptide" | "Experimental formulation" | "Exact marketed product" {
  if (source.studyType === "animal" || source.studyType === "in-vitro") {
    return "Experimental formulation";
  }
  return "Related peptide";
}

function resolveFullTextUrl(source: PeppySourceCard): string | null {
  if (/pmc\.ncbi\.nlm\.nih\.gov|\.pdf(\?|$)/i.test(source.url)) {
    return source.url;
  }
  return null;
}

interface InlineCitationProps {
  source: PeppySourceCard;
  n: number;
}

export default function InlineCitation({ source, n }: InlineCitationProps) {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [placeBelow, setPlaceBelow] = useState(true);
  const open = hovered || pinned;
  const closeAll = () => { setHovered(false); setPinned(false); };
  const updatePlacement = () => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (rect) setPlaceBelow(rect.top < 340);
  };
  const containerRef = useRef<HTMLSpanElement>(null);
  const closeTimer = useRef<number | null>(null);
  const headingId = useId();

  const category = classifySourceCategory(source);
  const scope = classifyResearchScope(source);
  const studyTypeLabel = STUDY_TYPE_LABELS[source.studyType] ?? "Published study";
  const fullTextUrl = resolveFullTextUrl(source);
  const doiUrl = source.doi
    ? source.doi.startsWith("http")
      ? source.doi
      : `https://doi.org/${source.doi}`
    : null;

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

  const cancelClose = () => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };

  const scheduleClose = () => {
    cancelClose();
    closeTimer.current = window.setTimeout(() => closeAll(), 160);
  };

  const previewBody = (
    <div className="space-y-2.5 text-left text-xs leading-relaxed text-stone-700">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex rounded-full bg-[#7B1E2B]/10 px-2 py-0.5 text-[10px] font-semibold text-[#7B1E2B]">
          {category}
        </span>
        <span className="inline-flex rounded-full border border-stone-200 bg-[#FAF7F2] px-2 py-0.5 text-[10px] font-medium text-stone-700">
          Scope: {scope}
        </span>
        <span className="inline-flex rounded-full border border-stone-200 bg-white px-2 py-0.5 text-[10px] font-medium text-stone-600">
          {studyTypeLabel}
        </span>
      </div>

      <div>
        <h4 id={headingId} className="font-serif text-sm font-bold leading-snug text-stone-900">
          {source.title}
        </h4>
        {(source.authors || source.journal || source.year) && (
          <p className="mt-1 text-[11px] text-stone-500">
            {[source.authors, source.journal, source.year].filter(Boolean).join(" · ")}
          </p>
        )}
      </div>

      {source.finding && (
        <p className="text-xs text-stone-800">{source.finding}</p>
      )}

      {source.limitation && (
        <p className="rounded-lg bg-[#FAF7F2] px-2.5 py-1.5 text-[11px] text-stone-600">
          <span className="font-semibold text-stone-800">Context: </span>
          {source.limitation}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-stone-100 pt-2">
        <a
          href={source.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-[#7B1E2B] underline-offset-2 hover:underline"
        >
          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
          {source.pmid ? `PubMed ${source.pmid}` : "View source"}
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
        {doiUrl && doiUrl !== source.url && (
          <a
            href={doiUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-stone-700 underline-offset-2 hover:text-[#7B1E2B] hover:underline"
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
            className="inline-flex items-center gap-1 font-medium text-stone-700 underline-offset-2 hover:text-[#7B1E2B] hover:underline"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            Full-text PDF / PMC
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        )}
      </div>
    </div>
  );

  return (
    <span
      ref={containerRef}
      className="relative inline-block align-baseline"
      onMouseEnter={() => {
        if (typeof window !== "undefined" && window.innerWidth >= 640) {
          cancelClose();
          updatePlacement();
          setHovered(true);
        }
      }}
      onMouseLeave={() => {
        if (typeof window !== "undefined" && window.innerWidth >= 640) {
          scheduleClose();
        }
      }}
    >
      <button
        type="button"
        data-testid={`inline-citation-${n}`}
        aria-expanded={open}
        aria-label={`View scientific reference ${n}: ${source.title}`}
        onClick={e => {
          e.stopPropagation();
          updatePlacement();
          setPinned(v => !v);
        }}
        className="mx-0.5 inline-flex items-center rounded bg-[#7B1E2B]/10 px-1 py-0.5 align-super font-mono text-[10px] font-semibold leading-none text-[#7B1E2B] transition-colors hover:bg-[#7B1E2B]/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
      >
        [{n}]
      </button>

      {open && (
        <>
          {/* Desktop Popover (>= sm) */}
          <div
            role="dialog"
            aria-labelledby={headingId}
            data-testid={`inline-citation-popover-${n}`}
            onMouseEnter={cancelClose}
            onMouseLeave={scheduleClose}
            className={`hidden sm:block absolute left-1/2 z-50 w-80 -translate-x-1/2 rounded-xl border border-stone-200 bg-white p-3.5 shadow-xl ${placeBelow ? "top-full mt-2" : "bottom-full mb-2"}`}
          >
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                Reference [{n}]
              </span>
              <button
                type="button"
                onClick={() => closeAll()}
                aria-label="Close citation preview"
                className="rounded-full p-0.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            {previewBody}
          </div>

          {/* Mobile Accessible Bottom Sheet (< sm) */}
          <div
            className="fixed inset-0 z-50 flex items-end bg-black/45 sm:hidden"
            onClick={() => closeAll()}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby={headingId}
              data-testid={`inline-citation-sheet-${n}`}
              onClick={e => e.stopPropagation()}
              className="max-h-[75vh] w-full overflow-y-auto rounded-t-2xl border-t border-stone-200 bg-white px-4 pb-6 pt-4 shadow-2xl"
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#7B1E2B]">
                  Reference [{n}]
                </span>
                <button
                  type="button"
                  onClick={() => closeAll()}
                  aria-label="Close citation sheet"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-stone-200 text-stone-600"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              {previewBody}
            </div>
          </div>
        </>
      )}
    </span>
  );
}
