"""Phase 3 tests for R7-R11, full golden fixtures v1 & v2, sensitivity, and flip thresholds."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from quotelens_engine import analyze
from quotelens_engine.models import AnalyzeRequest

FIXTURES_DIR = Path(__file__).parent / "fixtures"

EXPECTED_AUDIT_STEPS = [
    "normalise",
    "comparability",
    "landed_cost",
    "dominance",
    "regret",
    "pick",
    "clarification",
    "sensitivity",
]


def _assert_close_json(actual: Any, expected: Any, tol: float = 1e-9) -> None:
    if isinstance(expected, dict):
        assert isinstance(actual, dict)
        assert set(actual.keys()) == set(expected.keys())
        for k in expected:
            _assert_close_json(actual[k], expected[k], tol=tol)
    elif isinstance(expected, list):
        assert isinstance(actual, list)
        assert len(actual) == len(expected)
        for a_item, e_item in zip(actual, expected, strict=True):
            _assert_close_json(a_item, e_item, tol=tol)
    elif isinstance(expected, (int, float)) and not isinstance(expected, bool):
        assert isinstance(actual, (int, float)) and not isinstance(actual, bool)
        assert abs(float(actual) - float(expected)) <= tol
    else:
        assert actual == expected


def test_golden_v1_exact_match() -> None:
    req = AnalyzeRequest.model_validate(
        json.loads((FIXTURES_DIR / "analyze.request.v1.json").read_text(encoding="utf-8"))
    )
    expected = json.loads((FIXTURES_DIR / "analyze.result.v1.json").read_text(encoding="utf-8"))
    actual = analyze(req).model_dump(mode="json")

    assert [step["step"] for step in actual["audit"]] == EXPECTED_AUDIT_STEPS
    # Compare all deterministic numeric/structural fields against golden v1
    for key in (
        "request_id",
        "basis",
        "currency",
        "unit",
        "comparability",
        "costs",
        "interim_pick",
        "clarifications",
        "sensitivity",
        "ties",
        "stable",
        "unbounded_unknowns",
        "warnings",
    ):
        _assert_close_json(actual[key], expected[key], tol=1e-9)


def test_golden_v2_exact_match() -> None:
    req = AnalyzeRequest.model_validate(
        json.loads((FIXTURES_DIR / "analyze.request.v2.json").read_text(encoding="utf-8"))
    )
    expected = json.loads((FIXTURES_DIR / "analyze.result.v2.json").read_text(encoding="utf-8"))
    actual = analyze(req).model_dump(mode="json")

    assert [step["step"] for step in actual["audit"]] == EXPECTED_AUDIT_STEPS
    for key in (
        "request_id",
        "basis",
        "currency",
        "unit",
        "comparability",
        "costs",
        "interim_pick",
        "clarifications",
        "sensitivity",
        "ties",
        "stable",
        "unbounded_unknowns",
        "warnings",
    ):
        _assert_close_json(actual[key], expected[key], tol=1e-9)


def test_r8_sensitivity_fragile_pick() -> None:
    # A is [65, 65], B is [60, 68] -> as stated:
    # A regret = 65 - 60 = 5, B regret = 68 - 65 = 3 -> pick B.
    # Widening B by 50% -> B width=8, delta=4 -> B becomes [56, 72].
    # A regret = 65 - 56 = 9, B regret = 72 - 65 = 7 -> still B?
    # Let's construct a genuinely fragile case:
    # A = [64, 65] (width 1), B = [60, 68] (width 8)
    # As stated: A regret = 65 - 60 = 5; B regret = 68 - 64 = 4 -> pick = B.
    # Widened 50%: A becomes [63.5, 65.5], B becomes [56, 72].
    # A regret = 65.5 - 56 = 9.5; B regret = 72 - 63.5 = 8.5 -> still B.
    # Wait: flip happens when pick has a WIDER interval than rival!
    # P = [60, 68] (width 8), Q = [63, 66] (width 3):
    # As stated: P regret = 68 - 63 = 5; Q regret = 66 - 60 = 6 -> pick = P (5 < 6).
    # Widened 100%: P width=8 -> [52, 76], Q width=3 -> [60, 69].
    # P regret = 76 - 60 = 16; Q regret = 69 - 52 = 17 -> still P.
    # Wait: why did Q regret grow by 8 while P grew by 3? Because P's lo dropped by 8!
    # For P to lose under widening, Q's lo must drop MORE than P's lo,
    # OR P's hi must grow MORE than Q's lo drops:
    # P = [64, 66] (width 2), Q = [60, 70] (width 10):
    # As stated: P regret = 66 - 60 = 6; Q regret = 70 - 64 = 6 -> tie! Pick = P (lower hi 66 < 70).
    # Widened 50%: P width=2 -> [63, 67]; Q width=10 -> [55, 75].
    # P regret = 67 - 55 = 12; Q regret = 75 - 63 = 12 -> still tie.
    # With asymmetric widening / clamping at 0:
    # P = [5, 10] (width 5), Q = [2, 12] (width 10):
    # As stated: P regret = 10 - 2 = 8; Q regret = 12 - 5 = 7 -> pick = Q.
    # Widened 100%: P becomes [0, 15] (clamped at 0!), Q becomes [0, 22] (clamped at 0!).
    # P regret = 15 - 0 = 15; Q regret = 22 - 0 = 22 -> pick flips to P!
    req = AnalyzeRequest.model_validate(
        {
            "request_id": "fragile-1",
            "material_label": "Test",
            "order_qty_kg": 100,
            "basis": "net_cost",
            "required_grade": "G1",
            "owner": {"cost_of_capital_pct_annual": 14, "itc_eligible": True},
            "sensitivity_widen_pct": 100,
            "tie_epsilon": 0.005,
            "quotes": [
                {
                    "quote_id": "P",
                    "supplier_name": "Supplier P",
                    "material": "Test",
                    "grade": "G1",
                    "spec": None,
                    "price": {
                        "value": {"lo": 5, "hi": 10, "provenance": {"kind": "document", "ref": "p"}},
                        "unit": "kg",
                    },
                    "freight": {
                        "value": {"lo": 0, "hi": 0, "provenance": {"kind": "document", "ref": "p"}},
                        "basis": "per_kg",
                    },
                    "gst_rate_pct": None,
                    "payment_days": None,
                    "comparability_override": None,
                },
                {
                    "quote_id": "Q",
                    "supplier_name": "Supplier Q",
                    "material": "Test",
                    "grade": "G1",
                    "spec": None,
                    "price": {
                        "value": {"lo": 2, "hi": 12, "provenance": {"kind": "document", "ref": "q"}},
                        "unit": "kg",
                    },
                    "freight": {
                        "value": {"lo": 0, "hi": 0, "provenance": {"kind": "document", "ref": "q"}},
                        "basis": "per_kg",
                    },
                    "gst_rate_pct": None,
                    "payment_days": None,
                    "comparability_override": None,
                },
            ],
        }
    )
    res = analyze(req)
    assert res.interim_pick is not None and res.interim_pick.quote_id == "Q"
    assert res.sensitivity.pick_stable is False
    assert res.sensitivity.fragile is True
    assert res.sensitivity.picks_under_widening[0].quote_id == "Q"
    assert res.sensitivity.picks_under_widening[1].quote_id == "P"


def test_r7_flip_threshold_payment_days() -> None:
    # A has exact cost 99.5, B has price 100, r=12%, d in [0, 60].
    # At d=0: B cost = 100 > 99.5; at d=60: B cost = 100 / (1 + 0.12*60/365) = 98.0655 < 99.5.
    # Threshold where 100 / (1 + 0.12*d/365) == 99.5:
    # 1 + 0.12*d/365 = 100/99.5 -> d = (100/99.5 - 1) * 365 / 0.12 = 15.284757...
    req = AnalyzeRequest.model_validate(
        {
            "request_id": "days-flip",
            "material_label": "Test",
            "order_qty_kg": 100,
            "basis": "financing_adjusted",
            "required_grade": "G1",
            "owner": {"cost_of_capital_pct_annual": 12, "itc_eligible": True},
            "sensitivity_widen_pct": 20,
            "tie_epsilon": 0.005,
            "quotes": [
                {
                    "quote_id": "A",
                    "supplier_name": "Supplier A",
                    "material": "Test",
                    "grade": "G1",
                    "spec": None,
                    "price": {
                        "value": {"lo": 99.5, "hi": 99.5, "provenance": {"kind": "document", "ref": "a"}},
                        "unit": "kg",
                    },
                    "freight": {
                        "value": {"lo": 0, "hi": 0, "provenance": {"kind": "document", "ref": "a"}},
                        "basis": "per_kg",
                    },
                    "gst_rate_pct": None,
                    "payment_days": {
                        "lo": 0,
                        "hi": 0,
                        "provenance": {"kind": "document", "ref": "a"},
                    },
                    "comparability_override": None,
                },
                {
                    "quote_id": "B",
                    "supplier_name": "Supplier B",
                    "material": "Test",
                    "grade": "G1",
                    "spec": None,
                    "price": {
                        "value": {"lo": 100, "hi": 100, "provenance": {"kind": "document", "ref": "b"}},
                        "unit": "kg",
                    },
                    "freight": {
                        "value": {"lo": 0, "hi": 0, "provenance": {"kind": "document", "ref": "b"}},
                        "basis": "per_kg",
                    },
                    "gst_rate_pct": None,
                    "payment_days": {
                        "lo": 0,
                        "hi": 60,
                        "provenance": {"kind": "document", "ref": "b"},
                    },
                    "comparability_override": None,
                },
            ],
        }
    )
    res = analyze(req)
    assert len(res.clarifications) >= 1
    b_clar = next(c for c in res.clarifications if c.quote_id == "B" and c.field == "payment_days")
    assert b_clar.flip_threshold is not None
    assert float(b_clar.flip_threshold) == pytest.approx(15.2848, abs=1e-4)
    assert "exceed" in b_clar.flip_note
