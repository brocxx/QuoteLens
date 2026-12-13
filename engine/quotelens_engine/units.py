"""R1: Deterministic unit normalisation for price and freight."""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

from quotelens_engine.models import Provenance, QuoteInput, Unit

WEIGHT_TO_KG_DIVISOR: dict[Unit, Decimal] = {
    "g": Decimal("0.001"),       # price_per_g / 0.001 = price_per_kg (* 1000)
    "kg": Decimal("1"),
    "quintal": Decimal("100"),   # price_per_quintal / 100 = price_per_kg
    "tonne": Decimal("1000"),    # price_per_tonne / 1000 = price_per_kg
}

NON_WEIGHT_UNITS: set[Unit] = {"metre", "piece"}


@dataclass(frozen=True)
class NormalisedQuoteInputs:
    quote_id: str
    price_lo: Decimal
    price_hi: Decimal
    price_provenance: Provenance
    freight_lo: Decimal | None
    freight_hi: Decimal | None
    freight_provenance: Provenance | None
    unit_convertible: bool
    unit_note: str | None


@dataclass(frozen=True)
class NormalisationResult:
    by_quote_id: dict[str, NormalisedQuoteInputs]
    warnings: list[str]
    audit_detail: str


def _is_quote_convertible_to_kg(quote: QuoteInput) -> bool:
    if quote.price.unit in WEIGHT_TO_KG_DIVISOR:
        return True
    return quote.price.kg_per_unit is not None


def normalise_quotes(
    quotes: list[QuoteInput],
    order_qty_kg: Decimal,
) -> NormalisationResult:
    """Normalise quote prices to Rs/kg (or shared non-weight unit) and freight to Rs/kg."""
    warnings: list[str] = []

    # Check if all quotes share the exact same non-weight unit without kg_per_unit
    non_weight_unconvertible = [
        q.price.unit
        for q in quotes
        if q.price.unit in NON_WEIGHT_UNITS and q.price.kg_per_unit is None
    ]
    shared_non_weight_unit: Unit | None = None
    if len(non_weight_unconvertible) == len(quotes) and len(set(non_weight_unconvertible)) == 1:
        shared_non_weight_unit = non_weight_unconvertible[0]
        warnings.append(f"non-weight unit; interpret as per {shared_non_weight_unit}")

    by_quote_id: dict[str, NormalisedQuoteInputs] = {}
    conversions_applied: list[str] = []

    for q in quotes:
        unit = q.price.unit
        raw_lo = q.price.value.lo
        raw_hi = q.price.value.hi

        if unit in WEIGHT_TO_KG_DIVISOR:
            divisor = WEIGHT_TO_KG_DIVISOR[unit]
            price_lo = raw_lo / divisor
            price_hi = raw_hi / divisor
            convertible = True
            unit_note = None if unit == "kg" else f"price converted from per {unit} to per kg"
            if unit != "kg":
                conversions_applied.append(f"{q.quote_id} price ({unit}->kg)")
        elif q.price.kg_per_unit is not None:
            price_lo = raw_lo / q.price.kg_per_unit
            price_hi = raw_hi / q.price.kg_per_unit
            convertible = True
            unit_note = f"price converted from per {unit} using kg_per_unit={q.price.kg_per_unit}"
            conversions_applied.append(f"{q.quote_id} price ({unit}->kg)")
        elif shared_non_weight_unit is not None:
            price_lo = raw_lo
            price_hi = raw_hi
            convertible = True
            unit_note = f"non-weight unit per {shared_non_weight_unit}"
        else:
            price_lo = raw_lo
            price_hi = raw_hi
            convertible = False
            unit_note = f"unit {unit} not convertible to kg without kg_per_unit"

        if q.freight is not None:
            f_lo = q.freight.value.lo
            f_hi = q.freight.value.hi
            if q.freight.basis == "per_kg":
                freight_lo, freight_hi = f_lo, f_hi
            elif q.freight.basis == "per_tonne":
                freight_lo = f_lo / Decimal("1000")
                freight_hi = f_hi / Decimal("1000")
                conversions_applied.append(f"{q.quote_id} freight (per_tonne->per_kg)")
            else:  # per_order
                freight_lo = f_lo / order_qty_kg
                freight_hi = f_hi / order_qty_kg
                conversions_applied.append(f"{q.quote_id} freight (per_order->per_kg)")
            freight_prov: Provenance | None = q.freight.value.provenance
        else:
            freight_lo = None
            freight_hi = None
            freight_prov = None

        by_quote_id[q.quote_id] = NormalisedQuoteInputs(
            quote_id=q.quote_id,
            price_lo=price_lo,
            price_hi=price_hi,
            price_provenance=q.price.value.provenance,
            freight_lo=freight_lo,
            freight_hi=freight_hi,
            freight_provenance=freight_prov,
            unit_convertible=convertible,
            unit_note=unit_note,
        )

    if conversions_applied:
        audit_detail = "Applied unit conversions: " + ", ".join(conversions_applied) + "."
    elif shared_non_weight_unit is not None:
        audit_detail = f"All quotes use {shared_non_weight_unit}; no weight conversion applied."
    else:
        audit_detail = "All prices already per kg. No conversion applied."

    return NormalisationResult(
        by_quote_id=by_quote_id,
        warnings=warnings,
        audit_detail=audit_detail,
    )
