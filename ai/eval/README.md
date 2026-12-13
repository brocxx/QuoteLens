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

## Latest result (pasted from the script, 2026-12-13)

Offline mode. No Gemini key was available, so **the live model has not been evaluated yet**: run the
script with `AI_MODE=live` and a key and paste its table here.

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
