import PepitaAvatar from "@/components/peppy/PepitaAvatar";
import { Link, useSearch } from "wouter";
import PageSeo from "@/components/seo/PageSeo";
import { requirePageHead } from "@/lib/seo/publicHeads";
import {
  useState,
  useRef,
  useEffect,
  useId,
  useCallback,
  type FormEvent,
} from "react";
import {
  Send,
  AlertTriangle,
  ClipboardList,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import { getProductById, products as catalogProducts } from "@/data/products";
import { useCompare } from "@/contexts/CompareContext";
import { BRAIN_PILOT_COMPARE_IDS, extractComparePriority } from "@shared/compare";
import { trackCompareEvent } from "@/lib/compareAnalytics";
import CompareProductPicker from "@/components/compare/CompareProductPicker";
import type { ProtocolGoal, ProtocolSex } from "@/data/protocols";
import {
  GOAL_TEXT,
  doctorQuestionsMessageFor,
  isMedicallyRelevant,
  parsePeppyParams,
  peppyPrefill,
  peppySchedule,
} from "@/lib/peppyContext";
import { askPeppy } from "@/lib/peppyClient";
import { extractProfile } from "@shared/peppy/profile";
import PeppyAnswer from "@/components/peppy/PeppyAnswer";
import RichText from "@/components/peppy/RichText";
import {
  PEPPY_LIMITS,
  type PeppyHistoryTurn,
  type PeppyProfile,
  type PeppyResponse,
} from "@shared/peppy/types";

/** Bump the suffix if the modal wording ever changes, so everyone sees it again. */
const DISCLAIMER_KEY = "pf-peppy-disclaimer-v2";
/** One-line disclaimer at the top of every Pepita chat window (Julia, 2026-11-12). */
const PEPITA_DISCLAIMER_LINE =
  "Not medical advice. Nothing here is meant to be taken as a treatment claim.";

/** Copies the doctor questions as plain text. */
function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      data-testid="pepita-copy-doctor-questions"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => setCopied(true), () => setCopied(false));
      }}
      className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-white px-3 py-1.5 text-xs text-gray-700 hover:border-orange-400 hover:bg-orange-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
    >
      <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
      {copied ? "Copied" : "Copy questions"}
    </button>
  );
}

type ChatMessage =
  | { id: string; role: "user"; text: string }
  | { id: string; role: "assistant"; kind: "answer"; answer: PeppyResponse }
  | { id: string; role: "assistant"; kind: "text"; text: string; doctorQuestions?: boolean };

const QUICK_QUESTIONS = [
  "Joint & connective tissue support?",
  "Preventive vs restorative protocols?",
  "Cytogens vs Cytomaxes?",
  "Which peptides support sleep?",
  "What does peptide research show?",
];

/** Plain-text version of an answer for the conversation history sent to the server. */
function historyText(m: ChatMessage): string {
  if (m.role === "user" || m.kind === "text") return m.text;
  const a = m.answer;
  return [
    a.summary,
    ...(a.products.length ? [`Products shown: ${a.products.map(p => p.product.name).join(", ")}`] : []),
    ...(a.followUps.length ? [`Pepita asked: ${a.followUps.join(" ")}`] : []),
    ...a.sections.map(s => `${s.heading ? `${s.heading}: ` : ""}${s.body}`),
  ]
    .join("\n")
    .slice(0, PEPPY_LIMITS.maxHistoryChars);
}

let messageSeq = 0;
const nextId = () => `m${++messageSeq}`;

export default function AIAssistant() {
  const [showDisclaimer, setShowDisclaimer] = useState(false);
  const {
    items: compareItems,
    productIds: compareIds,
    setSelection: setCompareSelection,
    openCompare,
    setConversationContext,
    registerChatContinuation,
  } = useCompare();
  const [comparePickerOpen, setComparePickerOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  // Fallback memory: goal, duration, age, activity and area the customer has told Pepita.
  const [profile, setProfile] = useState<PeppyProfile>({});
  const messageRefs = useRef(new Map<string, HTMLDivElement>());
  const baseId = useId();

  // First-visit disclaimer (localStorage is read after mount so prerendered HTML matches).
  useEffect(() => {
    try {
      if (window.localStorage.getItem(DISCLAIMER_KEY) !== "accepted")
        setShowDisclaimer(true);
    } catch {
      setShowDisclaimer(true);
    }
  }, []);
  const acceptDisclaimer = () => {
    try {
      window.localStorage.setItem(DISCLAIMER_KEY, "accepted");
    } catch {
      // Private mode: the notice simply shows again next visit.
    }
    setShowDisclaimer(false);
  };

  // Mobile: keep chat content clear of the sticky site header and the sticky composer. The real
  // heights are measured (they change with safe-area insets and text size) and exposed as
  // scroll-padding, so scrollIntoView / focus / anchor jumps never land under either bar.
  useEffect(() => {
    const nav = document.querySelector("nav");
    const composer = document.querySelector<HTMLElement>("[data-testid=pepita-composer]");
    const root = document.documentElement;
    const apply = () => {
      const top = (nav?.getBoundingClientRect().height ?? 64) + 8;
      const bottom = (composer?.getBoundingClientRect().height ?? 72) + 8;
      root.style.setProperty("--pf-nav-h", `${top}px`);
      root.style.scrollPaddingTop = `${top}px`;
      root.style.scrollPaddingBottom = `${bottom}px`;
    };
    apply();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(apply) : null;
    if (nav) ro?.observe(nav);
    if (composer) ro?.observe(composer);
    window.addEventListener("resize", apply);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", apply);
      root.style.scrollPaddingTop = "";
      root.style.scrollPaddingBottom = "";
    };
  }, []);

  // Bring the newest message's top into view (long answers are read top-down).
  const lastId = messages[messages.length - 1]?.id;
  useEffect(() => {
    if (!lastId) return;
    messageRefs.current
      .get(lastId)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [lastId]);

  // Hand-off from a product page: /ai-assistant?product=&goal=&sex=
  const search = useSearch();
  const params = parsePeppyParams(search, id => !!getProductById(id));
  const contextProduct = params.productId
    ? getProductById(params.productId)
    : undefined;
  const [goal, setGoal] = useState<ProtocolGoal | undefined>(params.goal);
  const [sex, setSex] = useState<ProtocolSex | undefined>(params.sex);
  useEffect(() => {
    setGoal(params.goal);
    setSex(params.sex);
    if (contextProduct)
      setInput(peppyPrefill(contextProduct.name, params.goal));
    else if (params.question) setInput(params.question);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);
  const schedule = contextProduct
    ? peppySchedule(contextProduct.id, goal, sex)
    : null;

  const askDoctorQuestions = () => {
    setMessages(prev => [
      ...prev,
      { id: nextId(), role: "user", text: "Questions for my doctor" },
      {
        id: nextId(),
        role: "assistant",
        kind: "text",
        doctorQuestions: true,
        text: doctorQuestionsMessageFor(
          messages.filter(m => m.role === "user").map(m => m.text),
          Array.from(new Set([
            ...(contextProduct ? [contextProduct.name] : []),
            // Products the user named themselves.
            ...catalogProducts
              .map(p => p.name)
              .filter(n => messages.some(m => m.role === "user" && m.text.toLowerCase().includes(n.toLowerCase()))),
          ])),
        ),
      },
    ]);
  };

  const send = useCallback(
    async (preset?: string, compareProductIds?: string[]) => {
      const text = (preset ?? input)
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, PEPPY_LIMITS.maxMessageChars);
      if (!text || isLoading) return;
      const history: PeppyHistoryTurn[] = messages
        .slice(-PEPPY_LIMITS.maxHistoryTurns)
        .map(m => ({ role: m.role, content: historyText(m) }));
      const nextProfile = extractProfile(text, profile);
      setProfile(nextProfile);
      const detectedPriority = extractComparePriority(text);
      const discussedIds = catalogProducts
        .filter(p => text.toLowerCase().includes(p.name.toLowerCase()))
        .map(p => p.id);
      setConversationContext({
        lastQuestion: text,
        ...(detectedPriority ? { priority: detectedPriority } : {}),
        ...(discussedIds.length > 0 ? { discussedProductIds: discussedIds } : {}),
      });
      setMessages(prev => [...prev, { id: nextId(), role: "user", text }]);
      setInput("");
      setIsLoading(true);
      const answer = await askPeppy({
        message: text,
        history,
        productId: contextProduct?.id,
        profile: nextProfile,
        ...(compareProductIds && compareProductIds.length >= 2 ? { compareProductIds } : {}),
      });
      setMessages(prev => [
        ...prev,
        { id: nextId(), role: "assistant", kind: "answer", answer },
      ]);
      setIsLoading(false);
      document
        .getElementById(`${baseId}-input`)
        ?.focus({ preventScroll: true });
    },
    [input, isLoading, messages, contextProduct?.id, baseId, profile, setConversationContext]
  );

  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => {
    registerChatContinuation((question, productIds) => {
      void sendRef.current(question, productIds);
    });
    return () => registerChatContinuation(null);
  }, [registerChatContinuation]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void send();
  };

  return (
    <div className="min-h-screen flex flex-col">
      <PageSeo
        title={requirePageHead("/ai-assistant").title}
        description={requirePageHead("/ai-assistant").description}
        path="/ai-assistant"
        type="website"
      />
      <Navigation />

      {/* Disclaimer Modal — shown on first visit; reopen from the footer link */}
      <Dialog open={showDisclaimer} onOpenChange={setShowDisclaimer}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-orange-600">
              <AlertTriangle className="w-6 h-6" />
              Important Medical Disclaimer
            </DialogTitle>
          </DialogHeader>
          <DialogDescription className="text-gray-700 space-y-4">
            <p>
              <strong>
                Pepita AI Concierge is for informational purposes only. It is not
                medical advice, and nothing it says is meant to be taken as a
                treatment claim.
              </strong>
            </p>
            <p>
              The information provided by Pepita AI Concierge is not intended to
              be a substitute for professional medical advice, diagnosis, or
              treatment. Always seek the advice of your physician or other
              qualified health provider with any questions you may have
              regarding a medical condition.
            </p>
            <p>
              Never disregard professional medical advice or delay in seeking it
              because of something you have read or received from this AI
              assistant.
            </p>
            <p>
              These products are dietary supplements and are not intended to
              diagnose, treat, cure, or prevent any disease. Individual results
              may vary.
            </p>
          </DialogDescription>
          <DialogFooter>
            <Button
              onClick={acceptDisclaimer}
              className="w-full bg-brand-gradient"
            >
              I Understand and Agree
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <main className="flex-1 bg-gray-50">
        <div className="max-w-4xl mx-auto px-4 py-5 sm:py-8">
          {/* Header */}
          <div className="text-center mb-4 sm:mb-8">
            <div className="inline-flex items-center gap-2 bg-brand-gradient text-white pl-1.5 pr-6 py-1.5 rounded-full mb-4">
              <PepitaAvatar size={96} className="ring-2 ring-white/70 max-sm:!h-20 max-sm:!w-20" />
              <span className="font-semibold" data-testid="pepita-ai-label">Pepita AI Concierge</span>
            </div>
            <h1 className="text-3xl font-bold mb-2">
              Pepita AI Concierge
            </h1>
            <p className="text-gray-600">
              Curious about peptides, longevity, or how your body works? Ask Pepita AI Concierge. She’ll help you explore the science, understand your options, and find what’s relevant to you.
            </p>
          </div>


          {/* Optional Compare with Pepita entry point (compact visual editorial module; chat stays primary) */}
          {(() => {
            const previewIds =
              compareIds.length >= 2 ? compareIds : [...BRAIN_PILOT_COMPARE_IDS];
            const previewProducts = previewIds
              .map(id => getProductById(id))
              .filter((p): p is NonNullable<ReturnType<typeof getProductById>> => Boolean(p));
            return (
              <Card
                className="mb-4 border-[#7B1E2B]/15 bg-[#FAF7F2]/90 shadow-xs"
                data-testid="pepita-compare-entry"
              >
                <CardContent className="p-4 sm:px-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div className="flex shrink-0 -space-x-2" aria-hidden="true">
                        {previewProducts.map(p => (
                          <img
                            key={p.id}
                            src={p.image}
                            alt=""
                            className="h-11 w-11 rounded-xl border border-stone-200 bg-white object-contain p-1 shadow-xs"
                          />
                        ))}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#7B1E2B]">
                          Compare with Pepita
                        </p>
                        <p className="truncate font-serif text-sm font-bold text-stone-900 sm:text-base">
                          {previewProducts.map(p => p.name).join(" · ")}
                        </p>
                        <p className="text-xs text-stone-600">
                          Side-by-side verified composition, research status &amp; live pricing.
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        data-testid="pepita-compare-formulations-btn"
                        onClick={() => {
                          if (compareIds.length < 2) {
                            setCompareSelection(
                              BRAIN_PILOT_COMPARE_IDS.map(productId => ({ productId }))
                            );
                          }
                          trackCompareEvent({ name: "pepita_mode_open", mode: "compare" });
                          openCompare("ai-assistant-visual-module");
                        }}
                        className="min-h-[38px] rounded-full bg-brand-gradient px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B] focus-visible:ring-offset-2"
                      >
                        Compare Formulations
                      </button>
                      <button
                        type="button"
                        data-testid="pepita-choose-products-btn"
                        onClick={() => setComparePickerOpen(true)}
                        className="min-h-[38px] rounded-full border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:border-[#7B1E2B]/50 hover:text-[#7B1E2B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7B1E2B]"
                      >
                        Choose Different Products
                      </button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })()}

          <CompareProductPicker
            open={comparePickerOpen}
            onClose={() => setComparePickerOpen(false)}
            onLaunchCompare={() => {
              trackCompareEvent({ name: "pepita_mode_open", mode: "compare" });
              openCompare("ai-assistant-picker");
            }}
          />

          {/* Product context from the product page */}
          {contextProduct && (
            <Card className="mb-4" data-testid="peppy-product-context">
              <CardContent className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-gray-700">
                    Asking about{" "}
                    <Link
                      href={`/products/${contextProduct.id}`}
                      className="font-semibold text-gray-900 hover:underline"
                    >
                      {contextProduct.name}
                    </Link>
                  </p>
                  <div
                    className="flex flex-wrap gap-1.5"
                    role="group"
                    aria-label="Goal"
                  >
                    {(["preventive", "restorative"] as const).map(g => (
                      <button
                        key={g}
                        type="button"
                        aria-pressed={goal === g}
                        onClick={() => {
                          setGoal(g);
                          setInput(peppyPrefill(contextProduct.name, g));
                        }}
                        className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                          goal === g
                            ? "border-gray-900 bg-gray-900 text-white"
                            : "border-gray-200 text-gray-600 hover:border-gray-400"
                        }`}
                      >
                        {GOAL_TEXT[g].charAt(0).toUpperCase() +
                          GOAL_TEXT[g].slice(1)}
                      </button>
                    ))}
                  </div>
                </div>
                {schedule && (
                  <div className="rounded-lg bg-gray-50 p-3 text-sm">
                    {schedule.sexSpecific && (
                      <div
                        className="mb-2 flex gap-1.5"
                        role="group"
                        aria-label="Schedule for"
                      >
                        {(["women", "men"] as const).map(s => (
                          <button
                            key={s}
                            type="button"
                            aria-pressed={(sex ?? "women") === s}
                            onClick={() => setSex(s)}
                            className={`rounded-full px-3 py-0.5 text-xs ${(sex ?? "women") === s ? "bg-orange-50 text-orange-800" : "text-gray-500"}`}
                          >
                            {s === "women" ? "Women's" : "Men's"}
                          </button>
                        ))}
                      </div>
                    )}
                    <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">
                      Manufacturer protocol
                    </p>
                    <dl className="space-y-1">
                      {schedule.rows.map(r => (
                        <div
                          key={r.label}
                          className="flex justify-between gap-4"
                        >
                          <dt className="text-gray-500">{r.label}</dt>
                          <dd className="text-gray-900 text-right">
                            {r.value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                    {schedule.note && (
                      <p className="mt-2 text-xs text-gray-500">
                        {schedule.note}
                      </p>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Chat */}
          <Card className="mb-4">
            <CardContent className="p-0">
              <p
                className="border-b px-4 py-2 text-center text-xs text-gray-500 sm:px-5"
                data-testid="pepita-top-disclaimer"
              >
                {PEPITA_DISCLAIMER_LINE}
              </p>
              <div
                className="space-y-5 p-4 sm:p-5"
                role="log"
                aria-live="polite"
                aria-relevant="additions"
                aria-label="Conversation with Pepita"
                data-testid="peppy-log"
              >
                {messages.length === 0 && (
                  <div className="text-center text-gray-500 py-1">
                    <PepitaAvatar size={80} className="mx-auto mb-2 block max-sm:!h-16 max-sm:!w-16" />
                    <p className="text-gray-700">
                      Hi, I'm Pepita AI Concierge! What would you like to explore today?
                    </p>
                    <div className="mt-3 flex flex-wrap justify-center gap-2">
                      {QUICK_QUESTIONS.map(q => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => void send(q)}
                          data-testid="pepita-quick-question"
                          className="rounded-full border border-orange-200 bg-white px-3 py-1.5 text-xs text-gray-700 transition-colors hover:border-orange-400 hover:bg-orange-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {messages.map((m, mi) => (
                  <div
                    key={m.id}
                    ref={el => {
                      if (el) messageRefs.current.set(m.id, el);
                      else messageRefs.current.delete(m.id);
                    }}
                    className={`scroll-mt-2 flex gap-3 ${m.role === "user" ? "justify-end" : ""}`}
                    data-testid={
                      m.role === "user"
                        ? "peppy-user-message"
                        : "peppy-assistant-message"
                    }
                  >
                    {m.role === "assistant" && (
                      <PepitaAvatar size={28} className="mt-0.5 sm:h-8 sm:w-8" />
                    )}
                    {m.role === "user" ? (
                      <p className="max-w-[85%] rounded-2xl rounded-br-sm bg-orange-500 px-4 py-2 text-white [overflow-wrap:anywhere]">
                        <span className="sr-only">You: </span>
                        {m.text}
                      </p>
                    ) : (
                      <div className="min-w-0 flex-1 rounded-xl border bg-white p-4 shadow-sm">
                        <span className="sr-only">Pepita: </span>
                        {m.kind === "answer" ? (
                          <PeppyAnswer
                            answer={m.answer}
                            question={[...messages.slice(0, mi)].reverse().find(x => x.role === "user")?.text}
                            onAsk={q => void send(q)}
                            onAnswerFollowUp={() => {
                              const el = document.getElementById(`${baseId}-input`) as HTMLInputElement | HTMLTextAreaElement | null;
                              el?.focus();
                            }}
                            disabled={isLoading}
                            headingId={`${baseId}-${m.id}`}
                            onDoctorQuestions={
                              isMedicallyRelevant(
                                [...messages.slice(0, mi)].reverse().find(x => x.role === "user")?.text ?? ""
                              ) && !messages.slice(mi).some(x => x.role === "assistant" && x.kind === "text" && x.doctorQuestions)
                                ? askDoctorQuestions
                                : undefined
                            }
                          />
                        ) : (
                          <>
                            <RichText
                              text={m.text}
                              className="text-[15px] leading-relaxed text-gray-800"
                            />
                            {m.doctorQuestions && <CopyButton text={m.text} />}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ))}

                {isLoading && (
                  <div
                    className="flex items-center gap-2 text-sm text-gray-500"
                    role="status"
                  >
                    <Loader2
                      className="h-4 w-4 animate-spin text-orange-500"
                      aria-hidden="true"
                    />
                    Checking the research…
                  </div>
                )}
              </div>

              {/* Composer */}
              <div className="sticky bottom-0 z-10 rounded-b-xl border-t bg-white/95 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] backdrop-blur sm:p-4" data-testid="pepita-composer">
                <form onSubmit={onSubmit} className="flex gap-2">
                  <label htmlFor={`${baseId}-input`} className="sr-only">
                    Ask Pepita AI Concierge a question
                  </label>
                  <Input
                    id={`${baseId}-input`}
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    maxLength={PEPPY_LIMITS.maxMessageChars}
                    placeholder="Ask about a peptide, formulation, or research..."
                    className="h-11 flex-1 text-base sm:text-sm"
                    autoComplete="off"
                    enterKeyHint="send"
                    data-testid="peppy-input"
                  />
                  <Button
                    type="submit"
                    className="bg-brand-gradient h-11 w-11 flex-shrink-0 p-0"
                    disabled={!input.trim() || isLoading}
                    aria-label="Send"
                  >
                    <Send className="w-5 h-5" />
                  </Button>
                </form>
                {input.length > PEPPY_LIMITS.maxMessageChars - 150 && (
                  <p className="mt-2 text-xs text-gray-500" aria-live="polite">
                    {PEPPY_LIMITS.maxMessageChars - input.length} characters
                    left
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Disclaimer Footer */}
          <p className="text-xs text-gray-500 text-center">
            These statements have not been evaluated by the Food and Drug Administration. This product is not intended to diagnose, treat, cure, or prevent any disease.{" "}
            <button
              type="button"
              onClick={() => setShowDisclaimer(true)}
              className="inline-block py-1 underline underline-offset-2 hover:text-gray-700"
            >
              Full disclaimer
            </button>
          </p>
        </div>
      </main>

      <Footer />
    </div>
  );
}
