import { Fragment, type ReactNode } from "react";
import type { PeppyProduct, PeppySourceCard } from "@shared/peppy/types";
import InlineCitation from "./InlineCitation";
import { ProductMention } from "./ProductPreview";

/** Names of the answer's (already hidden-filtered) products -> link the first mention of each. */
export interface Mentions {
  pattern: RegExp;
  byName: Map<string, PeppyProduct>;
  linked: Set<string>;
}

export function buildMentions(products: readonly PeppyProduct[]): Mentions | null {
  const byName = new Map(products.map(p => [p.name.toLowerCase(), p]));
  if (!byName.size) return null;
  const names = Array.from(byName.keys())
    .sort((a, b) => b.length - a.length)
    .map(n => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return {
    pattern: new RegExp(`\\b(${names.join("|")})\\b`, "gi"),
    byName,
    linked: new Set(),
  };
}

export type InlineCitationSegment =
  | { type: "text"; text: string }
  | { type: "citation"; phrase: string; sources: PeppySourceCard[] };

const LEADING_STOP_WORDS = new Set([
  "a", "an", "the", "of", "in", "on", "to", "for", "with", "and", "or",
  "that", "by", "as", "from", "is", "are", "was", "were", "how", "which",
]);

/**
 * Defensive fallback: if an LLM ever emits legacy [1], [1][2], or [1, 2],
 * convert it into [[preceding scientific phrase|1,2]] so numbered superscripts
 * NEVER appear to customers.
 */
export function normalizeLegacyCitations(text: string): string {
  if (!/\[\d+(?:\s*,\s*\d+)*\]/.test(text)) return text;
  let normalized = text.replace(/\]\s*\[(?=\d)/g, ",");
  normalized = normalized.replace(
    /([^.!?;:\n\[]+?)\s*\[(\d+(?:\s*,\s*\d+)*)\]/g,
    (_full, before: string, nums: string) => {
      const cleanNums = nums.replace(/\s+/g, "");
      const trimmedBefore = before.replace(/\s+$/, "");
      if (trimmedBefore.endsWith("]]")) return trimmedBefore;
      const tokens = trimmedBefore.split(/(\s+)/);
      const words: { idx: number; val: string }[] = [];
      for (let i = tokens.length - 1; i >= 0 && words.length < 4; i--) {
        const tok = tokens[i];
        if (!tok || /^\s+$/.test(tok)) continue;
        if (/[,()]$/.test(tok) && words.length > 0) break;
        words.unshift({ idx: i, val: tok });
        if (/^[,()]/.test(tok)) break;
      }
      while (words.length > 2 && LEADING_STOP_WORDS.has(words[0].val.toLowerCase().replace(/^[^a-z]+/, ""))) {
        words.shift();
      }
      if (words.length === 0) return trimmedBefore;
      const startIdx = words[0].idx;
      const prefix = tokens.slice(0, startIdx).join("");
      const phrase = tokens.slice(startIdx).join("").trim();
      if (!phrase) return trimmedBefore;
      return `${prefix}[[${phrase}|${cleanNums}]]`;
    }
  );
  return normalized.replace(/\s*\[\d+(?:\s*,\s*\d+)*\]/g, "");
}

/**
 * Parse [[scientific phrase|1]] and [[scientific phrase|1,2]] (plus defensive legacy [1]
 * conversion) into typed text and multi-source citation segments.
 */
export function parseInlineCitations(
  text: string,
  sources?: readonly PeppySourceCard[]
): InlineCitationSegment[] {
  const prepared = normalizeLegacyCitations(text);
  const out: InlineCitationSegment[] = [];
  const tokenRe = /\[\[([^|\]]+)\|(\d+(?:\s*,\s*\d+)*)\]\]/g;
  let last = 0;

  for (const m of Array.from(prepared.matchAll(tokenRe))) {
    const start = m.index ?? 0;
    if (start > last) {
      out.push({ type: "text", text: prepared.slice(last, start) });
    }
    const phrase = m[1];
    const indices = m[2]
      .split(",")
      .map(n => Number(n.trim()))
      .filter(n => Number.isInteger(n) && n >= 1);
    const seen = new Set<string>();
    const matched: PeppySourceCard[] = [];
    if (sources && sources.length > 0) {
      for (const n of indices) {
        const src = sources[n - 1];
        if (src && !seen.has(src.id)) {
          seen.add(src.id);
          matched.push(src);
        }
      }
    }
    if (matched.length > 0) {
      out.push({ type: "citation", phrase, sources: matched });
    } else {
      out.push({ type: "text", text: phrase });
    }
    last = start + m[0].length;
  }

  if (last < prepared.length) {
    out.push({ type: "text", text: prepared.slice(last) });
  }
  return out;
}

function withMentions(text: string, m: Mentions | null, keyPrefix: string): ReactNode {
  if (!m) return text;
  const out: ReactNode[] = [];
  let last = 0;
  for (const match of Array.from(text.matchAll(m.pattern))) {
    const product = m.byName.get(match[0].toLowerCase());
    if (!product || m.linked.has(product.id)) continue;
    m.linked.add(product.id);
    out.push(text.slice(last, match.index));
    out.push(
      <ProductMention key={`${keyPrefix}-${match.index}`} product={product}>
        {match[0]}
      </ProductMention>
    );
    last = match.index! + match[0].length;
  }
  if (!out.length) return text;
  out.push(text.slice(last));
  return out;
}

function withCitationsAndMentions(
  text: string,
  m: Mentions | null,
  sources: readonly PeppySourceCard[] | undefined,
  keyPrefix: string
): ReactNode {
  if (!/\[\[|\[\d+/.test(text)) {
    return withMentions(text, m, keyPrefix);
  }
  const segments = parseInlineCitations(text, sources);
  let linkSeq = 0;
  return segments.map((seg, idx) => {
    if (seg.type === "citation") {
      linkSeq += 1;
      return (
        <InlineCitation
          key={`${keyPrefix}-cit-${idx}`}
          phrase={seg.phrase}
          sources={seg.sources}
          citationKey={String(linkSeq)}
        />
      );
    }
    return (
      <Fragment key={`${keyPrefix}-seg-${idx}`}>
        {withMentions(seg.text, m, `${keyPrefix}-${idx}`)}
      </Fragment>
    );
  });
}

/** Inline **bold** + contextual editorial scientific hyperlinks — plain text only (no HTML injection). */
export function inline(
  text: string,
  m: Mentions | null = null,
  sources?: readonly PeppySourceCard[]
): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
      <strong key={i} className="font-semibold text-gray-900">
        {withCitationsAndMentions(part.slice(2, -2), m, sources, String(i))}
      </strong>
    ) : (
      <Fragment key={i}>{withCitationsAndMentions(part, m, sources, String(i))}</Fragment>
    )
  );
}

export default function RichText({
  text,
  className = "",
  products = [],
  citations,
}: {
  text: string;
  className?: string;
  products?: readonly PeppyProduct[];
  citations?: readonly PeppySourceCard[];
}) {
  const mentions = buildMentions(products);
  const blocks = text.split(/\n{2,}/).map(b => b.trim()).filter(Boolean);
  return (
    <div className={`space-y-2 ${className}`}>
      {blocks.map((block, bi) => {
        const lines = block.split("\n").map(l => l.trim()).filter(Boolean);
        if (lines.every(l => /^[-•*]\s+/.test(l))) {
          return (
            <ul key={bi} className="list-disc space-y-1 pl-5 marker:text-orange-400">
              {lines.map((l, li) => (
                <li key={li}>{inline(l.replace(/^[-•*]\s+/, ""), mentions, citations)}</li>
              ))}
            </ul>
          );
        }
        if (lines.every(l => /^\d+\.\s+/.test(l))) {
          return (
            <ol key={bi} className="list-decimal space-y-1 pl-5">
              {lines.map((l, li) => (
                <li key={li}>{inline(l.replace(/^\d+\.\s+/, ""), mentions, citations)}</li>
              ))}
            </ol>
          );
        }
        return (
          <div key={bi}>
            {lines.map((l, li) => (
              <Fragment key={li}>
                {li > 0 && <br />}
                {inline(l, mentions, citations)}
              </Fragment>
            ))}
          </div>
        );
      })}
    </div>
  );
}
