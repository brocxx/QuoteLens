"""Pydantic v2 mirror of the frozen QuoteLens engine contract."""

from __future__ import annotations

import math
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Annotated, Any, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, PlainSerializer, model_validator

QUANTIZE_4 = Decimal("0.0001")


def _parse_decimal(value: Any) -> Decimal:
    if isinstance(value, bool):
        raise ValueError("Boolean is not a valid decimal")
    if isinstance(value, Decimal):
        if not value.is_finite():
            raise ValueError("Non-finite Decimal is not allowed")
        return value
    if isinstance(value, int):
        return Decimal(value)
    if isinstance(value, float):
        if not math.isfinite(value):
            raise ValueError("Non-finite float is not allowed")
        return Decimal(str(value))
    if isinstance(value, str):
        try:
            parsed = Decimal(value.strip())
        except InvalidOperation as exc:
            raise ValueError(f"Invalid decimal string: {value!r}") from exc
        if not parsed.is_finite():
            raise ValueError("Non-finite Decimal is not allowed")
        return parsed
    raise ValueError(f"Cannot parse {type(value).__name__} as Decimal")


def _serialize_decimal_json(value: Decimal) -> int | float:
    rounded = value.quantize(QUANTIZE_4, rounding=ROUND_HALF_UP)
    if rounded == 0:
        return 0
    if rounded == rounded.to_integral_value():
        return int(rounded)
    return float(rounded.normalize())


ContractDecimal = Annotated[
    Decimal,
    BeforeValidator(_parse_decimal),
    PlainSerializer(_serialize_decimal_json, return_type=float, when_used="json"),
]

Unit = Literal["g", "kg", "quintal", "tonne", "metre", "piece"]
Basis = Literal["cash_outflow", "net_cost", "financing_adjusted"]
FreightBasis = Literal["per_kg", "per_tonne", "per_order"]
ProvenanceKind = Literal["document", "past_invoice", "rate_card", "owner_input"]
ComparabilityStatus = Literal["comparable", "incompatible", "underspecified"]
QuoteStatus = Literal["candidate", "dominated", "excluded"]
UnknownField = Literal["price", "freight", "gst_rate_pct", "payment_days"]


class ContractModel(BaseModel):
    """Base model enforcing strict contract fields."""

    model_config = ConfigDict(extra="forbid")


class Provenance(ContractModel):
    kind: ProvenanceKind
    ref: str
    snippet: str | None = None


class Interval(ContractModel):
    lo: ContractDecimal
    hi: ContractDecimal
    provenance: Provenance

    @model_validator(mode="after")
    def _validate_bounds(self) -> Interval:
        if self.lo < 0 or self.hi < 0:
            raise ValueError("Interval bounds must be non-negative")
        if self.lo > self.hi:
            raise ValueError(f"Interval lo ({self.lo}) must be <= hi ({self.hi})")
        return self


class Range(ContractModel):
    lo: ContractDecimal
    hi: ContractDecimal

    @model_validator(mode="after")
    def _validate_bounds(self) -> Range:
        if self.lo > self.hi:
            raise ValueError(f"Range lo ({self.lo}) must be <= hi ({self.hi})")
        return self


class PriceInput(ContractModel):
    value: Interval
    unit: Unit
    kg_per_unit: ContractDecimal | None = None

    @model_validator(mode="after")
    def _validate_kg_per_unit(self) -> PriceInput:
        if self.kg_per_unit is not None and self.kg_per_unit <= 0:
            raise ValueError("kg_per_unit must be > 0")
        return self


class FreightInput(ContractModel):
    value: Interval
    basis: FreightBasis


class QuoteInput(ContractModel):
    quote_id: str = Field(min_length=1)
    supplier_name: str
    material: str
    grade: str | None = None
    spec: str | None = None
    price: PriceInput
    freight: FreightInput | None = None
    gst_rate_pct: Interval | None = None
    payment_days: Interval | None = None
    comparability_override: Literal["comparable"] | None = None

    @model_validator(mode="after")
    def _validate_ranges(self) -> QuoteInput:
        if self.gst_rate_pct is not None and self.gst_rate_pct.hi > Decimal("100"):
            raise ValueError("gst_rate_pct must be <= 100")
        return self


class OwnerProfile(ContractModel):
    cost_of_capital_pct_annual: ContractDecimal
    itc_eligible: bool

    @model_validator(mode="after")
    def _validate_owner(self) -> OwnerProfile:
        if self.cost_of_capital_pct_annual < 0:
            raise ValueError("cost_of_capital_pct_annual must be >= 0")
        return self


class AnalyzeRequest(ContractModel):
    request_id: str
    material_label: str
    order_qty_kg: ContractDecimal
    basis: Basis = "net_cost"
    required_grade: str | None = None
    owner: OwnerProfile
    quotes: list[QuoteInput] = Field(min_length=1)
    sensitivity_widen_pct: ContractDecimal = Decimal("20")
    tie_epsilon: ContractDecimal = Decimal("0.005")

    @model_validator(mode="after")
    def _validate_request(self) -> AnalyzeRequest:
        if self.order_qty_kg <= 0:
            raise ValueError("order_qty_kg must be > 0")
        if self.sensitivity_widen_pct < 0:
            raise ValueError("sensitivity_widen_pct must be >= 0")
        if self.tie_epsilon < 0:
            raise ValueError("tie_epsilon must be >= 0")
        seen_ids: set[str] = set()
        for quote in self.quotes:
            if quote.quote_id in seen_ids:
                raise ValueError(f"Duplicate quote_id: {quote.quote_id!r}")
            seen_ids.add(quote.quote_id)
        return self


class Components(ContractModel):
    price: ContractDecimal
    freight: ContractDecimal
    tax_effect: ContractDecimal
    terms_effect: ContractDecimal


class ComparabilityItem(ContractModel):
    quote_id: str
    status: ComparabilityStatus
    reasons: list[str]


class CostViews(ContractModel):
    cash_outflow: Range | None = None
    net_cost: Range | None = None
    financing_adjusted: Range | None = None


class InputUsed(ContractModel):
    field: UnknownField
    lo: ContractDecimal
    hi: ContractDecimal
    provenance: Provenance


class QuoteCost(ContractModel):
    quote_id: str
    supplier_name: str
    status: QuoteStatus
    cost: Range | None = None
    at_lo: Components | None = None
    at_hi: Components | None = None
    views: CostViews
    dominated_by: str | None = None
    max_regret: ContractDecimal | None = None
    exclusion_reasons: list[str]
    inputs_used: list[InputUsed]


class InterimPick(ContractModel):
    quote_id: str
    supplier_name: str
    max_regret: ContractDecimal
    tied_with: list[str]
    tie_note: str | None = None


class Clarification(ContractModel):
    rank: int
    quote_id: str
    supplier_name: str
    field: UnknownField
    current_interval: Range
    residual_regret_if_resolved: ContractDecimal
    regret_reduction: ContractDecimal
    flip_threshold: ContractDecimal | None = None
    flip_note: str
    decision_changes: bool


class SensitivityPick(ContractModel):
    label: str
    quote_id: str | None = None


class Sensitivity(ContractModel):
    widen_pct: ContractDecimal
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
    currency: Literal["INR"] = "INR"
    unit: Literal["per_kg"] = "per_kg"
    comparability: list[ComparabilityItem]
    costs: list[QuoteCost]
    interim_pick: InterimPick | None = None
    clarifications: list[Clarification]
    sensitivity: Sensitivity
    ties: list[TieGroup]
    stable: bool
    unbounded_unknowns: list[UnboundedUnknown]
    audit: list[AuditStep]
    warnings: list[str]


class ApiErrorDetail(ContractModel):
    code: str
    message: str
    details: Any | None = None


class ApiError(ContractModel):
    error: ApiErrorDetail
