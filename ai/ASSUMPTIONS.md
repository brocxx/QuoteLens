# Assumptions: `quotelens_ai`

Decisions taken where the brief or the contract left room. Each one is the simplest safe reading.

## Models and SDKs
1. **Gemini SDK.** Official Google Gen AI SDK, PyPI package `google-genai` (installed 3.9.0). The call
   signatures used (`genai.Client(api_key=, http_options=types.HttpOptions(timeout=ms))`,
   `client.models.generate_content(model=, contents=, config=types.GenerateContentConfig(...))`,
   `types.Part.from_text`, `types.Part.from_bytes`, `response.text`) were read from the installed
   package source. Structured output uses `response_mime_type="application/json"` plus
   `response_schema=<Pydantic class>`; the SDK converts `Optional[...]` to `nullable` (checked offline).
2. **Model choice: `gemini-3.5-flash-lite`** (default for `GEMINI_MODEL`). The official Gemini docs list
   it as a stable model with image/PDF/audio input and JSON-schema output. It was picked by measurement
   on 2026-12-13 with a real key, on the three golden samples: `gemini-3.5-flash-lite` 4.0 s and
   `gemini-3.1-flash-lite` 5.4 s, both exactly right; `gemini-3.8-flash` 33-60 s or HTTP 503 (overloaded);
   `gemini-3.6-flash` HTTP 504 after 90 s. Live tests (`pytest -m live`) and the live eval have been run
   with it (results in `eval/README.md`). Any model from the structured-output support table can be set.
3. **Lyzr.** Implemented from the agent's API panel example (`POST /v3/inference/chat/`, `x-api-key`
   header, body `user_id` / `agent_id` / `session_id` / `message`). A fresh `session_id` per call keeps
   requests independent. The agent's answer is read from `response` (or `agent_response` / `message` /
   `output`), with Markdown code fences stripped, then validated against the same schema as Gemini's.
   Timeout is `AI_TIMEOUT_S`; any failure falls back to Gemini, then to the templates.
4. **Temperatures.** Extraction and reply parsing 0, explanation 0.1, drafting 0.2.
4b. **Free-tier quota.** Measured with the real key: the 429 names the quota
    `GenerateRequestsPerMinutePerProjectPerModel-FreeTier` with value 15 and a `retryDelay` (26 s). It is
    per minute and per model, so the client counts its own calls per model in a sliding minute (14 allowed),
    moves to the next model in `GEMINI_FALLBACK_MODELS` before a model is exhausted, and rests a model for
    the `retryDelay` after a 429. If every model is busy it waits up to 8 s for a slot, then the app uses
    its offline fallback. The daily quota was never the limit in testing.
4a. **Timeouts and retries.** Drafts, explanations and reply parsing: 20 s (`AI_TIMEOUT_S`, as briefed),
    then the next provider. Extraction: 60 s (`AI_EXTRACT_TIMEOUT_S`), because the 20 s deadline made
    Gemini answer HTTP 504 and live extraction silently fall back. HTTP 429/500/502/503/504 and timeouts
    move to the next model instead of retrying the same one. The web client waits 120 s for `/api/extract`.

## Extraction
5. **Quintal is not tonne.** The brief says to map "quintal, qtl, ton/tonne/MT -> tonne". A quintal is
   100 kg, so mapping it to `tonne` would be a 10x pricing error, and the contract `Unit` has its own
   `"quintal"`. Mapping is: quintal/qtl -> `quintal`; ton/tonne/MT -> `tonne`. Numbers are never converted.
6. **`needs_review` for unknowns.** E1 says an unstated field gets `needs_review = true`; the frozen
   `extract.response.json` uses `false` for an unstated spec, GST or payment days. We follow the fixture:
   unknown *required* fields (supplier name, material, grade, price, unit, freight, freight basis) need
   review; unknown *optional* fields (spec, GST, payment days) need review only when the text mentions
   them without a value ("GST extra"). Logged in `CONTRACT_QUESTIONS.md`.
7. **`overall_confidence`** is `min(price.confidence, price_unit.confidence)` (rule E5). The mock fixture
   shows 0.9 where this gives 0.95; the fixture is only frontend mock data, so the rule wins.
8. **Romanised Hindi (Hinglish) is `"other"`**, as in the fixture (sample B). Devanagari is `hi`,
   Kannada script is `kn`, plain English is `en`.
9. **Null value with evidence.** When the text says something about a field without a value
   ("freight actual alag se"), the field is `value: null` but keeps the verbatim snippet as `source`
   (as in the fixture), so the owner sees why it is unknown.
10. **Ranges and two prices.** The contract's `Field<number>` holds one value, so a price range or two
    competing prices give `value: null`, `needs_review: true`, the snippet, and a warning telling the
    owner to enter a range in the verification gate. Nothing is picked or averaged.
11. **"Freight included / free delivery"** is read as freight `0` per kg with `needs_review: true`.
12. **Splitting pasted text.** Blank lines separate messages; a WhatsApp sender label at the start of a
    line ("[10:42] Raju Traders: ...") also starts a new message and names the supplier. Messages from the
    same sender are merged into one quote (E4). The label stays in the source text so the supplier name
    is a verifiable snippet.
13. **Offline (mock) extraction** uses a deterministic rule parser for text and PDF text layers. Images,
    scanned PDFs and audio cannot be read offline; if nothing else was readable, the contract fixture is
    returned with a warning saying so. In `AI_MODE=live` without a key, the same offline parser is used
    (with a warning) so the demo never dies.
14. **Upload limits.** 10 MB per file (413 `file_too_large`), 20 MB per request (413 `payload_too_large`,
    the Gemini inline-data limit), 12 files per request. Accepted mime types are the brief's list plus
    common browser aliases (`image/jpg`, `audio/x-wav`, `audio/mp3`, `audio/x-m4a`), normalised to the
    canonical type. Anything else is 415 `unsupported_media_type`.
15. **Multipart field names.** The contract says `files[]`; plain `files` is also accepted.
    `hint_languages` is a comma-separated string (`en,hi`).
15a. **Canonical material names.** The engine compares `material` as text, so "PP granules" and
    "PP dana" would be "incompatible". Known materials (PP, HDPE, LDPE, ABS, MS sheet, TMT, cotton and
    polyester yarn, in English, Hindi and Kannada spellings) get one canonical name, e.g.
    "Polypropylene granules"; the supplier's own words stay as the snippet. Found in the live end-to-end run.
15b. **Freight basis must be written.** A model-supplied `freight_basis` with no supporting word in its
    snippet ("transport 2 rs") is cleared to `null` with review (E1: never infer).
15c. **Model finds nothing, parser finds a quote.** In live mode, if Gemini returns no quote for readable
    text but the offline parser finds one ("PP 56"), the parser's reading is shown with a warning.
16. **Extra extraction checks beyond E2.** Every numeric value must also appear in its own snippet
    (`payment_days = 0` may come from "advance", freight `0` from "included"); otherwise confidence drops
    to 0.3 and the field needs review.

## Reply parsing
17. Both readers run in live mode: the deterministic parser always, and Gemini when configured. Gemini's
    answer is used only if its snippet is verbatim in the reply and its numbers appear in that snippet;
    if the two readers disagree, the field is flagged for review. Word numbers ("twelve", "बारह") are not
    parsed offline.

## Drafting and explanation
18. **Allowed numbers in drafts** = the supplier's own `supplier_quoted_figures` plus any digits already
    in `material_label` (e.g. "MS sheet 2mm"); compared numerically, so `56`, `₹56`, `56.00`, `56/kg` and
    `५६` all count as 56.
19. **Other suppliers' names.** `DraftRequest` does not list rivals, so the guardrail takes them from
    the clarification's `flip_note` (e.g. "ties with Supplier C") and also blocks any "Supplier X" label
    that is not the addressee. The model is never shown `flip_note`, the threshold or rival names.
20. **Threshold equal to the supplier's own figure** is not treated as a leak (it is their own number).
21. **`AI_MODE=mock` never uses the network**: drafts and explanations come from the template provider
    even if `DRAFT_PROVIDER` is set to `lyzr` or `gemini`.
22. **Mock drafts** are composed from templates rather than returning `draft.response.json` verbatim, so
    they follow the request's language and field. For the golden request the Hindi text equals the
    fixture except that the material label is used instead of "PP granules". The fixture's Kannada
    sentence has no question mark, which the guardrail requires, so the template ends with a question.
23. **Hindi and Kannada wording** (templates, few-shot examples, eval samples) was written without a
    native-speaker check. Kannada eval samples are marked `verified_by_native: false`; Hindi ones are too.
    **They need a native-speaker review before the demo.**
24. **Cache.** Successful Lyzr / Gemini drafts and explanations are cached in memory (128 entries) by
    request, to save credits during development. Mock output is not cached.
25. **Python 3.11** venv (`requires-python >= 3.11`).
