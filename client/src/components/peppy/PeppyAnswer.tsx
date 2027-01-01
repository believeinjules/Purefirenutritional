import { useState } from "react";
import { Link } from "wouter";
import type { PeppyResponse } from "@shared/peppy/types";
import { CONSULT_LINE, HEALTH_FOOTER, SYMPTOM_FOOTER, withoutGenericDoctorLines } from "@shared/peppy/product-notes";
import { AlertTriangle, CalendarDays, FileText, Leaf, Pill, Sparkles, Stethoscope, Sun } from "lucide-react";
import PepitaAccordions from "./PepitaAccordions";
import PepitaProtocol, { KindLabel } from "./PepitaProtocol";
import { inline, buildMentions } from "./RichText";
import SafetyCallout from "./SafetyCallout";
import StudyCitation from "./StudyCitation";
import PepitaProductCard from "./PepitaProductCard";
import { EVIDENCE_CATEGORY, answerProducts, relevantProduct } from "@/lib/pepitaPreview";
import { asksForRecommendation } from "@shared/peppy/communication";
import { discloseAnswer, questionDepth } from "@shared/peppy/disclosure";
import { RELATED_NOTE_SEPARATOR, RELATED_QUESTION_MARKER } from "@shared/peppy/related-topics";
import { createCitationNumbering, hasCitationMarkers, stripCitationMarkers } from "@shared/peppy/citations";

interface Props {
  answer: PeppyResponse;
  /** The shopper's question this answers (decides whether a product card helps). */
  question?: string;
  onAsk: (question: string) => void;
  disabled?: boolean;
  headingId: string;
  /** Offered only after a medically relevant question (opens Questions for my doctor). */
  onDoctorQuestions?: () => void;
  /** Tapping a follow-up question puts it in the input so the shopper can answer it. */
  onAnswerFollowUp?: (question: string) => void;
}

/** Drops dosing directions the facts block above the answer already shows. */
function withoutRepeatedDose(text: string, dose: string | undefined): string {
  if (!dose || dose.length < 12) return text;
  const core = dose.trim().replace(/[.]+$/, "");
  if (!text.includes(core)) return text;
  const rest = text
    .replace(/^Past manufacturer recommendations for .+? have included: "[^"]*" \([^)]*\)\s*/, "")
    .replace(new RegExp(`^The manufacturer's directions for [^:]+: ${core.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[.]*\\s*`), "");
  return rest.trim() || text;
}

/** Inline research links under the answer (hover/tap for the lay summary). */
const MAX_RESEARCH_LINKS = 2;

/**
 * One Pepita answer: the conversational answer first, then up to 3 separate product cards,
 * the deeper science and source list in one collapsed "Explore the science" section,
 * and 1–2 follow-up questions as chips.
 */
export default function PeppyAnswer({ answer, question, onAsk, disabled, headingId, onDoctorQuestions, onAnswerFollowUp }: Props) {
  const [showAllSources, setShowAllSources] = useState(false);
  const urgent = answer.mode === "urgent";
  // A multi-turn related-question note is appended after RELATED_NOTE_SEPARATOR; show it in full
  // under the answer.
  const noteAt =
    !urgent && answer.summary.includes(RELATED_QUESTION_MARKER)
      ? answer.summary.lastIndexOf(RELATED_NOTE_SEPARATOR)
      : -1;
  const relatedNote = noteAt >= 0 ? answer.summary.slice(noteAt + RELATED_NOTE_SEPARATOR.length).trim() : "";
  const mainSummary = noteAt >= 0 ? answer.summary.slice(0, noteAt) : answer.summary;
  const depth = urgent || answer.dosingFacts || answer.layout ? "complete" : (answer.depth ?? (question ? questionDepth(question) : "standard"));
  const prose = withoutRepeatedDose(withoutGenericDoctorLines(mainSummary), answer.dosingFacts?.dose);
  const disclosed = discloseAnswer(prose, depth);
  const cards = urgent ? [] : answerProducts(answer.products, question);
  const mentions = buildMentions(cards.map(c => c.product));
  // 0–2 contextual questions; no generic chips.
  const followUps = urgent ? [] : answer.followUps.slice(0, 2);
  const learnMore = urgent ? [] : [...(disclosed.overflow ? [{ body: disclosed.overflow }] : []), ...(answer.learnMore ?? [])];
  // Offer "Explore the science" only when it adds something beyond the answer itself.
  const soleStudyCited = answer.research.length === 1 && hasCitationMarkers(answer.summary);
  const hasLearnMore = learnMore.length > 0 || (answer.research.length > 0 && !soleStudyCited);
  const recommending = (answer.productIntent ?? (question && asksForRecommendation(question) ? "recommendation" : "discovery")) === "recommendation";
  const cardsLabel = recommending ? "Recommended products" : "Related products";
  const onlyNamedProduct = cards.length === 1 && relevantProduct(cards, question) !== null;
  const research = answer.research.slice(0, MAX_RESEARCH_LINKS);
  const medicalFirst = !!answer.safety && answer.safety.level !== "info";
  const medicalCaution = urgent || medicalFirst || answer.layout === "symptom";
  const facts = answer.dosingFacts;
  const protocols = urgent ? [] : (answer.protocols ?? []);
  const layout = urgent ? undefined : answer.layout;
  const accordions = urgent ? [] : (answer.accordions ?? []);
  const curated = !!layout; // mockup layouts: References live in the accordions, no "Learn more"
  // One numbering for the whole answer. Answers written without markers (deterministic fallbacks)
  // get citations only where a statement is directly supported by one of their studies.
  const hasMarkers = [answer.summary, ...learnMore.map(s => s.body)].some(hasCitationMarkers);
  const citationContext = {
    numbering: createCitationNumbering(),
    autoCite: !hasMarkers && !urgent && !curated,
  };
  const answerBody = disclosed.visible.map((para, i) => (
    <p key={i}>{inline(para, mentions, answer.research, citationContext)}</p>
  ));
  // Curated fallback science may be uncited even when the summary carries markers.
  const scienceContext = answer.mode === "fallback" && !urgent && !curated ? { ...citationContext, autoCite: true } : citationContext;
  const learnMoreRendered = learnMore.map(sec => {
    const ctx = hasCitationMarkers(sec.body) ? citationContext : scienceContext;
    const lines = sec.body.split("\n").map(l => l.trim()).filter(Boolean);
    if (lines.length > 1 && lines.every(l => /^[-•*]\s+/.test(l)))
      return (
        <ul className="list-disc space-y-1 pl-5">
          {lines.map((l, i) => <li key={i}>{inline(l.replace(/^[-•*]\s+/, ""), null, answer.research, ctx)}</li>)}
        </ul>
      );
    return <p>{inline(lines.map(l => l.replace(/^[-•*]\s+/, "")).join(" "), null, answer.research, ctx)}</p>;
  });
  const listedSources = citationContext.numbering.ordered(answer.research);

  return (
    <article className="space-y-3 text-[15px] leading-relaxed text-gray-800" aria-labelledby={headingId} data-testid="pepita-answer">
      <h2 id={headingId} className="sr-only">
        Pepita's answer
      </h2>
      {answer.aiUnavailable && !urgent && (
        <p className="rounded-lg bg-stone-50 px-3 py-2 text-xs leading-snug text-stone-600 ring-1 ring-stone-200" role="note" data-testid="pepita-fallback-notice">
          Pepita's live AI is temporarily unavailable. This is a general answer from our curated product and research library, not a personalized AI response.
        </p>
      )}
      {medicalCaution && !answer.bioregulatorSafety && (
        <p className="font-medium text-gray-900" data-testid="pepita-consult-line">{CONSULT_LINE}</p>
      )}
      {answer.safety && medicalFirst && layout !== "symptom" && <SafetyCallout notice={answer.safety} />}

      {facts && (
        <dl className="space-y-3 rounded-2xl bg-orange-50 px-4 py-3.5 text-[15px] ring-1 ring-orange-100" data-testid="pepita-dosing-facts" aria-label={`How to take ${facts.product}`}>
          {([
            ["Dose", facts.dose, Pill],
            ["Timing", facts.timing, Sun],
            ["Course length", facts.course, CalendarDays],
            ["Source", facts.source, FileText],
          ] as const).filter(([, v]) => !!v).map(([k, v, Icon]) => (
            <div key={k} className="flex items-start gap-2">
              <Icon className="mt-0.5 h-5 w-5 shrink-0 text-gray-800" aria-hidden="true" />
              <div className="min-w-0"><dt className="inline font-semibold text-gray-900">{k}: </dt><dd className="inline">{v}</dd></div>
            </div>
          ))}
        </dl>
      )}

      <div className="space-y-2 text-gray-900" data-testid="pepita-answer-text">
        {answerBody}
      </div>

      {!urgent && answer.bioregulatorSafety && (
        <div className="space-y-1 rounded-2xl bg-stone-50 px-4 py-3 text-sm text-gray-800 ring-1 ring-stone-200" data-testid="pepita-bioregulator-safety">
          {answer.bioregulatorSafety.contraindications.map(line => <p key={line}>{line}</p>)}
          <p>{answer.bioregulatorSafety.consultation}</p>
        </div>
      )}

      {!urgent && answer.regulatoryDocumentNotes?.map((doc, i) => (
        <section key={i} className="space-y-1 text-sm text-gray-800" data-testid="pepita-regulatory-document">
          <h3 className="font-semibold text-gray-900">{doc.heading}</h3>
          {doc.body.split("\n\n").map((p, j) => <p key={j}>{p}</p>)}
        </section>
      ))}

      {!urgent && answer.goalChoices && answer.goalChoices.length > 0 && (
        <div className="flex flex-wrap gap-2" data-testid="pepita-goal-choices" role="group" aria-label="Wellness goals">
          {answer.goalChoices.map(g => (
            <button
              key={g.label}
              type="button"
              disabled={disabled}
              onClick={() => onAsk(g.question)}
              className="min-h-[44px] rounded-full border border-orange-200 bg-orange-50 px-3 py-1.5 text-left text-xs text-gray-800 transition-colors hover:border-orange-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 disabled:opacity-50"
            >
              {g.label}
            </button>
          ))}
        </div>
      )}

      {protocols.map(pr => <PepitaProtocol key={pr.id} protocol={pr} />)}

      {cards.length > 0 && layout === "symptom" && (
        <section className="rounded-2xl border border-orange-100 bg-orange-50/40 p-2.5" aria-label={cardsLabel}>
          <p className="mb-2 flex items-center gap-2 px-1 font-semibold text-orange-600" data-testid="pepita-helpful-heading">
            <Sparkles className="h-4 w-4" aria-hidden="true" /> {cardsLabel}
          </p>
          <ul className="space-y-2" data-testid="pepita-product-cards" aria-label={cardsLabel}>
            {cards.map(c => (
              <li key={c.product.id} className="min-w-0">
                <PepitaProductCard suggestion={c} numbering={citationContext.numbering} variant="row" />
              </li>
            ))}
          </ul>
        </section>
      )}

      {cards.length > 0 && layout !== "symptom" && (
        <div>
          {!facts && !layout && !onlyNamedProduct && (
            <p className="mb-1.5 text-sm font-semibold text-gray-900" data-testid="pepita-products-heading">{cardsLabel}</p>
          )}
          <ul className="space-y-1.5" data-testid="pepita-product-cards" aria-label={cardsLabel}>
            {cards.map(c => (
              <li key={c.product.id} className="min-w-0">
                <PepitaProductCard suggestion={c} numbering={citationContext.numbering} variant={layout === "dosing" && cards.length === 1 ? "hero" : "card"} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {!urgent && answer.discoveryLink && answer.discoveryLink.href.startsWith("/") && !answer.discoveryLink.href.startsWith("//") && (
        <p className="text-sm" data-testid="pepita-discovery-link">
          <Link href={answer.discoveryLink.href} className="font-medium text-[#7B1E2B] underline underline-offset-2 hover:no-underline">
            {answer.discoveryLink.label}
            {!answer.goalChoices?.length && <span aria-hidden="true"> →</span>}
          </Link>
        </p>
      )}

      {answer.supportive && answer.supportive.length > 0 && (
        <section className="rounded-2xl bg-orange-50/60 px-4 py-3 text-sm ring-1 ring-orange-100" data-testid="pepita-supportive">
          <p className="mb-1.5 flex items-center gap-2 font-semibold text-gray-900">
            <Leaf className="h-4 w-4 text-green-700" aria-hidden="true" /> Other supportive approaches
          </p>
          <ul className="list-disc space-y-0.5 pl-5 text-gray-700">
            {answer.supportive.map(x => <li key={x}>{x}</li>)}
          </ul>
        </section>
      )}

      {curated && (accordions.length > 0 || research.length > 0) && <PepitaAccordions items={accordions} research={research} />}

      {!curated && hasLearnMore && (
        <details className="group rounded-xl border border-gray-200 bg-gray-50 px-3 py-1 text-sm text-gray-700" data-testid="pepita-learn-more">
          <summary className="flex min-h-[44px] cursor-pointer select-none items-center font-medium text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400">
            Explore the science
          </summary>
          <div className="mb-2 space-y-3">
            {learnMore.map((sec, i) => (
              <div key={i}>
                {sec.heading && <p className="font-medium text-gray-900">{sec.heading}</p>}
                {learnMoreRendered[i]}
              </div>
            ))}
            {answer.research.length > 0 && (
              <div>
                <p className="flex items-center gap-2 font-medium text-gray-900">What the studies investigated <KindLabel kind="research" /></p>
                <ul className="mt-1 space-y-1.5">
                  {answer.research.map(s => (
                    <li key={s.id}>
                      <span className="mr-1 rounded bg-white px-1.5 py-0.5 text-[11px] font-medium text-orange-800 ring-1 ring-orange-200">
                        {EVIDENCE_CATEGORY[s.studyType] ?? EVIDENCE_CATEGORY.other}
                      </span>
                      {s.finding}{" "}
                      <a href={s.url} target="_blank" rel="noopener noreferrer" className="font-medium text-orange-700 underline underline-offset-2">
                        Read it<span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    </li>
                  ))}
                </ul>
                {answer.evidenceNote && !learnMore.some(sec => sec.body.includes(answer.evidenceNote ?? "")) && <p className="mt-1.5 text-xs text-gray-500">{answer.evidenceNote}</p>}
              </div>
            )}
            {answer.research.length > 0 && (
              <div className="text-sm" data-testid="pepita-research-links">
                <button
                  type="button"
                  aria-expanded={showAllSources}
                  data-testid="pepita-toggle-sources"
                  onClick={() => setShowAllSources(v => !v)}
                  className="inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-[#7B1E2B] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
                >
                  {showAllSources
                    ? "Hide cited sources"
                    : `View ${answer.research.length} cited source${answer.research.length === 1 ? "" : "s"}`}
                </button>
                {showAllSources && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 pb-1" data-testid="pepita-sources-list">
                    {listedSources.map((s, i) => (
                      <StudyCitation key={s.id} source={s} n={i + 1} />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </details>
      )}

      {relatedNote && (
        <p className="rounded-xl border border-orange-100 bg-orange-50/40 px-3 py-2 text-sm text-gray-800" data-testid="pepita-related-note">
          {stripCitationMarkers(relatedNote)}
        </p>
      )}

      {(followUps.length > 0 || onDoctorQuestions) && (
        <div className="flex flex-wrap gap-2" data-testid="pepita-follow-ups">
          {followUps.map(q => (
            <button
              key={q}
              type="button"
              disabled={disabled}
              onClick={() => (onAnswerFollowUp ? onAnswerFollowUp(q) : onAsk(q))}
              className="min-h-[44px] rounded-full border border-orange-200 bg-orange-50 px-3 py-1.5 text-left text-xs text-gray-800 transition-colors hover:border-orange-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 disabled:opacity-50"
            >
              {q}
            </button>
          ))}
          {onDoctorQuestions && (
            <button
              type="button"
              disabled={disabled}
              onClick={onDoctorQuestions}
              data-testid="pepita-offer-doctor-questions"
              className="min-h-[44px] rounded-full border border-orange-200 bg-white px-3 py-1.5 text-left text-xs font-medium text-orange-800 transition-colors hover:border-orange-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 disabled:opacity-50"
            >
              Make a list of questions for my doctor
            </button>
          )}
        </div>
      )}

      {medicalCaution && (layout === "symptom" ? (
        <aside
          className="flex items-start gap-3 rounded-2xl bg-pink-50 px-4 py-3 text-xs leading-snug text-gray-700 ring-1 ring-pink-100"
          data-testid="pepita-health-footer"
          data-variant="symptom"
        >
          <Stethoscope className="mt-px h-5 w-5 shrink-0 text-pink-700" aria-hidden="true" />
          <span>{SYMPTOM_FOOTER}</span>
        </aside>
      ) : (
        <aside
          className="flex items-start gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-xs leading-snug text-gray-700 ring-1 ring-amber-100"
          data-testid="pepita-health-footer"
        >
          <AlertTriangle className="mt-px h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
          <span>{answer.bioregulatorSafety ? "Educational, not medical advice." : HEALTH_FOOTER}</span>
        </aside>
      ))}
    </article>
  );
}
