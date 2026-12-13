"""Intermediate extraction schema: what the model (or the rule parser) returns *before* checks.

This is the `response_schema` given to Gemini. It is deliberately looser than the contract
(units and languages are plain strings) so a model slip becomes a `needs_review` flag
instead of a hard failure. `extract.finalize()` turns it into contract `ExtractedQuote`s.
No `extra="forbid"` here: the Gemini schema converter does not need `additionalProperties`.
"""

from __future__ import annotations

from pydantic import BaseModel, Field


class RawNum(BaseModel):
    value: float | None = Field(description="The number exactly as written, or null if not stated.")
    source_id: str | None = Field(description="Id of the source that states it, e.g. src-A.")
    snippet: str | None = Field(description="Verbatim text from the source that supports the value.")
    locator: str | None = Field(description="Where in the source: 'line 3', 'page 2', '00:14-00:22'.")
    confidence: float = Field(description="0..1. >=0.85 only if number and unit are written together.")


class RawStr(BaseModel):
    value: str | None = Field(description="The value, or null if not stated.")
    source_id: str | None = Field(description="Id of the source that states it, e.g. src-A.")
    snippet: str | None = Field(description="Verbatim text from the source that supports the value.")
    locator: str | None = Field(description="Where in the source: 'line 3', 'page 2', '00:14-00:22'.")
    confidence: float = Field(description="0..1 confidence.")


class RawQuote(BaseModel):
    supplier_name: RawStr
    material: RawStr
    grade: RawStr
    spec: RawStr
    price: RawNum
    price_unit: RawStr
    freight: RawNum
    freight_basis: RawStr
    gst_rate_pct: RawNum
    payment_days: RawNum
    language_detected: str = Field(description="One of: en, hi, kn, other.")
    notes: list[str] = Field(description="Short notes, e.g. 'price stated as a range 58-60'.")


class RawTranscript(BaseModel):
    source_id: str
    transcript: str = Field(description="Verbatim text read from this source (OCR or speech transcript).")


class RawExtraction(BaseModel):
    transcripts: list[RawTranscript]
    quotes: list[RawQuote]


def empty_num() -> RawNum:
    return RawNum(value=None, source_id=None, snippet=None, locator=None, confidence=0.0)


def empty_str() -> RawStr:
    return RawStr(value=None, source_id=None, snippet=None, locator=None, confidence=0.0)
