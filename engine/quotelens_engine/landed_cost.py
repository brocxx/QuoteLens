"""R3: Deterministic Indian landed-cost calculation with Decimal arithmetic."""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal, localcontext

from quotelens_engine.models import (
    Basis,
    ComparabilityItem,
    Components,
    CostViews,
    InputUsed,
    OwnerProfile,
    QuoteCost,
    QuoteInput,
    Range,
    UnboundedUnknown,
)
from quotelens_engine.units import NormalisedQuoteInputs

DECIMAL_PRECISION = 28
HUNDRED = Decimal("100")
DAYS_IN_YEAR = Decimal("365")


@dataclass(frozen=True)
class LandedCostResult:
    costs: list[QuoteCost]
    unbounded_unknowns: list[UnboundedUnknown]
    audit_detail: str


def _compute_scenario(
    price: Decimal,
    freight: Decimal,
    gst_pct: Decimal | None,
    payment_days: Decimal | None,
    basis: Basis,
    owner: OwnerProfile,
) -> tuple[Decimal, Components]:
    """Compute landed cost and component breakdown for a single scenario point."""
    with localcontext() as ctx:
        ctx.prec = DECIMAL_PRECISION
        base = price + freight

        if basis == "cash_outflow" or not owner.itc_eligible:
            assert gst_pct is not None
            tax_effect = base * (gst_pct / HUNDRED)
        else:
            tax_effect = Decimal("0")

        net_cost_val = base + tax_effect

        if basis == "financing_adjusted":
            assert payment_days is not None
            r = owner.cost_of_capital_pct_annual
            discount_factor = Decimal("1") + (r / HUNDRED) * (payment_days / DAYS_IN_YEAR)
            fin_val = net_cost_val / discount_factor
            terms_effect = fin_val - net_cost_val
        else:
            terms_effect = Decimal("0")

        total = price + freight + tax_effect + terms_effect
        components = Components(
            price=price,
            freight=freight,
            tax_effect=tax_effect,
            terms_effect=terms_effect,
        )
        return total, components


def _compute_views(
    norm: NormalisedQuoteInputs,
    quote: QuoteInput,
    owner: OwnerProfile,
) -> CostViews:
    """Compute all 3 GST/terms views whenever their required inputs are available."""
    if not norm.unit_convertible or norm.freight_lo is None or norm.freight_hi is None:
        return CostViews(cash_outflow=None, net_cost=None, financing_adjusted=None)

    with localcontext() as ctx:
        ctx.prec = DECIMAL_PRECISION
        base_lo = norm.price_lo + norm.freight_lo
        base_hi = norm.price_hi + norm.freight_hi

        cash_outflow: Range | None = None
        if quote.gst_rate_pct is not None:
            g_lo = quote.gst_rate_pct.lo
            g_hi = quote.gst_rate_pct.hi
            cash_outflow = Range(
                lo=base_lo * (Decimal("1") + g_lo / HUNDRED),
                hi=base_hi * (Decimal("1") + g_hi / HUNDRED),
            )

        net_cost: Range | None = None
        if owner.itc_eligible:
            net_cost = Range(lo=base_lo, hi=base_hi)
        elif cash_outflow is not None:
            net_cost = cash_outflow

        financing_adjusted: Range | None = None
        if net_cost is not None and quote.payment_days is not None:
            r = owner.cost_of_capital_pct_annual
            d_lo = quote.payment_days.lo
            d_hi = quote.payment_days.hi
            # Cost decreases as payment_days increases: lo uses d_hi, hi uses d_lo
            factor_at_lo = Decimal("1") + (r / HUNDRED) * (d_hi / DAYS_IN_YEAR)
            factor_at_hi = Decimal("1") + (r / HUNDRED) * (d_lo / DAYS_IN_YEAR)
            financing_adjusted = Range(
                lo=net_cost.lo / factor_at_lo,
                hi=net_cost.hi / factor_at_hi,
            )

        return CostViews(
            cash_outflow=cash_outflow,
            net_cost=net_cost,
            financing_adjusted=financing_adjusted,
        )


def compute_landed_costs(
    quotes: list[QuoteInput],
    normalised: dict[str, NormalisedQuoteInputs],
    comparability: dict[str, ComparabilityItem],
    basis: Basis,
    owner: OwnerProfile,
) -> LandedCostResult:
    """Compute landed costs, views, inputs_used, and exclusions for all quotes."""
    costs: list[QuoteCost] = []
    unbounded_unknowns: list[UnboundedUnknown] = []

    needs_gst = basis == "cash_outflow" or not owner.itc_eligible
    needs_days = basis == "financing_adjusted"

    for q in quotes:
        norm = normalised[q.quote_id]
        comp = comparability[q.quote_id]
        exclusion_reasons: list[str] = []

        if not norm.unit_convertible:
            exclusion_reasons.append("unit_not_convertible")
        elif comp.status == "incompatible":
            exclusion_reasons.append("incompatible_spec")
        elif comp.status == "underspecified":
            exclusion_reasons.append("underspecified_spec")

        if norm.freight_lo is None or norm.freight_hi is None:
            exclusion_reasons.append("unbounded_freight")
            unbounded_unknowns.append(
                UnboundedUnknown(
                    quote_id=q.quote_id,
                    field="freight",
                    reason="freight is not stated",
                )
            )

        if needs_gst and q.gst_rate_pct is None:
            exclusion_reasons.append("unbounded_gst")
            unbounded_unknowns.append(
                UnboundedUnknown(
                    quote_id=q.quote_id,
                    field="gst_rate_pct",
                    reason=(
                        f"gst_rate_pct is required for basis={basis} "
                        f"with itc_eligible={owner.itc_eligible}"
                    ),
                )
            )

        if needs_days and q.payment_days is None:
            exclusion_reasons.append("unbounded_payment_days")
            unbounded_unknowns.append(
                UnboundedUnknown(
                    quote_id=q.quote_id,
                    field="payment_days",
                    reason="payment_days is required for basis=financing_adjusted",
                )
            )

        inputs_used: list[InputUsed] = [
            InputUsed(
                field="price",
                lo=norm.price_lo,
                hi=norm.price_hi,
                provenance=norm.price_provenance,
            )
        ]
        if (
            norm.freight_lo is not None
            and norm.freight_hi is not None
            and norm.freight_provenance is not None
        ):
            inputs_used.append(
                InputUsed(
                    field="freight",
                    lo=norm.freight_lo,
                    hi=norm.freight_hi,
                    provenance=norm.freight_provenance,
                )
            )
        if needs_gst and q.gst_rate_pct is not None:
            inputs_used.append(
                InputUsed(
                    field="gst_rate_pct",
                    lo=q.gst_rate_pct.lo,
                    hi=q.gst_rate_pct.hi,
                    provenance=q.gst_rate_pct.provenance,
                )
            )
        if needs_days and q.payment_days is not None:
            inputs_used.append(
                InputUsed(
                    field="payment_days",
                    lo=q.payment_days.lo,
                    hi=q.payment_days.hi,
                    provenance=q.payment_days.provenance,
                )
            )

        views = _compute_views(norm, q, owner)

        if exclusion_reasons:
            costs.append(
                QuoteCost(
                    quote_id=q.quote_id,
                    supplier_name=q.supplier_name,
                    status="excluded",
                    cost=None,
                    at_lo=None,
                    at_hi=None,
                    views=views,
                    dominated_by=None,
                    max_regret=None,
                    exclusion_reasons=exclusion_reasons,
                    inputs_used=inputs_used,
                )
            )
            continue

        assert norm.freight_lo is not None and norm.freight_hi is not None
        g_lo = q.gst_rate_pct.lo if q.gst_rate_pct is not None else None
        g_hi = q.gst_rate_pct.hi if q.gst_rate_pct is not None else None
        d_lo = q.payment_days.lo if q.payment_days is not None else None
        d_hi = q.payment_days.hi if q.payment_days is not None else None

        # lo scenario: price.lo, freight.lo, g.lo, d.hi
        total_lo, at_lo = _compute_scenario(
            price=norm.price_lo,
            freight=norm.freight_lo,
            gst_pct=g_lo,
            payment_days=d_hi,
            basis=basis,
            owner=owner,
        )
        # hi scenario: price.hi, freight.hi, g.hi, d.lo
        total_hi, at_hi = _compute_scenario(
            price=norm.price_hi,
            freight=norm.freight_hi,
            gst_pct=g_hi,
            payment_days=d_lo,
            basis=basis,
            owner=owner,
        )

        costs.append(
            QuoteCost(
                quote_id=q.quote_id,
                supplier_name=q.supplier_name,
                status="candidate",
                cost=Range(lo=total_lo, hi=total_hi),
                at_lo=at_lo,
                at_hi=at_hi,
                views=views,
                dominated_by=None,
                max_regret=None,
                exclusion_reasons=[],
                inputs_used=inputs_used,
            )
        )

    itc_str = "true" if owner.itc_eligible else "false"
    if basis == "net_cost" and owner.itc_eligible:
        audit_detail = (
            f"basis={basis}, itc_eligible={itc_str}: tax_effect=0, terms_effect=0. "
            "Cost = price + freight."
        )
    elif basis == "cash_outflow":
        audit_detail = f"basis={basis}, itc_eligible={itc_str}: Cost = (price + freight) * (1 + gst/100)."
    elif basis == "net_cost":
        audit_detail = f"basis={basis}, itc_eligible={itc_str}: Cost = (price + freight) * (1 + gst/100)."
    else:
        audit_detail = (
            f"basis={basis}, itc_eligible={itc_str}, r={owner.cost_of_capital_pct_annual}%: "
            "Cost = net_cost / (1 + (r/100) * (payment_days/365))."
        )

    return LandedCostResult(
        costs=costs,
        unbounded_unknowns=unbounded_unknowns,
        audit_detail=audit_detail,
    )
