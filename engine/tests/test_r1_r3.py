"""Phase 1 unit tests for R1 (units), R2 (comparability), and R3 (landed cost)."""

from __future__ import annotations

import json
from decimal import Decimal
from pathlib import Path
from typing import Any

from quotelens_engine.comparability import check_comparability
from quotelens_engine.landed_cost import compute_landed_costs
from quotelens_engine.models import AnalyzeRequest
from quotelens_engine.units import normalise_quotes

FIXTURES_DIR = Path(__file__).parent / "fixtures"


def _prov(ref: str = "src-1", snippet: str = "quote") -> dict[str, str]:
    return {"kind": "document", "ref": ref, "snippet": snippet}


def _make_request(quotes: list[dict[str, Any]], **overrides: Any) -> AnalyzeRequest:
    base: dict[str, Any] = {
        "request_id": "test-r1-r3",
        "material_label": "PP granules",
        "order_qty_kg": 1000,
        "basis": "net_cost",
        "required_grade": "Homopolymer",
        "owner": {"cost_of_capital_pct_annual": 14, "itc_eligible": True},
        "sensitivity_widen_pct": 20,
        "tie_epsilon": 0.005,
        "quotes": quotes,
    }
    base.update(overrides)
    return AnalyzeRequest.model_validate(base)


def _make_quote(
    quote_id: str,
    price_lo: float | int = 60,
    price_hi: float | int = 60,
    unit: str = "kg",
    kg_per_unit: float | None = None,
    freight_lo: float | int | None = 5,
    freight_hi: float | int | None = 5,
    freight_basis: str = "per_kg",
    material: str = "PP granules",
    grade: str | None = "Homopolymer",
    gst: tuple[float, float] | None = None,
    days: tuple[float, float] | None = None,
    override: str | None = None,
) -> dict[str, Any]:
    price_obj: dict[str, Any] = {
        "value": {"lo": price_lo, "hi": price_hi, "provenance": _prov(f"src-{quote_id}")},
        "unit": unit,
    }
    if kg_per_unit is not None:
        price_obj["kg_per_unit"] = kg_per_unit

    freight_obj = None
    if freight_lo is not None and freight_hi is not None:
        freight_obj = {
            "value": {"lo": freight_lo, "hi": freight_hi, "provenance": _prov(f"src-{quote_id}")},
            "basis": freight_basis,
        }

    return {
        "quote_id": quote_id,
        "supplier_name": f"Supplier {quote_id}",
        "material": material,
        "grade": grade,
        "spec": None,
        "price": price_obj,
        "freight": freight_obj,
        "gst_rate_pct": (
            {"lo": gst[0], "hi": gst[1], "provenance": _prov(f"src-{quote_id}")} if gst is not None else None
        ),
        "payment_days": (
            {"lo": days[0], "hi": days[1], "provenance": _prov(f"src-{quote_id}")}
            if days is not None
            else None
        ),
        "comparability_override": override,
    }


def test_fixture_v1_costs() -> None:
    req = AnalyzeRequest.model_validate(
        json.loads((FIXTURES_DIR / "analyze.request.v1.json").read_text(encoding="utf-8"))
    )
    norm = normalise_quotes(req.quotes, req.order_qty_kg)
    comp = check_comparability(req.quotes, req.required_grade, norm.by_quote_id)
    res = compute_landed_costs(req.quotes, norm.by_quote_id, comp.by_quote_id, req.basis, req.owner)

    assert res.unbounded_unknowns == []
    assert [c.quote_id for c in res.costs] == ["A", "B", "C"]

    by_id = {c.quote_id: c for c in res.costs}
    assert by_id["A"].cost is not None
    assert by_id["A"].cost.model_dump(mode="json") == {"lo": 66, "hi": 66}
    assert by_id["B"].cost is not None
    assert by_id["B"].cost.model_dump(mode="json") == {"lo": 64, "hi": 70}
    assert by_id["C"].cost is not None
    assert by_id["C"].cost.model_dump(mode="json") == {"lo": 65, "hi": 65}


def test_r1_weight_and_freight_conversions() -> None:
    req = _make_request(
        order_qty_kg=500,
        quotes=[
            _make_quote(
                "A",
                price_lo=6000,
                price_hi=6000,
                unit="quintal",
                freight_lo=5000,
                freight_hi=5000,
                freight_basis="per_tonne",
            ),
            _make_quote(
                "B",
                price_lo=62000,
                price_hi=62000,
                unit="tonne",
                freight_lo=2500,
                freight_hi=2500,
                freight_basis="per_order",
            ),
            _make_quote(
                "C",
                price_lo=0.06,
                price_hi=0.06,
                unit="g",
                freight_lo=4,
                freight_hi=4,
                freight_basis="per_kg",
            ),
        ],
    )
    norm = normalise_quotes(req.quotes, req.order_qty_kg)
    comp = check_comparability(req.quotes, req.required_grade, norm.by_quote_id)
    res = compute_landed_costs(req.quotes, norm.by_quote_id, comp.by_quote_id, req.basis, req.owner)

    by_id = {c.quote_id: c for c in res.costs}
    # A: 6000/100 = 60 + 5000/1000 = 5 => 65
    assert by_id["A"].cost is not None and by_id["A"].cost.lo == Decimal("65")
    # B: 62000/1000 = 62 + 2500/500 = 5 => 67
    assert by_id["B"].cost is not None and by_id["B"].cost.lo == Decimal("67")
    # C: 0.06*1000 = 60 + 4 => 64
    assert by_id["C"].cost is not None and by_id["C"].cost.lo == Decimal("64")


def test_r1_non_weight_units_shared_and_mixed() -> None:
    # All piece without kg_per_unit -> shared non-weight unit with warning
    req_shared = _make_request(
        quotes=[
            _make_quote("A", price_lo=10, price_hi=10, unit="piece", freight_lo=1, freight_hi=1),
            _make_quote("B", price_lo=12, price_hi=12, unit="piece", freight_lo=1, freight_hi=1),
        ]
    )
    norm_shared = normalise_quotes(req_shared.quotes, req_shared.order_qty_kg)
    assert norm_shared.warnings == ["non-weight unit; interpret as per piece"]

    # Mixed kg + piece without kg_per_unit -> piece excluded as unit_not_convertible
    req_mixed = _make_request(
        quotes=[
            _make_quote("A", price_lo=60, price_hi=60, unit="kg"),
            _make_quote("B", price_lo=12, price_hi=12, unit="piece"),
            _make_quote("C", price_lo=30, price_hi=30, unit="piece", kg_per_unit=0.5),
        ]
    )
    norm_mixed = normalise_quotes(req_mixed.quotes, req_mixed.order_qty_kg)
    comp_mixed = check_comparability(req_mixed.quotes, req_mixed.required_grade, norm_mixed.by_quote_id)
    res_mixed = compute_landed_costs(
        req_mixed.quotes, norm_mixed.by_quote_id, comp_mixed.by_quote_id, req_mixed.basis, req_mixed.owner
    )
    by_id = {c.quote_id: c for c in res_mixed.costs}
    assert by_id["B"].status == "excluded"
    assert "unit_not_convertible" in by_id["B"].exclusion_reasons
    assert by_id["C"].cost is not None and by_id["C"].cost.lo == Decimal("65")


def test_r2_comparability_and_override() -> None:
    req = _make_request(
        required_grade=None,
        quotes=[
            _make_quote("A", material="PP Granules", grade="Homopolymer"),
            _make_quote("B", material="pp  granules ", grade="homopolymer"),
            _make_quote("C", material="PP granules", grade=None),
            _make_quote("D", material="PP granules", grade="Copolymer"),
            _make_quote("E", material="HDPE", grade="Homopolymer"),
            _make_quote("F", material="PP granules", grade="Copolymer", override="comparable"),
        ],
    )
    norm = normalise_quotes(req.quotes, req.order_qty_kg)
    comp = check_comparability(req.quotes, req.required_grade, norm.by_quote_id)
    res = compute_landed_costs(req.quotes, norm.by_quote_id, comp.by_quote_id, req.basis, req.owner)

    assert comp.by_quote_id["A"].status == "comparable"
    assert comp.by_quote_id["B"].status == "comparable"
    assert comp.by_quote_id["C"].status == "underspecified"
    assert comp.by_quote_id["D"].status == "incompatible"
    assert comp.by_quote_id["E"].status == "incompatible"
    assert comp.by_quote_id["F"].status == "comparable"
    assert "owner override" in comp.audit_detail

    by_id = {c.quote_id: c for c in res.costs}
    assert by_id["C"].exclusion_reasons == ["underspecified_spec"]
    assert by_id["D"].exclusion_reasons == ["incompatible_spec"]
    assert by_id["E"].exclusion_reasons == ["incompatible_spec"]
    assert by_id["F"].status == "candidate"


def test_r3_exclusions_for_unbounded_fields() -> None:
    # Null freight -> excluded
    req_f = _make_request(quotes=[_make_quote("A", freight_lo=None, freight_hi=None)])
    norm_f = normalise_quotes(req_f.quotes, req_f.order_qty_kg)
    comp_f = check_comparability(req_f.quotes, req_f.required_grade, norm_f.by_quote_id)
    res_f = compute_landed_costs(
        req_f.quotes, norm_f.by_quote_id, comp_f.by_quote_id, req_f.basis, req_f.owner
    )
    assert res_f.costs[0].status == "excluded"
    assert "unbounded_freight" in res_f.costs[0].exclusion_reasons
    assert any(u.field == "freight" for u in res_f.unbounded_unknowns)

    # Null gst with cash_outflow -> excluded
    req_g = _make_request(basis="cash_outflow", quotes=[_make_quote("A", gst=None)])
    norm_g = normalise_quotes(req_g.quotes, req_g.order_qty_kg)
    comp_g = check_comparability(req_g.quotes, req_g.required_grade, norm_g.by_quote_id)
    res_g = compute_landed_costs(
        req_g.quotes, norm_g.by_quote_id, comp_g.by_quote_id, req_g.basis, req_g.owner
    )
    assert res_g.costs[0].status == "excluded"
    assert "unbounded_gst" in res_g.costs[0].exclusion_reasons

    # Null payment_days with financing_adjusted -> excluded
    req_d = _make_request(basis="financing_adjusted", quotes=[_make_quote("A", days=None)])
    norm_d = normalise_quotes(req_d.quotes, req_d.order_qty_kg)
    comp_d = check_comparability(req_d.quotes, req_d.required_grade, norm_d.by_quote_id)
    res_d = compute_landed_costs(
        req_d.quotes, norm_d.by_quote_id, comp_d.by_quote_id, req_d.basis, req_d.owner
    )
    assert res_d.costs[0].status == "excluded"
    assert "unbounded_payment_days" in res_d.costs[0].exclusion_reasons


def test_r3_financing_adjusted_formula_and_monotonicity() -> None:
    # price 100, freight 0, r=12%, d=30 -> 100 / (1 + 0.12 * 30/365) = 99.0233315... -> 99.0233
    req = _make_request(
        basis="financing_adjusted",
        owner={"cost_of_capital_pct_annual": 12, "itc_eligible": True},
        quotes=[_make_quote("A", price_lo=100, price_hi=100, freight_lo=0, freight_hi=0, days=(15, 30))],
    )
    norm = normalise_quotes(req.quotes, req.order_qty_kg)
    comp = check_comparability(req.quotes, req.required_grade, norm.by_quote_id)
    res = compute_landed_costs(req.quotes, norm.by_quote_id, comp.by_quote_id, req.basis, req.owner)

    cost = res.costs[0].cost
    assert cost is not None
    dumped = cost.model_dump(mode="json")
    # lo uses d.hi=30 -> 99.0233; hi uses d.lo=15 -> 99.5093
    assert dumped["lo"] == 99.0233
    assert dumped["hi"] == 99.5093
    assert cost.lo < cost.hi
    assert res.costs[0].at_lo is not None and res.costs[0].at_lo.terms_effect < 0
