"""Pydantic v2 mirror of the AI-side types in the frozen contract (contracts/schema.ts).

Field names are exactly as in the contract. Every model forbids extra keys.
`AnalyzeResult` is mirrored too, because `/api/draft` and `/api/explain` receive engine output.
"""

from __future__ import annotations

import math
from typing import Annotated, Any, ClassVar, Generic, Literal, TypeVar

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    PlainSerializer,
    SerializerFunctionWrapHandler,
    field_validator,
    model_serializer,
    model_validator,
)


def _json_number(value: float) -> int | float:
    """Emit integral floats as JSON integers (60 rather than 60.0), like the fixtures."""
    if isinstance(value, float) and value.is_integer() and abs(value) < 2**53:
        return int(value)
    return value


def _finite(value: float) -> float:
    if not math.isfinite(value):
        raise ValueError("number must be finite")
    return value


Number = Annotated[float, PlainSerializer(_json_number, return_type=Any, when_used="json")]

Unit = Literal["g", "kg", "quintal", "tonne", "metre", "piece"]
Basis = Literal["cash_outflow", "net_cost", "financing_adjusted"]
Lang = Literal["en", "hi", "kn"]
FreightBasis = Literal["per_kg", "per_tonne", "per_order"]
ClarField = Literal["price", "freight", "gst_rate_pct", "payment_days"]
ProviderName = Literal["lyzr", "gemini", "mock"]
SourceKind = Literal["image", "pdf", "audio", "text"]


class ContractModel(BaseModel):
    """Base for every contract model: unknown keys are rejected.

    Fields listed in `_omit_if_none` are optional (`name?:`) in the TypeScript contract,
    so they are left out of the JSON instead of being emitted as `null`.
    """

    model_config = ConfigDict(extra="forbid")
    _omit_if_none: ClassVar[frozenset[str]] = frozenset()

    @model_serializer(mode="wrap")
    def _drop_optional_nones(self, handler: SerializerFunctionWrapHandler) -> Any:
        data = handler(self)
        if self._omit_if_none and isinstance(data, dict):
            for key in self._omit_if_none:
                if key in data and data[key] is None:
                    del data[key]
        return data


# ---------------------------------------------------------------- primitives


class Provenance(ContractModel):
    _omit_if_none = frozenset({"snippet"})
    kind: Literal["document", "past_invoice", "rate_card", "owner_input"]
    ref: str
    snippet: str | None = None


class Range(ContractModel):
    lo: Number
    hi: Number

    @model_validator(mode="after")
    def _ordered(self) -> Range:
        _finite(self.lo)
        _finite(self.hi)
        if self.lo > self.hi:
            raise ValueError("lo must be <= hi")
        return self


# ---------------------------------------------------------------- engine output (input to draft/explain)


class Components(ContractModel):
    price: Number
    freight: Number
    tax_effect: Number
    terms_effect: Number


class ComparabilityItem(ContractModel):
    quote_id: str
    status: Literal["comparable", "incompatible", "underspecified"]
    reasons: list[str]


class CostViews(ContractModel):
    cash_outflow: Range | None
    net_cost: Range | None
    financing_adjusted: Range | None


class InputUsed(ContractModel):
    field: ClarField
    lo: Number
    hi: Number
    provenance: Provenance


class QuoteCost(ContractModel):
    quote_id: str
    supplier_name: str
    status: Literal["candidate", "dominated", "excluded"]
    cost: Range | None
    at_lo: Components | None
    at_hi: Components | None
    views: CostViews
    dominated_by: str | None
    max_regret: Number | None
    exclusion_reasons: list[str]
    inputs_used: list[InputUsed]


class InterimPick(ContractModel):
    quote_id: str
    supplier_name: str
    max_regret: Number
    tied_with: list[str]
    tie_note: str | None


class Clarification(ContractModel):
    rank: int
    quote_id: str
    supplier_name: str
    field: ClarField
    current_interval: Range
    residual_regret_if_resolved: Number
    regret_reduction: Number
    flip_threshold: Number | None
    flip_note: str
    decision_changes: bool


class SensitivityPick(ContractModel):
    label: str
    quote_id: str | None


class Sensitivity(ContractModel):
    widen_pct: Number
    picks_under_widening: list[SensitivityPick]
    pick_stable: bool
    fragile: bool


class TieGroup(ContractModel):
    quote_ids: list[str]
    note: str


class UnboundedUnknown(ContractModel):
    quote_id: str
    field: str
    reason: str


class AuditStep(ContractModel):
    step: str
    detail: str


class AnalyzeResult(ContractModel):
    request_id: str
    basis: Basis
    currency: Literal["INR"]
    unit: Literal["per_kg"]
    comparability: list[ComparabilityItem]
    costs: list[QuoteCost]
    interim_pick: InterimPick | None
    clarifications: list[Clarification]
    sensitivity: Sensitivity
    ties: list[TieGroup]
    stable: bool
    unbounded_unknowns: list[UnboundedUnknown]
    audit: list[AuditStep]
    warnings: list[str]


# ---------------------------------------------------------------- extraction

T = TypeVar("T")


class SourceRef(ContractModel):
    _omit_if_none = frozenset({"locator"})
    source_id: str
    snippet: str
    locator: str | None = None


class ExtractField(ContractModel, Generic[T]):
    """Contract `Field<T>`. Named ExtractField to avoid clashing with pydantic.Field."""

    value: T | None
    confidence: float = Field(ge=0.0, le=1.0)
    source: SourceRef | None
    needs_review: bool


class ExtractedQuote(ContractModel):
    quote_id: str
    supplier_name: ExtractField[str]
    material: ExtractField[str]
    grade: ExtractField[str]
    spec: ExtractField[str]
    price: ExtractField[Number]
    price_unit: ExtractField[Unit]
    freight: ExtractField[Number]
    freight_basis: ExtractField[FreightBasis]
    gst_rate_pct: ExtractField[Number]
    payment_days: ExtractField[Number]
    language_detected: Literal["en", "hi", "kn", "other"]
    overall_confidence: float = Field(ge=0.0, le=1.0)


class SourceInfo(ContractModel):
    source_id: str
    filename: str
    mime: str
    kind: SourceKind
    text_preview: str | None


class ExtractedBatch(ContractModel):
    batch_id: str
    sources: list[SourceInfo]
    quotes: list[ExtractedQuote]
    warnings: list[str]


# ---------------------------------------------------------------- reply parsing


class PendingField(ContractModel):
    quote_id: str
    field: ClarField


class ParseReplyRequest(ContractModel):
    _omit_if_none = frozenset({"supplier_language"})
    reply_text: str
    pending: PendingField
    supplier_language: Lang | None = None


class ReplyUpdate(ContractModel):
    _omit_if_none = frozenset({"freight_basis"})
    quote_id: str
    field: str
    lo: Number
    hi: Number
    freight_basis: FreightBasis | None = None
    verbatim_snippet: str
    confidence: float = Field(ge=0.0, le=1.0)
    needs_review: bool


class ParseReplyResponse(ContractModel):
    updates: list[ReplyUpdate]
    note: str | None


# ---------------------------------------------------------------- drafting


class SupplierInfo(ContractModel):
    _omit_if_none = frozenset({"contact_name"})
    name: str
    preferred_language: Lang
    contact_name: str | None = None


class QuotedFigure(ContractModel):
    label: str
    value: Number

    @field_validator("value")
    @classmethod
    def _finite_value(cls, v: float) -> float:
        return _finite(v)


class DraftRequest(ContractModel):
    clarification: Clarification
    supplier: SupplierInfo
    owner_name: str
    material_label: str
    supplier_quoted_figures: list[QuotedFigure]


class GuardrailResult(ContractModel):
    passed: bool
    issues: list[str]


class DraftResponse(ContractModel):
    draft_id: str
    language: Lang
    message_native: str
    message_english: str
    needs_owner_approval: Literal[True] = True
    guardrail: GuardrailResult
    provider: ProviderName


# ---------------------------------------------------------------- explain


class ExplainRequest(ContractModel):
    result: AnalyzeResult
    language: Lang


class ExplainResponse(ContractModel):
    headline: str
    bullets: list[str]
    guardrail: GuardrailResult
    provider: ProviderName


# ---------------------------------------------------------------- errors


class ApiErrorDetail(ContractModel):
    _omit_if_none = frozenset({"details"})
    code: str
    message: str
    details: Any | None = None


class ApiError(ContractModel):
    error: ApiErrorDetail
