"""R7-R8: Clarification ranking, flip thresholds, and sensitivity widening."""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal, localcontext

from quotelens_engine.decision import run_decision
from quotelens_engine.landed_cost import (
    DAYS_IN_YEAR,
    DECIMAL_PRECISION,
    HUNDRED,
    _compute_scenario,
    compute_landed_costs,
)
from quotelens_engine.models import (
    AnalyzeRequest,
    Basis,
    Clarification,
    ComparabilityItem,
    InterimPick,
    Interval,
    OwnerProfile,
    QuoteCost,
    QuoteInput,
    Range,
    Sensitivity,
    SensitivityPick,
    UnknownField,
)
from quotelens_engine.units import NormalisedQuoteInputs

FIELD_ORDER: dict[UnknownField, int] = {
    "price": 0,
    "freight": 1,
    "gst_rate_pct": 2,
    "payment_days": 3,
}


@dataclass(frozen=True)
class ClarificationResult:
    clarifications: list[Clarification]
    audit_detail: str


@dataclass(frozen=True)
class SensitivityResult:
    sensitivity: Sensitivity
    audit_detail: str


def _fmt(val: Decimal) -> str:
    q = val.quantize(Decimal("0.0001"))
    if q == q.to_integral_value():
        return str(int(q))
    return str(q.normalize())


def _eval_quote_cost_with_field(
    norm: NormalisedQuoteInputs,
    quote: QuoteInput,
    field: UnknownField,
    x: Decimal,
    basis: Basis,
    owner: OwnerProfile,
) -> Decimal:
    """Evaluate quote landed cost holding all OTHER fields at their best-case (lo-cost) values."""
    price = x if field == "price" else norm.price_lo
    assert norm.freight_lo is not None
    freight = x if field == "freight" else norm.freight_lo
    gst = x if field == "gst_rate_pct" else (quote.gst_rate_pct.lo if quote.gst_rate_pct else None)
    days = x if field == "payment_days" else (quote.payment_days.hi if quote.payment_days else None)
    total, _ = _compute_scenario(
        price=price,
        freight=freight,
        gst_pct=gst,
        payment_days=days,
        basis=basis,
        owner=owner,
    )
    return total


def _bisect_threshold(
    norm: NormalisedQuoteInputs,
    quote: QuoteInput,
    field: UnknownField,
    lo: Decimal,
    hi: Decimal,
    target: Decimal,
    basis: Basis,
    owner: OwnerProfile,
) -> Decimal | None:
    """Find x in [lo, hi] where cost(x) == target via 80-iteration Decimal bisection."""
    with localcontext() as ctx:
        ctx.prec = DECIMAL_PRECISION
        f_lo = _eval_quote_cost_with_field(norm, quote, field, lo, basis, owner)
        f_hi = _eval_quote_cost_with_field(norm, quote, field, hi, basis, owner)
        decreasing = field == "payment_days"

        if not decreasing:
            if target < f_lo or target > f_hi:
                return None
        else:
            if target > f_lo or target < f_hi:
                return None

        a, b = lo, hi
        for _ in range(80):
            mid = (a + b) / Decimal("2")
            f_mid = _eval_quote_cost_with_field(norm, quote, field, mid, basis, owner)
            if not decreasing:
                if f_mid < target:
                    a = mid
                else:
                    b = mid
            else:
                if f_mid > target:
                    a = mid
                else:
                    b = mid
        return (a + b) / Decimal("2")


def _format_flip_note(
    quote: QuoteCost,
    field: UnknownField,
    threshold: Decimal | None,
    rival: QuoteCost | None,
    rival_target_cost: Decimal | None,
    lo: Decimal,
    hi: Decimal,
    pick_regret: Decimal,
    residual: Decimal,
    is_pick: bool,
) -> str:
    if threshold is not None and rival is not None and rival_target_cost is not None:
        t_str = _fmt(threshold)
        c_str = _fmt(rival_target_cost)
        if not is_pick:
            if field == "freight":
                return (
                    f"{quote.supplier_name} wins only if its freight is below Rs {t_str}/kg. "
                    f"At exactly Rs {t_str} it ties with {rival.supplier_name} (Rs {c_str}/kg delivered)."
                )
            if field == "price":
                return (
                    f"{quote.supplier_name} wins only if its price is below Rs {t_str}/kg. "
                    f"At exactly Rs {t_str} it ties with {rival.supplier_name} (Rs {c_str}/kg delivered)."
                )
            if field == "gst_rate_pct":
                return (
                    f"{quote.supplier_name} wins only if its GST rate is below {t_str}%. "
                    f"At exactly {t_str}% it ties with {rival.supplier_name} (Rs {c_str}/kg delivered)."
                )
            return (
                f"{quote.supplier_name} wins only if its payment terms exceed {t_str} days. "
                f"At exactly {t_str} days it ties with {rival.supplier_name} (Rs {c_str}/kg delivered)."
            )
        else:
            if field == "freight":
                return (
                    f"{quote.supplier_name} stays ahead if its freight is below Rs {t_str}/kg. "
                    f"At Rs {t_str}/kg it ties {rival.supplier_name}'s best case (Rs {c_str}/kg)."
                )
            if field == "price":
                return (
                    f"{quote.supplier_name} stays ahead if its price is below Rs {t_str}/kg. "
                    f"At Rs {t_str}/kg it ties {rival.supplier_name}'s best case (Rs {c_str}/kg)."
                )
            if field == "gst_rate_pct":
                return (
                    f"{quote.supplier_name} stays ahead if its GST rate is below {t_str}%. "
                    f"At {t_str}% it ties {rival.supplier_name}'s best case (Rs {c_str}/kg)."
                )
            return (
                f"{quote.supplier_name} stays ahead if its payment terms exceed {t_str} days. "
                f"At {t_str} days it ties {rival.supplier_name}'s best case (Rs {c_str}/kg)."
            )

    return (
        f"Resolving {quote.supplier_name}'s {field} within [{_fmt(lo)}, {_fmt(hi)}] "
        f"changes worst-case regret from {_fmt(pick_regret)} to {_fmt(residual)}."
    )


def _with_fixed_normalised_field(
    norm: NormalisedQuoteInputs,
    quote: QuoteInput,
    field: UnknownField,
    val: Decimal,
) -> tuple[NormalisedQuoteInputs, QuoteInput]:
    if field == "price":
        return (
            NormalisedQuoteInputs(
                quote_id=norm.quote_id,
                price_lo=val,
                price_hi=val,
                price_provenance=norm.price_provenance,
                freight_lo=norm.freight_lo,
                freight_hi=norm.freight_hi,
                freight_provenance=norm.freight_provenance,
                unit_convertible=norm.unit_convertible,
                unit_note=norm.unit_note,
            ),
            quote,
        )
    if field == "freight":
        return (
            NormalisedQuoteInputs(
                quote_id=norm.quote_id,
                price_lo=norm.price_lo,
                price_hi=norm.price_hi,
                price_provenance=norm.price_provenance,
                freight_lo=val,
                freight_hi=val,
                freight_provenance=norm.freight_provenance,
                unit_convertible=norm.unit_convertible,
                unit_note=norm.unit_note,
            ),
            quote,
        )
    if field == "gst_rate_pct":
        assert quote.gst_rate_pct is not None
        fixed_q = quote.model_copy(
            update={
                "gst_rate_pct": Interval(lo=val, hi=val, provenance=quote.gst_rate_pct.provenance)
            }
        )
        return norm, fixed_q
    assert quote.payment_days is not None
    fixed_q = quote.model_copy(
        update={
            "payment_days": Interval(lo=val, hi=val, provenance=quote.payment_days.provenance)
        }
    )
    return norm, fixed_q


def rank_clarifications(
    req: AnalyzeRequest,
    normalised: dict[str, NormalisedQuoteInputs],
    comparability: dict[str, ComparabilityItem],
    costs: list[QuoteCost],
    interim_pick: InterimPick | None,
) -> ClarificationResult:
    """Rank uncertain intervals among candidate quotes by residual worst-case regret."""
    if interim_pick is None:
        return ClarificationResult(
            clarifications=[],
            audit_detail="No interim pick; no clarifications ranked.",
        )

    needs_gst = req.basis == "cash_outflow" or not req.owner.itc_eligible
    needs_days = req.basis == "financing_adjusted"
    relevant_fields: list[UnknownField] = ["price", "freight"]
    if needs_gst:
        relevant_fields.append("gst_rate_pct")
    if needs_days:
        relevant_fields.append("payment_days")

    quote_by_id = {q.quote_id: q for q in req.quotes}
    cost_by_id = {c.quote_id: c for c in costs}
    pick_cost = cost_by_id[interim_pick.quote_id]
    candidates = [c for c in costs if c.status == "candidate" and c.cost is not None]

    raw_items: list[tuple[tuple[Decimal, Decimal, str, int], Clarification]] = []
    uncertain_count = 0  # relevant non-exact intervals among candidates, for the audit wording
    # (quote_id, field) -> (rival target cost, candidate cost lo, candidate cost hi), for the audit
    threshold_context: dict[tuple[str, str], tuple[Decimal, Decimal, Decimal]] = {}

    for c in candidates:
        q = quote_by_id[c.quote_id]
        norm = normalised[c.quote_id]
        for field in relevant_fields:
            if field == "price":
                lo, hi = norm.price_lo, norm.price_hi
            elif field == "freight":
                assert norm.freight_lo is not None and norm.freight_hi is not None
                lo, hi = norm.freight_lo, norm.freight_hi
            elif field == "gst_rate_pct":
                if q.gst_rate_pct is None:
                    continue
                lo, hi = q.gst_rate_pct.lo, q.gst_rate_pct.hi
            else:
                if q.payment_days is None:
                    continue
                lo, hi = q.payment_days.lo, q.payment_days.hi

            if hi - lo <= 0:
                continue
            uncertain_count += 1

            # Evaluate fixing u = lo and u = hi
            endpoint_regrets: list[Decimal] = []
            endpoint_picks: list[str | None] = []
            for v in (lo, hi):
                mod_norm, mod_q = _with_fixed_normalised_field(norm, q, field, v)
                new_norm_map = dict(normalised)
                new_norm_map[c.quote_id] = mod_norm
                new_quotes = [mod_q if item.quote_id == c.quote_id else item for item in req.quotes]
                new_landed = compute_landed_costs(
                    new_quotes, new_norm_map, comparability, req.basis, req.owner
                )
                new_dec = run_decision(new_landed.costs, req.tie_epsilon)
                if new_dec.interim_pick is not None:
                    endpoint_regrets.append(new_dec.interim_pick.max_regret)
                    endpoint_picks.append(new_dec.interim_pick.quote_id)
                else:
                    endpoint_regrets.append(Decimal("0"))
                    endpoint_picks.append(None)

            residual = max(endpoint_regrets)
            reduction = max(Decimal("0"), interim_pick.max_regret - residual)
            decision_changes = (
                endpoint_picks[0] != endpoint_picks[1]
                or endpoint_picks[0] != interim_pick.quote_id
                or endpoint_picks[1] != interim_pick.quote_id
            )

            if not (decision_changes or reduction > req.tie_epsilon):
                continue

            # Flip threshold
            is_pick = c.quote_id == interim_pick.quote_id
            rival: QuoteCost | None = None
            target_cost: Decimal | None = None
            if not is_pick and pick_cost.cost is not None:
                rival = pick_cost
                target_cost = pick_cost.cost.hi
            else:
                rivals = [
                    other
                    for other in costs
                    if other.status != "excluded"
                    and other.quote_id != c.quote_id
                    and other.cost is not None
                ]
                if rivals:
                    rival = min(rivals, key=lambda r: (r.cost.lo if r.cost else Decimal("0"), r.quote_id))
                    assert rival.cost is not None
                    target_cost = rival.cost.lo

            threshold: Decimal | None = None
            if target_cost is not None:
                threshold = _bisect_threshold(
                    norm, q, field, lo, hi, target_cost, req.basis, req.owner
                )

            if target_cost is not None and c.cost is not None:
                threshold_context[(c.quote_id, field)] = (target_cost, c.cost.lo, c.cost.hi)

            flip_note = _format_flip_note(
                quote=c,
                field=field,
                threshold=threshold,
                rival=rival,
                rival_target_cost=target_cost,
                lo=lo,
                hi=hi,
                pick_regret=interim_pick.max_regret,
                residual=residual,
                is_pick=is_pick,
            )

            clar = Clarification(
                rank=0,  # filled after sorting
                quote_id=c.quote_id,
                supplier_name=c.supplier_name,
                field=field,
                current_interval=Range(lo=lo, hi=hi),
                residual_regret_if_resolved=residual,
                regret_reduction=reduction,
                flip_threshold=threshold,
                flip_note=flip_note,
                decision_changes=decision_changes,
            )
            sort_key = (residual, -(hi - lo), c.quote_id, FIELD_ORDER[field])
            raw_items.append((sort_key, clar))

    raw_items.sort(key=lambda pair: pair[0])
    clarifications = [
        clar.model_copy(update={"rank": idx + 1})
        for idx, (_, clar) in enumerate(raw_items)
    ]

    if not clarifications:
        audit_detail = "No uncertain intervals remain that can change the pick or reduce regret."
    else:
        top = clarifications[0]
        interval_txt = (
            f"{top.quote_id} {top.field} "
            f"[{_fmt(top.current_interval.lo)},{_fmt(top.current_interval.hi)}]"
        )
        lead = (
            f"Only {interval_txt} is uncertain."
            if uncertain_count == 1
            else f"Top clarification: {interval_txt}."
        )
        audit_detail = (
            f"{lead} Resolving it drops worst-case regret from {_fmt(interim_pick.max_regret)} "
            f"to {_fmt(top.residual_regret_if_resolved)}."
            f"{_threshold_audit(top, threshold_context.get((top.quote_id, top.field)))}"
        )

    return ClarificationResult(clarifications=clarifications, audit_detail=audit_detail)


def _threshold_audit(
    top: Clarification, context: tuple[Decimal, Decimal, Decimal] | None
) -> str:
    """Audit text for the flip threshold.

    When the quote's cost moves one-for-one with the field (cost = base + x at both ends of the
    interval, e.g. per-kg freight on a net-cost basis), show the equation the threshold solves:
    "56 + x = 65, x = 9". Otherwise state the threshold alone.
    """
    if top.flip_threshold is None:
        return ""
    thr = top.flip_threshold
    if context is not None:
        target, cost_lo, cost_hi = context
        base = target - thr
        lo, hi = top.current_interval.lo, top.current_interval.hi
        tol = Decimal("0.0001")
        if abs(cost_lo - (base + lo)) <= tol and abs(cost_hi - (base + hi)) <= tol:
            return f" Flip threshold: {_fmt(base)} + x = {_fmt(target)}, x = {_fmt(thr)}."
    return f" Flip threshold: {_fmt(thr)}."


def _widen_interval(
    lo: Decimal, hi: Decimal, pct: Decimal, max_cap: Decimal | None = None
) -> tuple[Decimal, Decimal]:
    if hi <= lo:
        return lo, hi
    width = hi - lo
    delta = width * (pct / HUNDRED)
    new_lo = max(Decimal("0"), lo - delta)
    new_hi = hi + delta
    if max_cap is not None:
        new_hi = min(max_cap, new_hi)
    return new_lo, new_hi


def run_sensitivity(
    req: AnalyzeRequest,
    normalised: dict[str, NormalisedQuoteInputs],
    comparability: dict[str, ComparabilityItem],
    interim_pick: InterimPick | None,
) -> SensitivityResult:
    """R8: Widen non-exact intervals by sensitivity_widen_pct and check if pick holds."""
    pct = req.sensitivity_widen_pct
    as_stated_id = interim_pick.quote_id if interim_pick is not None else None

    widened_norm_map: dict[str, NormalisedQuoteInputs] = {}
    widened_quotes: list[QuoteInput] = []
    widened_any = False

    for q in req.quotes:
        norm = normalised[q.quote_id]
        p_lo, p_hi = _widen_interval(norm.price_lo, norm.price_hi, pct)
        if p_lo != norm.price_lo or p_hi != norm.price_hi:
            widened_any = True

        if norm.freight_lo is not None and norm.freight_hi is not None:
            f_lo, f_hi = _widen_interval(norm.freight_lo, norm.freight_hi, pct)
            if f_lo != norm.freight_lo or f_hi != norm.freight_hi:
                widened_any = True
        else:
            f_lo, f_hi = None, None

        widened_norm_map[q.quote_id] = NormalisedQuoteInputs(
            quote_id=norm.quote_id,
            price_lo=p_lo,
            price_hi=p_hi,
            price_provenance=norm.price_provenance,
            freight_lo=f_lo,
            freight_hi=f_hi,
            freight_provenance=norm.freight_provenance,
            unit_convertible=norm.unit_convertible,
            unit_note=norm.unit_note,
        )

        new_gst = q.gst_rate_pct
        if q.gst_rate_pct is not None and q.gst_rate_pct.hi > q.gst_rate_pct.lo:
            g_lo, g_hi = _widen_interval(q.gst_rate_pct.lo, q.gst_rate_pct.hi, pct, max_cap=HUNDRED)
            new_gst = Interval(lo=g_lo, hi=g_hi, provenance=q.gst_rate_pct.provenance)
            widened_any = True

        new_days = q.payment_days
        if q.payment_days is not None and q.payment_days.hi > q.payment_days.lo:
            d_lo, d_hi = _widen_interval(q.payment_days.lo, q.payment_days.hi, pct)
            new_days = Interval(lo=d_lo, hi=d_hi, provenance=q.payment_days.provenance)
            widened_any = True

        widened_quotes.append(
            q.model_copy(update={"gst_rate_pct": new_gst, "payment_days": new_days})
        )

    widened_landed = compute_landed_costs(
        widened_quotes, widened_norm_map, comparability, req.basis, req.owner
    )
    widened_dec = run_decision(widened_landed.costs, req.tie_epsilon)
    widened_id = widened_dec.interim_pick.quote_id if widened_dec.interim_pick is not None else None

    pick_stable = as_stated_id == widened_id
    pct_label = _fmt(pct)
    sensitivity = Sensitivity(
        widen_pct=pct,
        picks_under_widening=[
            SensitivityPick(label="as stated", quote_id=as_stated_id),
            SensitivityPick(label=f"bounds widened {pct_label}%", quote_id=widened_id),
        ],
        pick_stable=pick_stable,
        fragile=not pick_stable,
    )

    if not widened_any:
        audit_detail = f"No non-exact intervals to widen. Pick remains {as_stated_id}."
    else:
        widened_ranges = [
            f"{c.quote_id} [{_fmt(c.cost.lo)}, {_fmt(c.cost.hi)}]"
            for c in widened_landed.costs
            if c.cost is not None and (c.cost.hi > c.cost.lo)
        ]
        ranges_txt = ", ".join(widened_ranges) if widened_ranges else "none"
        status_txt = f"Pick remains {widened_id}." if pick_stable else f"Pick flips to {widened_id}."
        audit_detail = f"Widening interval widths by {pct_label}%: {ranges_txt}. {status_txt}"

    # Keep DAYS_IN_YEAR referenced only in landed_cost; no unused import
    _ = DAYS_IN_YEAR
    return SensitivityResult(sensitivity=sensitivity, audit_detail=audit_detail)
