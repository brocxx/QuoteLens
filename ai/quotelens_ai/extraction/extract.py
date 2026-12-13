"""Extraction orchestrator: sources -> (Gemini | rule parser | fixture) -> checked ExtractedBatch.

Whatever produced the raw fields, `finalize()` applies the same deterministic checks:
E1 null/unknown handling, E2 snippet-is-verbatim verification, E3 unit/basis/language
normalisation, E4 stable ids and supplier names, E5 confidence calibration, and a numeric
check that every number actually appears in its snippet.
"""

from __future__ import annotations

import json
import logging
import re
import uuid
from importlib import resources
from typing import Any

from pydantic import ValidationError

from quotelens_ai.config import Settings
from quotelens_ai.errors import AIError
from quotelens_ai.extraction import gemini_client
from quotelens_ai.extraction.gemini_client import LLMError, NotConfigured
from quotelens_ai.extraction.prompts import EXTRACTION_SYSTEM, build_parts, retry_part
from quotelens_ai.extraction.rules import (
    ADVANCE_WORDS,
    INCLUDED_WORDS,
    NUM_UNIT_RE,
    ON_DELIVERY_WORDS,
    PRICE_UNITS,
    UNIT_NUM_RE,
    canonical_material,
    has_word,
    parse_text_sources,
)
from quotelens_ai.extraction.schema import RawExtraction, RawNum, RawQuote, RawStr
from quotelens_ai.extraction.sources import Source, SourceRegistry, letter_id
from quotelens_ai.models import ExtractedBatch, ExtractedQuote, ExtractField, SourceRef
from quotelens_ai.textutil import canonical, is_verbatim, norm_for_match, numbers_in

logger = logging.getLogger("quotelens_ai")

REQUIRED = ("supplier_name", "material", "grade", "price", "price_unit", "freight", "freight_basis")
NUMERIC = ("price", "freight", "gst_rate_pct", "payment_days")
REVIEW_BELOW = 0.7
UNVERIFIED_CAP = 0.3
CONTEXT_CAP = 0.6

UNIT_ALIASES: dict[str, str] = {
    **PRICE_UNITS,
    "metric ton": "tonne",
    "metric tonne": "tonne",
    "kilo gram": "kg",
}
BASIS_ALIASES: dict[str, str] = {
    "per_kg": "per_kg", "kg": "per_kg", "per kg": "per_kg", "/kg": "per_kg", "kilo": "per_kg",
    "per_tonne": "per_tonne", "tonne": "per_tonne", "ton": "per_tonne", "mt": "per_tonne",
    "per ton": "per_tonne", "per tonne": "per_tonne", "per mt": "per_tonne",
    "per_order": "per_order", "order": "per_order", "per order": "per_order", "truck": "per_order",
    "per truck": "per_order", "trip": "per_order", "per trip": "per_order", "load": "per_order",
    "lumpsum": "per_order", "lump sum": "per_order",
}  # fmt: skip


def new_batch_id() -> str:
    return f"batch-{uuid.uuid4().hex[:12]}"


def load_fixture(name: str) -> dict[str, Any]:
    raw = resources.files("quotelens_ai").joinpath("fixtures", name).read_text(encoding="utf-8")
    data: dict[str, Any] = json.loads(raw)
    return data


# ---------------------------------------------------------------- orchestration


def extract(registry: SourceRegistry, hint_languages: list[str], settings: Settings) -> ExtractedBatch:
    warnings = list(registry.warnings)
    if not registry.sources:
        raise AIError(422, "no_quotes_found", "Nothing to read. Paste a message or upload a file.")

    raw: RawExtraction | None = None
    readable = [s for s in registry.sources if s.kind == "text" or (s.kind == "pdf" and s.text)]
    unreadable = [s for s in registry.sources if s not in readable]

    if settings.live:
        try:
            client = gemini_client.make_client(settings, settings.ai_extract_timeout_s)
            raw = _call_model(client, registry.sources, hint_languages)
        except NotConfigured:
            warnings.append(
                "AI_MODE=live but GEMINI_API_KEY is not set: used the offline text parser instead."
            )
        except LLMError:
            if unreadable:
                raise AIError(
                    502,
                    "extraction_failed",
                    "The extraction service is unavailable right now. Try again, or paste the text.",
                ) from None
            warnings.append("The AI model was unavailable: used the offline text parser instead.")

    if raw is None:
        raw = parse_text_sources(readable, warnings)
        if unreadable:
            if not raw.quotes:
                return _fixture_batch(
                    warnings
                    + [
                        "Offline mode cannot read images, scanned PDFs or audio, so the demo extraction "
                        "is shown. Set AI_MODE=live with a Gemini key to read your files."
                    ]
                )
            for s in unreadable:
                warnings.append(f"{s.source_id} ({s.filename}): not read in offline mode.")

    quotes = finalize(raw, registry, warnings)
    if not quotes and readable and settings.live:
        # The model saw no quote ("PP 56" looks too bare to it). Show what the offline parser finds,
        # flagged, rather than telling the owner there is nothing.
        fallback = parse_text_sources(readable, warnings)
        if fallback.quotes:
            warnings.append("The AI found no clear quote; showing the offline parser's reading. Check it.")
            quotes = finalize(fallback, registry, warnings)
    if not quotes:
        raise AIError(
            422,
            "no_quotes_found",
            "No supplier rate was found. Check that the message states a price, e.g. '56/kg'.",
            {"warnings": warnings},
        )
    return ExtractedBatch(batch_id=new_batch_id(), sources=registry.infos(), quotes=quotes, warnings=warnings)


def _call_model(client: gemini_client.JsonLLM, sources: list[Source], hints: list[str]) -> RawExtraction:
    """E6: validate against the schema, retry once with the error appended, then 502."""
    parts = build_parts(sources, hints)
    last_error = ""
    for attempt in range(2):
        attempt_parts = parts if attempt == 0 else parts + [retry_part(last_error)]
        text = client.generate_json(
            system=EXTRACTION_SYSTEM, parts=attempt_parts, schema=RawExtraction, temperature=0.0
        )
        try:
            return RawExtraction.model_validate_json(text)
        except ValidationError as exc:
            last_error = str(exc)
            logger.warning("Extraction JSON failed validation (attempt %d).", attempt + 1)
    raise AIError(502, "extraction_failed", "The AI returned an unreadable answer twice. Please try again.")


def _fixture_batch(warnings: list[str]) -> ExtractedBatch:
    batch = ExtractedBatch.model_validate(load_fixture("extract.response.json"))
    batch.batch_id = new_batch_id()
    batch.warnings = list(batch.warnings) + warnings
    return batch


# ---------------------------------------------------------------- deterministic checks


def _line_of(snippet: str, text: str) -> str | None:
    idx = text.casefold().find(snippet.casefold())
    if idx < 0:
        flat = norm_for_match(snippet)
        for n, line in enumerate(text.split("\n"), start=1):
            if flat and flat in norm_for_match(line):
                return f"line {n}"
        return None
    return f"line {text.count(chr(10), 0, idx) + 1}"


def _page_of(snippet: str, pdf_text: str) -> str | None:
    """PDF text layers carry '[page N]' markers (see sources.pdf_text)."""
    flat = norm_for_match(snippet)
    for m in re.finditer(r"\[page (\d+)\]\n(.*?)(?=\n\[page \d+\]\n|\Z)", pdf_text, re.DOTALL):
        if flat and flat in norm_for_match(m.group(2)):
            return f"page {m.group(1)}"
    return None


def _unit_written_in(snippet: str) -> bool:
    return bool(NUM_UNIT_RE.search(snippet) or UNIT_NUM_RE.search(snippet))


def norm_unit(value: str | None) -> str | None:
    if not value:
        return None
    key = value.strip().casefold()
    key = re.sub(r"^(?:per|/|rs\s*/)\s*", "", key).strip()
    return UNIT_ALIASES.get(key) if key not in ("g", "kg", "quintal", "tonne", "metre", "piece") else key


_BASIS_EVIDENCE = {
    "per_kg": r"kgs?|kilo|किलो|ಕೆಜಿ|ಕಿಲೋ|included|including|incl|inclusive|free|शामिल|फ्री|ಸೇರಿ|ಉಚಿತ",
    "per_tonne": r"tonnes?|tons?|mt|टन|ಟನ್",
    "per_order": r"truck|trip|load|order|lump\s?sum|total|gaadi|vehicle|lorry|गाड़ी|ಲೋಡ್",
}


def basis_written_in(basis: str, snippet: str) -> bool:
    pattern = r"(?<![a-z])(?:" + _BASIS_EVIDENCE[basis] + r")(?![a-z])"
    return re.search(pattern, snippet.casefold()) is not None


def norm_basis(value: str | None) -> str | None:
    if not value:
        return None
    return BASIS_ALIASES.get(value.strip().casefold())


class _Checker:
    def __init__(self, registry: SourceRegistry, warnings: list[str]) -> None:
        self.registry = registry
        self.warnings = warnings

    def source_ref(self, qid: str, name: str, raw: RawNum | RawStr) -> tuple[SourceRef | None, bool]:
        """Returns (verified source or None, verification_failed)."""
        if not raw.snippet or not raw.snippet.strip():
            return None, False
        src = self.registry.get(raw.source_id or "")
        if src is None:
            self.warnings.append(f"Quote {qid}: {name} cited an unknown source; the link was removed.")
            return None, True
        snippet = raw.snippet.strip()
        locator = raw.locator.strip() if raw.locator and raw.locator.strip() else None
        if src.text:
            if not is_verbatim(snippet, src.text):
                self.warnings.append(
                    f"Quote {qid}: the {name} snippet is not in {src.source_id} word for word; check it."
                )
                return None, True
            if src.kind == "text":
                locator = _line_of(snippet, src.text) or locator
            elif src.kind == "pdf" and not src.transcript_from_model:
                locator = _page_of(snippet, src.text) or locator
        elif locator is None:
            locator = {"image": "read from image", "audio": "heard in audio", "pdf": "read from PDF"}.get(
                src.kind
            )
        return SourceRef(source_id=src.source_id, snippet=snippet, locator=locator), False

    def number_is_in_snippet(self, name: str, value: float, snippet: str) -> bool:
        low = norm_for_match(snippet)
        if (
            value == 0
            and name == "payment_days"
            and (has_word(low, ADVANCE_WORDS) or has_word(low, ON_DELIVERY_WORDS))
        ):
            return True
        if value == 0 and name == "freight" and has_word(low, INCLUDED_WORDS):
            return True
        target = canonical(value)
        return any(canonical(n) == target for n in numbers_in(snippet))


def _clip(c: float) -> float:
    return max(0.0, min(1.0, float(c)))


def finalize(raw: RawExtraction, registry: SourceRegistry, warnings: list[str]) -> list[ExtractedQuote]:
    for t in raw.transcripts:
        src = registry.get(t.source_id)
        if (
            src is not None
            and src.kind in ("image", "audio", "pdf")
            and not src.text
            and t.transcript.strip()
        ):
            src.text = t.transcript.strip()
            src.transcript_from_model = True

    chk = _Checker(registry, warnings)
    out: list[ExtractedQuote] = []
    for rq in raw.quotes:
        if rq.price.value is None and not rq.price.snippet:
            warnings.append("A message without any price was skipped.")
            continue
        qid = letter_id(len(out))
        out.append(_finalize_quote(qid, rq, chk, registry))
        for note in rq.notes:
            warnings.append(f"Quote {qid}: {note}.")
    return out


def _finalize_quote(qid: str, rq: RawQuote, chk: _Checker, registry: SourceRegistry) -> ExtractedQuote:
    fields: dict[str, Any] = {}
    for name in ("supplier_name", "material", "grade", "spec", "price", "price_unit", "freight",
                 "freight_basis", "gst_rate_pct", "payment_days"):  # fmt: skip
        raw: RawNum | RawStr = getattr(rq, name)
        value: Any = raw.value
        if isinstance(value, str):
            value = value.strip() or None
        conf = _clip(raw.confidence)
        source, failed = chk.source_ref(qid, name, raw)
        review = False

        if name == "price_unit":
            normalised = norm_unit(value)
            if value is not None and normalised is None:
                chk.warnings.append(
                    f"Quote {qid}: unit '{value}' is not one of g, kg, quintal, tonne, metre, piece."
                )
                review = True
            value = normalised
        elif name == "material" and isinstance(value, str):
            # One name per material, whatever words the supplier used ("PP dana" = PP granules).
            value = (
                canonical_material(value)
                or (canonical_material(source.snippet) if source is not None else None)
                or value
            )
        elif name == "freight_basis":
            normalised = norm_basis(value)
            if value is not None and normalised is None:
                review = True
            value = normalised
            if value is not None and source is not None and not basis_written_in(value, source.snippet):
                # E1: "transport 2 rs" states no basis; per kg would be a guess.
                chk.warnings.append(
                    f"Quote {qid}: freight basis is not written in the text; please choose it."
                )
                value, review = None, True

        if value is not None and source is None and name != "supplier_name":
            # A value with no verifiable evidence is never presented as reliable.
            conf = min(conf, UNVERIFIED_CAP)
            review = True
        if failed:
            conf = min(conf, UNVERIFIED_CAP)
            review = True
        if name in NUMERIC and value is not None and source is not None:
            if not chk.number_is_in_snippet(name, float(value), source.snippet):
                chk.warnings.append(
                    f"Quote {qid}: {name} {value:g} does not appear in its snippet; please check."
                )
                conf = min(conf, UNVERIFIED_CAP)
                review = True
        if value is None:
            conf = 0.0
            # Unknown required fields always need the owner. Optional ones only if mentioned ("GST extra").
            review = review or name in REQUIRED or source is not None
        elif conf < REVIEW_BELOW:
            review = True
        fields[name] = ExtractField(
            value=value, confidence=round(conf, 4), source=source, needs_review=review
        )

    # E5: >= 0.85 only when number and unit are written together.
    price, unit = fields["price"], fields["price_unit"]
    if price.value is not None and price.confidence >= 0.85:
        together = (
            price.source is not None and unit.value is not None and _unit_written_in(price.source.snippet)
        )
        if not together:
            fields["price"] = price.model_copy(update={"confidence": CONTEXT_CAP, "needs_review": True})

    # E4: supplier name from the sender label, else "Supplier A" with review.
    sender = _sender_for(rq, registry)
    name_field = fields["supplier_name"]
    if name_field.value is None:
        if sender:
            src_id = _first_source_id(rq)
            fields["supplier_name"] = ExtractField(
                value=sender,
                confidence=0.9,
                source=SourceRef(source_id=src_id, snippet=sender, locator="line 1") if src_id else None,
                needs_review=src_id is None,
            )
        else:
            fields["supplier_name"] = ExtractField(
                value=f"Supplier {qid}", confidence=0.5, source=None, needs_review=True
            )

    lang = rq.language_detected.strip().lower()
    language = lang if lang in ("en", "hi", "kn", "other") else "other"
    overall = min(fields["price"].confidence, fields["price_unit"].confidence)
    return ExtractedQuote(quote_id=qid, language_detected=language, overall_confidence=overall, **fields)


def _first_source_id(rq: RawQuote) -> str | None:
    for name in ("price", "freight", "material", "price_unit"):
        sid = getattr(rq, name).source_id
        if sid:
            return str(sid)
    return None


def _sender_for(rq: RawQuote, registry: SourceRegistry) -> str | None:
    sid = _first_source_id(rq)
    src = registry.get(sid) if sid else None
    return src.sender if src else None
