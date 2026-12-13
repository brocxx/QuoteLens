"""R10: Ordered human-readable audit log builder."""

from __future__ import annotations

from quotelens_engine.models import AuditStep


def build_audit_log(
    normalise_detail: str,
    comparability_detail: str,
    landed_cost_detail: str,
    dominance_detail: str,
    regret_detail: str,
    pick_detail: str,
    clarification_detail: str,
    sensitivity_detail: str,
) -> list[AuditStep]:
    """Build the 8-step ordered audit log required by R10."""
    return [
        AuditStep(step="normalise", detail=normalise_detail),
        AuditStep(step="comparability", detail=comparability_detail),
        AuditStep(step="landed_cost", detail=landed_cost_detail),
        AuditStep(step="dominance", detail=dominance_detail),
        AuditStep(step="regret", detail=regret_detail),
        AuditStep(step="pick", detail=pick_detail),
        AuditStep(step="clarification", detail=clarification_detail),
        AuditStep(step="sensitivity", detail=sensitivity_detail),
    ]
