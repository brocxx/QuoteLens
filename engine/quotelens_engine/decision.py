"""R4-R6: Dominance check, minimax regret, interim pick, and tie handling."""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

from quotelens_engine.models import InterimPick, QuoteCost, TieGroup


@dataclass(frozen=True)
class DecisionResult:
    costs: list[QuoteCost]
    interim_pick: InterimPick | None
    ties: list[TieGroup]
    warnings: list[str]
    dominance_audit: str
    regret_audit: str
    pick_audit: str


def _fmt(val: Decimal) -> str:
    q = val.quantize(Decimal("0.0001"))
    if q == q.to_integral_value():
        return str(int(q))
    return str(q.normalize())


def run_decision(
    costs: list[QuoteCost],
    tie_epsilon: Decimal,
) -> DecisionResult:
    """Run dominance (R4), max regret (R5), and interim pick / ties (R6)."""
    bounded = [c for c in costs if c.status != "excluded" and c.cost is not None]
    warnings: list[str] = []

    # R4: Dominance among comparable, bounded quotes
    dominators_sorted = sorted(
        bounded,
        key=lambda c: (c.cost.hi if c.cost is not None else Decimal("0"), c.quote_id),
    )

    updated_costs: list[QuoteCost] = []
    dom_pairs: list[str] = []

    for c in costs:
        if c.status == "excluded" or c.cost is None:
            updated_costs.append(c)
            continue

        dominated_by: str | None = None
        for j in dominators_sorted:
            if j.quote_id == c.quote_id or j.cost is None:
                continue
            if c.cost.lo > j.cost.hi:
                dominated_by = j.quote_id
                dom_pairs.append(
                    f"{c.quote_id} lo {_fmt(c.cost.lo)} > {j.quote_id} hi {_fmt(j.cost.hi)}, "
                    f"so {c.quote_id} is dominated by {j.quote_id}"
                )
                break

        updated_costs.append(
            c.model_copy(
                update={
                    "status": "dominated" if dominated_by is not None else "candidate",
                    "dominated_by": dominated_by,
                }
            )
        )

    # R5: Max regret for all bounded comparable quotes
    bounded_updated = [c for c in updated_costs if c.status != "excluded" and c.cost is not None]
    regret_parts: list[str] = []
    final_costs: list[QuoteCost] = []

    for c in updated_costs:
        if c.status == "excluded" or c.cost is None:
            final_costs.append(c)
            continue

        others_lo = [
            other.cost.lo
            for other in bounded_updated
            if other.quote_id != c.quote_id and other.cost is not None
        ]
        if not others_lo:
            regret = Decimal("0")
        else:
            regret = max(Decimal("0"), c.cost.hi - min(others_lo))

        regret_parts.append(f"{c.quote_id} {_fmt(regret)}")
        final_costs.append(c.model_copy(update={"max_regret": regret}))

    # R6: Interim pick among candidates
    candidates = [
        c
        for c in final_costs
        if c.status == "candidate" and c.max_regret is not None and c.cost is not None
    ]

    ties: list[TieGroup] = []
    if not candidates:
        interim_pick: InterimPick | None = None
        warnings.append("No comparable bounded candidate quotes available.")
        pick_audit = "No candidate quotes available; interim_pick is null."
    else:
        min_regret = min(c.max_regret for c in candidates if c.max_regret is not None)
        tied_candidates = [
            c
            for c in candidates
            if c.max_regret is not None and (c.max_regret - min_regret) <= tie_epsilon
        ]
        tied_candidates.sort(
            key=lambda c: (c.cost.hi if c.cost is not None else Decimal("0"), c.quote_id)
        )
        winner = tied_candidates[0]
        assert winner.max_regret is not None

        if len(tied_candidates) > 1:
            tie_note = (
                "tied on worst-case regret; shown with lower worst-case cost first. "
                "Owner should decide."
            )
            tied_with = [c.quote_id for c in tied_candidates[1:]]
            ties.append(
                TieGroup(
                    quote_ids=[c.quote_id for c in tied_candidates],
                    note=tie_note,
                )
            )
            pick_audit = (
                f"Tied on lowest max_regret ({_fmt(winner.max_regret)}): "
                f"{', '.join(c.quote_id for c in tied_candidates)}; showing {winner.quote_id} first."
            )
        else:
            tie_note = None
            tied_with = []
            pick_audit = (
                f"Lowest max_regret among candidates is {winner.quote_id} "
                f"({_fmt(winner.max_regret)})."
            )

        interim_pick = InterimPick(
            quote_id=winner.quote_id,
            supplier_name=winner.supplier_name,
            max_regret=winner.max_regret,
            tied_with=tied_with,
            tie_note=tie_note,
        )

    dominance_audit = "; ".join(dom_pairs) + "." if dom_pairs else "No quote is strictly dominated."
    regret_audit = (
        "max_regret = hi_i - min(lo of others): " + ", ".join(regret_parts) + "."
        if regret_parts
        else "No bounded quotes for regret calculation."
    )

    return DecisionResult(
        costs=final_costs,
        interim_pick=interim_pick,
        ties=ties,
        warnings=warnings,
        dominance_audit=dominance_audit,
        regret_audit=regret_audit,
        pick_audit=pick_audit,
    )
