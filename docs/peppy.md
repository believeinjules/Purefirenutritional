# Pepita — the /ai-assistant research assistant

Pepita answers wellness and product questions research-first: a direct answer, what the
evidence does and doesn't show (linked sources with a one-line finding and limitation each),
safety notes, and — only when relevant and allowed — up to two related products.

## How a question is answered

```
browser (/ai-assistant) ──POST /api/peppy──▶ api/_lib/peppy/handler.ts
                                               │ rate limit · input caps · no PII logging
                                               ▼
                                      shared/peppy/respond.ts  answerPeppy()
   analyze()  ─ red flags → urgent answer (no PubMed, no LLM, no products)
              ─ guards: pregnancy · children · disease-treatment · stopping a medicine
              ─ intent · curated topic · named products · follow-up turns
   live PubMed (api/_lib/peppy/pubmed.ts, optional) ─ esearch → esummary + efetch, 2 s timeouts, 6 h cache
   composeFallback() ─ curated deterministic answer (always built)
   LLM (api/_lib/peppy/llm.ts, optional) ─ JSON answer → validateLlmAnswer()
       · citations must be ids we retrieved · products must be offered candidates
       · claim filter on prose and product copy · safety notices always deterministic
       · any failure → the curated answer
```

If `/api/peppy` is unreachable or rate-limited, the browser runs the same shared engine locally
with the code catalog (`client/src/lib/peppyClient.ts`), so the page never shows an error.

## Environment variables (all optional)

| Variable | Purpose |
|---|---|
| `PEPPY_LLM_PROVIDER` | `openai`, `xai`, `gemini`, or `none`. Default: the first provider whose key is set. |
| `OPENAI_API_KEY` | OpenAI key (platform.openai.com → API keys). Default model `gpt-6.1-terra` (OpenAI's replacement for `gpt-5-mini`, retired 2026-12-11). |
| `XAI_API_KEY` | xAI key (console.x.ai). Default model `grok-4.7`. |
| `GEMINI_API_KEY` | Google AI Studio key (aistudio.google.com/apikey). Default model `gemini-flash-latest`. |
| `PEPPY_MODEL` | Override the model id for the chosen provider. |
| `PEPPY_LLM_TIMEOUT_MS` | LLM timeout, 2000–25000 (default 15000). |
| `PEPPY_ROUTINE_ROUTING` | Routine questions use `PEPPY_ROUTINE_MODEL` on OpenAI by default. `off` sends every AI answer to `PEPPY_MODEL`. |
| `PEPPY_ROUTINE_MODEL` | Routine model (default `gpt-6-luna`). |
| `PEPPY_MONTHLY_BUDGET_USD` | Production monthly AI limit (default 10). |
| `PEPPY_DAILY_BUDGET_USD` | Production daily AI limit (default 20% of the monthly limit). |
| `PEPPY_NONPROD_MONTHLY_BUDGET_USD` | Monthly AI limit for preview and for development, each (default 1). |
| `PEPPY_CLIENT_DAILY_AI_LIMIT` | Paid AI calls per client per day (default 30). |
| `PEPPY_ALERT_EMAIL` | Recipient of budget and outage alerts (default: the order notification address). |
| `PEPPY_MODEL_PRICING` | `input,output[,cachedInput]` USD per 1M tokens for `PEPPY_MODEL` when it isn't in `cost.ts`. |
| `PEPPY_PROMPT_CACHE` | `off` disables OpenAI prompt caching. |
| `PEPPY_ANSWER_CACHE` | `off` disables reuse of verified answers. |
| `NCBI_API_KEY` | NCBI E-utilities key (ncbi.nlm.nih.gov/account → API Key). Raises PubMed's limit from 3 to 10 requests/s. |
| `NCBI_EMAIL` | Contact email NCBI asks API users to send. |

With no LLM key Pepita runs in curated mode: same safety rules, answers composed from
`shared/peppy/topics.ts` plus live PubMed. Products come from Firestore (Admin SDK credentials
already used by the admin API) merged over `client/src/data/products.ts`.

## Monitoring and fallback notice

Every answer logs one JSON line (`"evt":"peppy"`) with `outcome`: `live_ai`, `direct`
(intentionally curated, with `directReason`: urgent, safety, shipping, curated, off-topic,
greeting, lookup:*) or `fallback` (AI was expected but failed, was invalid or isn't configured).
Failures are logged at error level with the provider's status, code and message in `llmFailure`.
On Vercel the same outcomes and token usage are added to Firestore
`peppy_metrics/{VERCEL_ENV}_{YYYY-MM-DD}` (UTC date; server-only). No question text, history,
profile, IP or keys are recorded.

Fallback answers carry `aiUnavailable: true`, and the answer shows a short notice that it is a
curated answer rather than a live AI response.

The log line and daily counters also include the routing tier, model, token usage, estimated
cost (`costMicros`), latency, cache hits, budget blocks and failure kinds (credits, spend limit,
model unavailable, auth, rate limited, timeout). Cost per conversation is kept in
`peppy_conversations/{env}_{random id}`. Once a day the configured OpenAI models are checked for
availability and an announced shutdown date. Admins can read all of this at
`GET /api/admin/peppy-usage`.

## Routing, caching and spending

- `shared/peppy/routing.ts`: plain price, dosing, ingredient, FDA and AA-code lookups are answered
  from catalog and manufacturer data. Short impersonal product or definition questions are
  `routine`; everything else is `complex`. A scientific mechanism question that only matches a
  broad curated keyword goes to the AI, with the curated answer as its fallback.
- The fixed instructions are sent first with an explicit OpenAI prompt-cache breakpoint, so only
  that stable prefix is cached.
- `api/_lib/peppy/answer-cache.ts` reuses answers for 24 hours, only for impersonal standalone
  questions whose answer passed validation untouched. The key covers the deployment, model,
  instructions and the full retrieved context.
- `api/_lib/peppy/budget.ts` reserves each call's worst-case cost in a Firestore transaction
  (`peppy_budget/{env}_{YYYY-MM}`) and settles the actual cost afterwards. Production and preview
  make no AI calls without Firestore. Over a limit, or after a credits, spend-limit, model or key
  failure (10-minute pause), Pepita serves the curated fallback.
- Alerts at 50%, 75% and 90% of the monthly budget, and once a day for outages, are logged and,
  in production, emailed.
- Benchmark models with `npx tsx scripts/pepita-model-benchmark.ts out.json`.

## Editing the knowledge

- `shared/peppy/research-registry.ts` — curated sources. Titles are verbatim from PubMed; run
  `node scripts/peppy-verify-registry.mjs` after any change (checks every PMID title/year and
  every guidance URL).
- `shared/peppy/topics.ts` — topic answers, product mappings (`why` / `evidenceNote` must pass the
  claim filter), follow-ups and suggestions.
- `shared/peppy/claims.ts` — claim filter, banned terms, red flags and guards.
- `shared/peppy/knowledge.test.ts` fails if a topic cites an unknown source, maps to a missing
  product, or uses non-compliant copy.

## Function budget

Vercel Hobby allows 12 functions. `api/peppy.ts` fits because the identical admin `orders` and
`customers` list routes now share `api/admin/[collection].ts` (same URLs).
`api/_lib/vercel-functions.test.ts` enforces the limit.
