import { Fragment, type ReactNode } from "react";
import type { PeppyProduct, PeppySourceCard } from "@shared/peppy/types";
import {
  createCitationNumbering,
  hasCitationMarkers,
  resolveCitations,
  stripCitationMarkers,
  type CitationNumbering,
  type CitationSegment,
} from "@shared/peppy/citations";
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

export type InlineCitationSegment = CitationSegment<PeppySourceCard>;

export interface CitationContext {
  numbering: CitationNumbering;
  autoCite?: boolean;
}

/** Resolves citation markers into single-study, claim-specific citations. */
export function parseInlineCitations(
  text: string,
  sources?: readonly PeppySourceCard[],
  context?: CitationContext
): InlineCitationSegment[] {
  return resolveCitations(text, sources, context);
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


function withBold(text: string, m: Mentions | null, keyPrefix: string): ReactNode {
  if (!text.includes("**")) return withMentions(text, m, keyPrefix);
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
      <strong key={i} className="font-semibold text-gray-900">
        {withMentions(part.slice(2, -2), m, `${keyPrefix}-${i}`)}
      </strong>
    ) : (
      <Fragment key={i}>{withMentions(part, m, `${keyPrefix}-${i}`)}</Fragment>
    )
  );
}

/** Inline **bold** + numbered claim-specific research citations — plain text only (no HTML injection). */
export function inline(
  text: string,
  m: Mentions | null = null,
  sources?: readonly PeppySourceCard[],
  context?: CitationContext
): ReactNode[] {
  const wantsCitations = !!sources && sources.length > 0 && (hasCitationMarkers(text) || !!context?.autoCite);
  if (!wantsCitations) {
    return [<Fragment key="t">{withBold(stripCitationMarkers(text), m, "t")}</Fragment>];
  }
  const segments = parseInlineCitations(text, sources, context ?? { numbering: createCitationNumbering() });
  let boldOpen = false;
  // Keep a bold span intact when a citation lands inside it.
  const renderText = (text: string, key: string): ReactNode => {
    let body = boldOpen ? `**${text}` : text;
    boldOpen = (body.match(/\*\*/g)?.length ?? 0) % 2 === 1;
    if (boldOpen) body = body.replace(/\s*$/, s => `**${s}`);
    return <Fragment key={key}>{withBold(body, m, key)}</Fragment>;
  };
  // Browsers may break the line between a word and the inline citation that
  // follows it, even across a non-breaking space, which leaves "[1]" alone on
  // the next line. Group the preceding word and its citation(s) in an
  // inline-block so they move to the next line together. max-width keeps an
  // unusually long word from causing horizontal overflow.
  const nodes: ReactNode[] = [];
  for (let idx = 0; idx < segments.length; idx++) {
    const seg = segments[idx];
    if (seg.type === "citation") {
      nodes.push(
        <InlineCitation
          key={`cit-${idx}`}
          source={seg.source}
          claim={seg.claim}
          number={seg.number}
          citationKey={`${seg.number}-${idx}`}
        />
      );
      continue;
    }
    const next = segments[idx + 1];
    const tail = next?.type === "citation" && !/\n\s*$/.test(seg.text) ? seg.text.match(/^([\s\S]*?)(\S+\s*)$/) : null;
    if (!tail) {
      nodes.push(renderText(seg.text, String(idx)));
      continue;
    }
    if (tail[1]) nodes.push(renderText(tail[1], String(idx)));
    const group: ReactNode[] = [renderText(tail[2], `${idx}-tail`)];
    let j = idx + 1;
    while (j < segments.length && segments[j].type === "citation") {
      const c = segments[j];
      if (c.type === "citation") {
        group.push(
          <InlineCitation
            key={`cit-${j}`}
            source={c.source}
            claim={c.claim}
            number={c.number}
            citationKey={`${c.number}-${j}`}
          />
        );
      }
      j++;
    }
    nodes.push(
      <span key={`keep-${idx}`} className="inline-block max-w-full align-baseline" data-citation-keep="">
        {group}
      </span>
    );
    idx = j - 1;
  }
  return nodes;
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
  const context: CitationContext = { numbering: createCitationNumbering() };
  const blocks = text.split(/\n{2,}/).map(b => b.trim()).filter(Boolean);
  return (
    <div className={`space-y-2 ${className}`}>
      {blocks.map((block, bi) => {
        const lines = block.split("\n").map(l => l.trim()).filter(Boolean);
        if (lines.every(l => /^[-•*]\s+/.test(l))) {
          return (
            <ul key={bi} className="list-disc space-y-1 pl-5 marker:text-orange-400">
              {lines.map((l, li) => (
                <li key={li}>{inline(l.replace(/^[-•*]\s+/, ""), mentions, citations, context)}</li>
              ))}
            </ul>
          );
        }
        if (lines.every(l => /^\d+\.\s+/.test(l))) {
          return (
            <ol key={bi} className="list-decimal space-y-1 pl-5">
              {lines.map((l, li) => (
                <li key={li}>{inline(l.replace(/^\d+\.\s+/, ""), mentions, citations, context)}</li>
              ))}
            </ol>
          );
        }
        return (
          <div key={bi}>
            {lines.map((l, li) => (
              <Fragment key={li}>
                {li > 0 && <br />}
                {inline(l, mentions, citations, context)}
              </Fragment>
            ))}
          </div>
        );
      })}
    </div>
  );
}
