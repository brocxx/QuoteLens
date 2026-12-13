# QuoteLens AI layer (`quotelens_ai`)

Everything in QuoteLens that touches a language model: **multimodal extraction** (Gemini) of supplier
quotes from pasted WhatsApp text, photos, PDFs and voice notes; **supplier reply parsing**; the **one
follow-up question** drafted in English, Hindi or Kannada; and the **plain-words explanation** of the
engine's decision. Drafting and explaining go through a swappable provider (Lyzr agent, Gemini or a
built-in mock) with automatic fallback.

**The LLM boundary.** The model may read documents into fields and write short text. It never
calculates, ranks, picks a supplier or invents a number. That rule is enforced in code, not just
in prompts:

| Where | Deterministic check |
|---|---|
| Extraction | every snippet must be a verbatim substring of its source (E2); every number must appear in its own snippet; confidence is capped unless number and unit are written together (E5); invalid JSON is retried once, then 502 (E6) |
| Reply parsing | a rule parser always runs; the model's reading is used only if its snippet is verbatim and its numbers are in the snippet; disagreement means `needs_review` |
| Drafts | only the supplier's own quoted figures may appear; no break-even value, rival names, cost of capital, order intent, discounts or deadlines; exactly one question; at most 45 words; correct script. Fails -> regenerated once -> still failing is returned with `guardrail.passed = false` and the UI blocks approval |
| Explanations | every number must exist in the engine's `AnalyzeResult`; 3 to 5 bullets; one-sentence headline |

The model never even sees the flip threshold, other suppliers or the owner's cost of capital when it
drafts a supplier message. `needs_owner_approval` is always `true`: the owner sends the message.

## Setup

```bash
cd ai
python -m venv .venv
.venv\Scripts\Activate.ps1          # Windows PowerShell  (macOS/Linux: source .venv/bin/activate)
pip install -e ".[dev]"
cp .env.example .env                # then fill in keys if you want live mode
```

Run the standalone API on port 8002 (CORS allows the Vite dev server on `http://localhost:5173`):

```bash
uvicorn quotelens_ai.api:dev_app --port 8002
```

In the merged app (`server/main.py`) the same `router` is mounted next to the engine's on port 8000.
All errors use the contract shape `{"error": {"code", "message", "details?"}}` even in a bare host
app, because the routes convert errors themselves.

## Endpoints

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/api/extract` | multipart: `files[]` (or `files`), `pasted_text`, `hint_languages` (`en,hi,kn`) | `ExtractedBatch` |
| POST | `/api/parse-reply` | `ParseReplyRequest` | `ParseReplyResponse` |
| POST | `/api/draft` | `DraftRequest` | `DraftResponse` |
| POST | `/api/explain` | `ExplainRequest` | `ExplainResponse` |
| GET | `/api/health/ai` | | status, mode, provider, whether keys are configured (never the keys) |

Error codes: `unsupported_media_type` (415), `file_too_large` / `payload_too_large` (413),
`no_quotes_found` (422), `invalid_request` (422), `extraction_failed` (502), `internal_error` (500).
Full schema: [`openapi.json`](openapi.json).

Uploads: PNG, JPEG, WebP, PDF, MP3, WAV, M4A/MP4, OGG, WebM audio, plain text; 10 MB per file, 20 MB
per request. Pasted text is split into messages at blank lines and at WhatsApp sender labels
(`[10:42] Raju Traders: ...`); each message becomes a source `src-A`, `src-B`, ... and quotes get ids
`A`, `B`, ... in order of appearance.

## Environment variables

| Variable | Default | Meaning |
|---|---|---|
| `AI_MODE` | `mock` | `live` calls Gemini / Lyzr. `mock` never touches the network: offline text parser, template drafts and explanations. The app always runs. |
| `GEMINI_API_KEY` | empty | Gemini Developer API key |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | must support image/PDF/audio input and JSON schema output; chosen by measured speed and accuracy (see ASSUMPTIONS.md) |
| `DRAFT_PROVIDER` | `mock` | `lyzr`, `gemini` or `mock` for drafts and explanations |
| `LYZR_API_KEY`, `LYZR_AGENT_ID_DRAFT`, `LYZR_AGENT_ID_EXPLAIN`, `LYZR_BASE_URL` | empty | from the Lyzr Agent Studio API panel |
| `GEMINI_FALLBACK_MODELS` | `gemini-3.1-flash-lite,gemini-3.8-flash` | tried in order when the primary model is at its per-minute quota, rate-limited (429) or overloaded (503/504) |
| `GEMINI_RPM_PER_MODEL` | `14` | requests per minute we allow per model (free tier: 15 per model per minute) |
| `AI_TIMEOUT_S` | `20` | per draft / explain / reply-parse call; on timeout the next provider is tried |
| `AI_EXTRACT_TIMEOUT_S` | `60` | per extraction call (whole images, PDFs, audio); busy or failing models hand over to the next one |

## Switching providers

- **Mock only (no keys, offline demo):** `AI_MODE=mock`.
- **Gemini for everything:** `AI_MODE=live`, `GEMINI_API_KEY=...`, `DRAFT_PROVIDER=gemini`.
- **Lyzr agents for drafts and explanations:** create the two agents from
  [`lyzr/drafter_agent.md`](lyzr/drafter_agent.md) and [`lyzr/explainer_agent.md`](lyzr/explainer_agent.md),
  fill in the `LYZR_*` variables and set `DRAFT_PROVIDER=lyzr`.

Fallback is automatic: chosen provider -> Gemini -> mock. The response's `provider` field says which
one actually wrote the text, so the UI can show "Drafted by Lyzr agent" honestly.

> **Lyzr is live.** `LyzrProvider` calls `POST {LYZR_BASE_URL}/v3/inference/chat/` with the `x-api-key`
> header and the agent ID (QuoteLens Drafter / QuoteLens Explainer), and parses the agent's JSON answer.
> Verified on 2026-12-13 against the real agents: drafts in en / hi / kn and explanations all pass the
> guardrail (see `eval/README.md`). Any Lyzr failure falls back to Gemini, then to the templates.

## Tests, lint, types

```bash
pytest -q                     # all offline; Gemini is replaced by a scripted fake
pytest -m live                # real Gemini calls; skipped unless GEMINI_API_KEY is set
ruff check . && ruff format --check .
mypy quotelens_ai tests eval
```

Latest run (2026-12-13, Python 3.11.9, with a real `GEMINI_API_KEY` in `ai/.env`): `181 passed`
(including the 2 `live` Gemini tests, which are skipped when no key is set), `ruff`: all checks passed,
`mypy --strict`: no issues in 34 files.

## Evaluation

```bash
python eval/run_eval.py --mode mock    # or set AI_MODE=live with a key
```

See [`eval/README.md`](eval/README.md) for the 30 labelled samples (English, Hinglish, Hindi, Kannada,
multi-supplier and 5 adversarial) and the tables printed by the script, for both the live Gemini model
and the offline parser.

## Layout

```
quotelens_ai/
  api.py              router + dev_app
  models.py           Pydantic mirror of the contract (extra="forbid")
  config.py           env settings (pydantic-settings)
  errors.py           ApiError responses, contract-shaped in any host app
  textutil.py         Indic digits, verbatim matching, number scanning
  extraction/         sources.py (registry, upload checks), prompts.py, gemini_client.py,
                      rules.py (offline parser), schema.py (model output), extract.py (E1-E6 checks)
  reply_parser.py
  drafting/           guardrail.py, prompts.py, service.py (fallback chain), providers/{base,mock,gemini,lyzr}.py
  explain.py
  fixtures/           copies of the frozen contract fixtures used in mock mode
lyzr/                 Lyzr Agent Studio instructions (drafter, explainer)
eval/                 samples.jsonl, run_eval.py
tests/
```

Decisions and open points: [`ASSUMPTIONS.md`](ASSUMPTIONS.md), [`CONTRACT_QUESTIONS.md`](CONTRACT_QUESTIONS.md).
Hindi and Kannada wording needs a native-speaker review before the demo.
