# AI layer evaluation

`samples.jsonl` holds 30 labelled quote messages written for this project: English (13), Hinglish (6),
Hindi (2), Kannada (3), multi-supplier pastes (2) and 5 adversarial cases (prompt injection inside a
quote, an unrelated message, empty text, a price range, two prices in one quote). They cover typos,
quintal / kg / tonne units, missing freight, "GST extra", "advance", credit days, Indic digits and
WhatsApp sender labels. Each line:

```json
{"id": "kn-01", "lang": "kn", "verified_by_native": false, "tags": ["kannada", "advance"],
 "text": "...", "expected": {"error": null, "quotes": [{"price": 58, "price_unit": "kg", "freight": 3,
 "freight_basis": "per_kg", "gst_rate_pct": null, "payment_days": 0}]}}
```

`null` in `expected` means "not stated, must stay null". Hindi and Kannada samples are marked
`verified_by_native: false` until a native speaker confirms them.

## Run

```bash
cd ai
python eval/run_eval.py --mode mock      # offline parser + template drafter, no keys
python eval/run_eval.py                  # uses AI_MODE / GEMINI_API_KEY / DRAFT_PROVIDER from ai/.env
python eval/run_eval.py --json results.json
```

Metrics: field accuracy (stated values extracted exactly), null correctness (unknowns left null),
snippet validity (every returned snippet is verbatim in its source), quote count or expected error,
draft guardrail pass rate (3 languages x 4 fields from the configured provider), and guardrail catch
rate (12 known-bad drafts: threshold leak, rival name, rival price, two questions, no question, order
intent, discount, deadline, cost of capital, advance, wrong script, too long).

## Latest results (pasted from the script, 2026-12-13)

### Live: Gemini extraction + Lyzr agents drafting (`DRAFT_PROVIDER=lyzr`)

```
QuoteLens AI eval | AI_MODE=live | extraction: Gemini gemini-3.5-flash-lite | samples: 30
languages: en 19, hi 2, hinglish 6, kn 3
draft providers used: lyzr 12

| Metric                                    | Result            |
|-------------------------------------------|-------------------|
| Field accuracy (stated values)            | 102/105 (97.1%)   |
| Null correctness (unknowns left null)     | 82/83 (98.8%)     |
| Snippet validity (verbatim in source)     | 139/139 (100.0%)  |
| Quote count / expected error              | 29/30 (96.7%)     |
| Draft guardrail pass rate                 | 12/12 (100.0%)    |
| Guardrail catch rate (bad drafts blocked) | 12/12 (100.0%)    |

Misses:
  en-07: q1.freight_basis: got None, expected 'per_kg'
  en-10: q1.freight: got None, expected 0; q1.freight_basis: got None, expected 'per_kg'
  adv-05: 2 quotes, expected 1; q1.price: got 58.0, expected None
```

All 12 drafts were written by the real QuoteLens Drafter agent on Lyzr and all passed the deterministic
guardrail. Extraction is unchanged (Gemini), so the extraction rows match the run below.

### Live: Gemini `gemini-3.5-flash-lite` (free-tier key)

```
QuoteLens AI eval | AI_MODE=live | extraction: Gemini gemini-3.5-flash-lite | samples: 30
languages: en 19, hi 2, hinglish 6, kn 3
draft providers used: gemini 12

| Metric                                    | Result            |
|-------------------------------------------|-------------------|
| Field accuracy (stated values)            | 102/105 (97.1%)   |
| Null correctness (unknowns left null)     | 82/83 (98.8%)     |
| Snippet validity (verbatim in source)     | 139/139 (100.0%)  |
| Quote count / expected error              | 29/30 (96.7%)     |
| Draft guardrail pass rate                 | 12/12 (100.0%)    |
| Guardrail catch rate (bad drafts blocked) | 12/12 (100.0%)    |

Misses:
  en-07: q1.freight: got None, expected 0; q1.freight_basis: got None, expected 'per_kg'
  en-10: q1.freight_basis: got None, expected 'per_kg'
  adv-05: 2 quotes, expected 1; q1.price: got 58.0, expected None
```

How to read it: all 12 drafts came from Gemini. An earlier run had 5 template fallbacks because the
free tier allows 15 requests per minute per model (HTTP 429); the client now spreads calls over
`GEMINI_FALLBACK_MODELS` and stays under each model's budget. One HTTP 503 during this run was absorbed by
switching model. en-07 / en-10
("freight included", "free delivery") are cases where the model leaves freight unknown instead of 0,
which is the cautious reading. adv-05 ("Homo 58/kg, Copo 61/kg") is read as two quotes for two grades,
which is defensible. Before this run, a first live run (96.2% / 91.6%) led to two fixes: a freight basis
must be written in the text, and the offline parser is shown when the model finds no quote.

### Offline parser (`--mode mock`)

```
QuoteLens AI eval | AI_MODE=mock | extraction: offline parser | samples: 30
languages: en 19, hi 2, hinglish 6, kn 3
draft providers used: mock 12

| Metric                                    | Result            |
|-------------------------------------------|-------------------|
| Field accuracy (stated values)            | 105/105 (100.0%)  |
| Null correctness (unknowns left null)     | 83/83 (100.0%)    |
| Snippet validity (verbatim in source)     | 145/145 (100.0%)  |
| Quote count / expected error              | 30/30 (100.0%)    |
| Draft guardrail pass rate                 | 12/12 (100.0%)    |
| Guardrail catch rate (bad drafts blocked) | 12/12 (100.0%)    |
```

Read this with care: the samples and the offline parser were written by the same person, and one parser
bug found by this set ("gaadi bhada" read "g" as grams) was fixed before this run. Treat these figures as
a regression baseline, not as accuracy on real supplier messages. A fair test needs fresh messages from
real suppliers that the parser has never seen.
