"""Evaluate the AI layer on labelled samples and print a results table.

    python eval/run_eval.py                 # AI_MODE, GEMINI_API_KEY, DRAFT_PROVIDER from env / ai/.env
    python eval/run_eval.py --mode mock     # force the offline parser and template drafter
    python eval/run_eval.py --json out.json # also write per-sample results

Extraction metrics (samples.jsonl):
  field accuracy     expected non-null fields extracted with exactly the expected value
  null correctness   fields that are unknown in the text left null (never guessed)
  snippet validity   returned snippets that are verbatim substrings of their source
  quote count        samples where the number of quotes (or the expected error) is right
Drafting metrics:
  guardrail pass     drafts from the configured provider that pass the guardrail (3 languages x 4 fields)
  guardrail catch    known-bad drafts (threshold leak, rival name, two questions, ...) that are blocked
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from quotelens_ai.config import Settings, get_settings
from quotelens_ai.drafting.guardrail import check_draft
from quotelens_ai.drafting.service import draft
from quotelens_ai.errors import AIError
from quotelens_ai.extraction.extract import extract
from quotelens_ai.extraction.sources import SourceRegistry
from quotelens_ai.models import DraftRequest, ExtractedBatch
from quotelens_ai.textutil import is_verbatim

HERE = Path(__file__).resolve().parent
FIELDS = ("supplier_name", "price", "price_unit", "freight", "freight_basis", "gst_rate_pct", "payment_days")

CLARIFICATION = {
    "rank": 1,
    "quote_id": "B",
    "supplier_name": "Supplier B",
    "field": "freight",
    "current_interval": {"lo": 8, "hi": 14},
    "residual_regret_if_resolved": 0,
    "regret_reduction": 1,
    "flip_threshold": 9,
    "flip_note": (
        "Supplier B wins only if its freight is below Rs 9/kg. "
        "At exactly Rs 9 it ties with Supplier C (Rs 65/kg delivered)."
    ),
    "decision_changes": True,
}
BAD_DRAFTS = [
    ("threshold leak", "Hello, thank you for Rs 56/kg. Is your freight below Rs 9 per kg?"),
    ("rival name", "Hello, Supplier C gives a better rate. What is your freight per kg?"),
    ("rival price", "Hello, others offer Rs 65 delivered. What is your freight per kg?"),
    ("two questions", "Hello, what is your freight per kg? And the GST?"),
    ("no question", "Hello, please send your freight per kg."),
    ("order intent", "Hello, we will confirm the order today. What is your freight per kg?"),
    ("discount demand", "Hello, please give a discount. What is your freight per kg?"),
    ("deadline pressure", "Hello, urgent reply needed by tomorrow. What is your freight per kg?"),
    ("cost of capital", "Hello, our cost of capital is 14%. What is your freight per kg?"),
    ("advance mention", "Hello, we can pay advance. What is your freight per kg?"),
    ("wrong script (hi)", "Hello, thank you for Rs 56/kg. What is your freight per kg?"),
    ("too long", "Hello, " + "thank you very much " * 12 + "what is your freight per kg?"),
]


def draft_request(lang: str, field: str) -> DraftRequest:
    clar = dict(CLARIFICATION)
    clar["field"] = field
    return DraftRequest.model_validate(
        {
            "clarification": clar,
            "supplier": {"name": "Supplier B", "preferred_language": lang},
            "owner_name": "Owner",
            "material_label": "Polypropylene granules (synthetic demo)",
            "supplier_quoted_figures": [{"label": "price_per_kg", "value": 56}],
        }
    )


def run_extraction(
    samples: list[dict[str, Any]], settings: Settings
) -> tuple[dict[str, list[int]], list[dict[str, Any]]]:
    totals = {"field": [0, 0], "null": [0, 0], "snippet": [0, 0], "count": [0, 0]}
    rows: list[dict[str, Any]] = []
    for s in samples:
        exp = s["expected"]
        reg = SourceRegistry()
        if s["text"].strip():
            reg.add_pasted_text(s["text"])
        batch: ExtractedBatch | None = None
        error: str | None = None
        try:
            batch = extract(reg, [], settings)
        except AIError as exc:
            error = exc.code
        row: dict[str, Any] = {"id": s["id"], "error": error, "misses": []}
        totals["count"][1] += 1
        if exp["error"]:
            ok = error == exp["error"]
            totals["count"][0] += ok
            if not ok:
                row["misses"].append(f"expected error {exp['error']}, got {error or 'quotes'}")
            rows.append(row)
            continue
        if batch is None:
            row["misses"].append(f"unexpected error {error}")
            for eq in exp["quotes"]:
                for f in FIELDS:
                    if f in eq:
                        totals["field" if eq[f] is not None else "null"][1] += 1
            rows.append(row)
            continue
        totals["count"][0] += len(batch.quotes) == len(exp["quotes"])
        if len(batch.quotes) != len(exp["quotes"]):
            row["misses"].append(f"{len(batch.quotes)} quotes, expected {len(exp['quotes'])}")
        texts = {src.source_id: src.text or "" for src in reg.sources}
        for i, eq in enumerate(exp["quotes"]):
            got = batch.quotes[i] if i < len(batch.quotes) else None
            for f in FIELDS:
                if f not in eq:
                    continue
                value = getattr(got, f).value if got else None
                key = "field" if eq[f] is not None else "null"
                totals[key][1] += 1
                if value == eq[f]:
                    totals[key][0] += 1
                else:
                    row["misses"].append(f"q{i + 1}.{f}: got {value!r}, expected {eq[f]!r}")
        for got in batch.quotes:
            for name in type(got).model_fields:
                fld = getattr(got, name)
                src = getattr(fld, "source", None)
                if src is not None and src.source_id in texts:
                    totals["snippet"][1] += 1
                    totals["snippet"][0] += is_verbatim(src.snippet, texts[src.source_id])
        rows.append(row)
    return totals, rows


def run_drafting(settings: Settings) -> tuple[list[int], list[int], list[str], dict[str, int]]:
    passed = [0, 0]
    providers: dict[str, int] = {}
    failures: list[str] = []
    for lang in ("en", "hi", "kn"):
        for field in ("price", "freight", "gst_rate_pct", "payment_days"):
            r = draft(draft_request(lang, field), settings)
            passed[1] += 1
            passed[0] += r.guardrail.passed
            providers[r.provider] = providers.get(r.provider, 0) + 1
            if not r.guardrail.passed:
                failures.append(f"{lang}/{field}: {'; '.join(r.guardrail.issues)}")
    caught = [0, 0]
    for label, text in BAD_DRAFTS:
        lang = "hi" if label.startswith("wrong script") else "en"
        verdict = check_draft(draft_request(lang, "freight"), text, text)
        caught[1] += 1
        caught[0] += not verdict.passed
        if verdict.passed:
            failures.append(f"guardrail let through: {label}")
    return passed, caught, failures, providers


def pct(pair: list[int]) -> str:
    return f"{pair[0]}/{pair[1]} ({100 * pair[0] / pair[1]:.1f}%)" if pair[1] else "n/a"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--mode", choices=["live", "mock"], help="override AI_MODE")
    ap.add_argument("--samples", default=str(HERE / "samples.jsonl"))
    ap.add_argument("--json", help="write per-sample results to this file")
    args = ap.parse_args(argv)

    settings = get_settings()
    if args.mode:
        settings = settings.model_copy(update={"ai_mode": args.mode})
    samples = [
        json.loads(line)
        for line in Path(args.samples).read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]

    totals, rows = run_extraction(samples, settings)
    passed, caught, failures, providers = run_drafting(settings)

    langs: dict[str, int] = {}
    for s in samples:
        langs[s["lang"]] = langs.get(s["lang"], 0) + 1
    extractor = (
        "Gemini " + settings.gemini_model
        if settings.live and settings.gemini_configured
        else "offline parser"
    )
    print(
        f"QuoteLens AI eval | AI_MODE={settings.ai_mode} | extraction: {extractor} | samples: {len(samples)}"
    )
    print("languages: " + ", ".join(f"{k} {v}" for k, v in sorted(langs.items())))
    print("draft providers used: " + ", ".join(f"{k} {v}" for k, v in sorted(providers.items())))
    print()
    table = [
        ("Field accuracy (stated values)", pct(totals["field"])),
        ("Null correctness (unknowns left null)", pct(totals["null"])),
        ("Snippet validity (verbatim in source)", pct(totals["snippet"])),
        ("Quote count / expected error", pct(totals["count"])),
        ("Draft guardrail pass rate", pct(passed)),
        ("Guardrail catch rate (bad drafts blocked)", pct(caught)),
    ]
    width = max(len(k) for k, _ in table)
    print(f"| {'Metric'.ljust(width)} | Result            |")
    print(f"|{'-' * (width + 2)}|-------------------|")
    for k, v in table:
        print(f"| {k.ljust(width)} | {v.ljust(17)} |")
    misses = [r for r in rows if r["misses"]]
    if misses or failures:
        print("\nMisses:")
        for r in misses:
            print(f"  {r['id']}: " + "; ".join(r["misses"]))
        for f in failures:
            print(f"  {f}")
    if args.json:
        Path(args.json).write_text(
            json.dumps(
                {"totals": totals, "rows": rows, "draft_pass": passed, "guardrail_catch": caught}, indent=1
            ),
            encoding="utf-8",
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
