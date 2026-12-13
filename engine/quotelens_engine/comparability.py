"""R2: Deterministic comparability layer for material, grade, and unit compatibility."""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass

from quotelens_engine.models import ComparabilityItem, QuoteInput
from quotelens_engine.units import NormalisedQuoteInputs


def _norm_key(text: str) -> str:
    return " ".join(text.strip().lower().split())


@dataclass(frozen=True)
class ComparabilityResult:
    items: list[ComparabilityItem]
    by_quote_id: dict[str, ComparabilityItem]
    audit_detail: str


def check_comparability(
    quotes: list[QuoteInput],
    required_grade: str | None,
    normalised: dict[str, NormalisedQuoteInputs],
) -> ComparabilityResult:
    """Check material, grade, and unit convertibility for all quotes."""
    # Majority material key (deterministic tie-break: first seen in quotes)
    material_keys = [_norm_key(q.material) for q in quotes]
    material_counts = Counter(material_keys)
    majority_material = max(material_keys, key=lambda k: material_counts[k])

    # Baseline grade: required_grade if provided, else most frequent non-null grade
    baseline_grade_norm: str | None = None
    baseline_grade_display: str | None = None
    if required_grade is not None and required_grade.strip():
        baseline_grade_norm = _norm_key(required_grade)
        baseline_grade_display = required_grade.strip()
    else:
        non_null_grades = [
            (q.grade.strip(), _norm_key(q.grade))
            for q in quotes
            if q.grade is not None and q.grade.strip()
        ]
        if non_null_grades:
            grade_norms = [g_norm for _, g_norm in non_null_grades]
            grade_counts = Counter(grade_norms)
            baseline_grade_norm = max(grade_norms, key=lambda g: grade_counts[g])
            baseline_grade_display = next(
                disp for disp, g_norm in non_null_grades if g_norm == baseline_grade_norm
            )

    items: list[ComparabilityItem] = []
    by_quote_id: dict[str, ComparabilityItem] = {}
    override_notes: list[str] = []

    for q in quotes:
        reasons: list[str] = []
        norm_info = normalised[q.quote_id]

        if not norm_info.unit_convertible:
            reasons.append("unit_not_convertible")

        if _norm_key(q.material) != majority_material:
            reasons.append("material_mismatch")

        grade_missing = q.grade is None or not q.grade.strip()
        if grade_missing:
            reasons.append("grade_missing")
        elif baseline_grade_norm is not None and _norm_key(q.grade or "") != baseline_grade_norm:
            reasons.append("grade_mismatch_needs_review")

        if q.comparability_override == "comparable" and norm_info.unit_convertible:
            item = ComparabilityItem(
                quote_id=q.quote_id,
                status="comparable",
                reasons=[],
            )
            override_notes.append(f"{q.quote_id} owner override")
        elif not reasons:
            item = ComparabilityItem(
                quote_id=q.quote_id,
                status="comparable",
                reasons=[],
            )
        elif reasons == ["grade_missing"]:
            item = ComparabilityItem(
                quote_id=q.quote_id,
                status="underspecified",
                reasons=reasons,
            )
        else:
            item = ComparabilityItem(
                quote_id=q.quote_id,
                status="incompatible",
                reasons=reasons,
            )

        items.append(item)
        by_quote_id[q.quote_id] = item

    comp_ids = [it.quote_id for it in items if it.status == "comparable"]
    non_comp = [
        f"{it.quote_id} ({it.status}: {','.join(it.reasons)})"
        for it in items
        if it.status != "comparable"
    ]
    grade_label = baseline_grade_display if baseline_grade_display is not None else "none"
    parts = [f"Baseline grade {grade_label}."]
    if comp_ids:
        parts.append(f"{', '.join(comp_ids)} comparable.")
    if non_comp:
        parts.append("Excluded: " + "; ".join(non_comp) + ".")
    if override_notes:
        parts.append("Overrides: " + "; ".join(override_notes) + ".")

    return ComparabilityResult(
        items=items,
        by_quote_id=by_quote_id,
        audit_detail=" ".join(parts),
    )
