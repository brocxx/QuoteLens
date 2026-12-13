"""Pure deterministic `analyze` entrypoint combining R1-R11."""

from __future__ import annotations

from quotelens_engine.audit import build_audit_log
from quotelens_engine.clarify import rank_clarifications, run_sensitivity
from quotelens_engine.comparability import check_comparability
from quotelens_engine.decision import run_decision
from quotelens_engine.landed_cost import compute_landed_costs
from quotelens_engine.models import AnalyzeRequest, AnalyzeResult
from quotelens_engine.units import normalise_quotes


def analyze(req: AnalyzeRequest) -> AnalyzeResult:
    """Run the full deterministic QuoteLens analysis pipeline (R1-R11)."""
    norm = normalise_quotes(req.quotes, req.order_qty_kg)
    comp = check_comparability(req.quotes, req.required_grade, norm.by_quote_id)
    landed = compute_landed_costs(
        req.quotes, norm.by_quote_id, comp.by_quote_id, req.basis, req.owner
    )
    dec = run_decision(landed.costs, req.tie_epsilon)
    clar = rank_clarifications(
        req, norm.by_quote_id, comp.by_quote_id, dec.costs, dec.interim_pick
    )
    sens = run_sensitivity(req, norm.by_quote_id, comp.by_quote_id, dec.interim_pick)

    stable = len(clar.clarifications) == 0 and dec.interim_pick is not None
    warnings = [*norm.warnings, *dec.warnings]
    audit = build_audit_log(
        normalise_detail=norm.audit_detail,
        comparability_detail=comp.audit_detail,
        landed_cost_detail=landed.audit_detail,
        dominance_detail=dec.dominance_audit,
        regret_detail=dec.regret_audit,
        pick_detail=dec.pick_audit,
        clarification_detail=clar.audit_detail,
        sensitivity_detail=sens.audit_detail,
    )

    return AnalyzeResult(
        request_id=req.request_id,
        basis=req.basis,
        currency="INR",
        unit="per_kg",
        comparability=comp.items,
        costs=dec.costs,
        interim_pick=dec.interim_pick,
        clarifications=clar.clarifications,
        sensitivity=sens.sensitivity,
        ties=dec.ties,
        stable=stable,
        unbounded_unknowns=landed.unbounded_unknowns,
        audit=audit,
        warnings=warnings,
    )
