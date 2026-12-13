"""Phase 2 tests for R4 (dominance), R5 (max regret), R6 (interim pick, ties)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from quotelens_engine.comparability import check_comparability
from quotelens_engine.decision import DecisionResult, run_decision
from quotelens_engine.landed_cost import compute_landed_costs
from quotelens_engine.models import AnalyzeRequest, AnalyzeResult
from quotelens_engine.units import normalise_quotes

FIXTURES_DIR = Path(__file__).parent / "fixtures"


def _run_through_r6(req: AnalyzeRequest) -> tuple[DecisionResult, list[str]]:
    norm = normalise_quotes(req.quotes, req.order_qty_kg)
    comp = check_comparability(req.quotes, req.required_grade, norm.by_quote_id)
    landed = compute_landed_costs(
        req.quotes, norm.by_quote_id, comp.by_quote_id, req.basis, req.owner
    )
    dec = run_decision(landed.costs, req.tie_epsilon)
    return dec, norm.warnings + dec.warnings


def test_partial_fixture_v1_decision() -> None:
    req = AnalyzeRequest.model_validate(
        json.loads((FIXTURES_DIR / "analyze.request.v1.json").read_text(encoding="utf-8"))
    )
    expected = AnalyzeResult.model_validate(
        json.loads((FIXTURES_DIR / "analyze.result.v1.json").read_text(encoding="utf-8"))
    )

    dec, warnings = _run_through_r6(req)

    assert warnings == []
    assert [c.model_dump(mode="json") for c in dec.costs] == [
        c.model_dump(mode="json") for c in expected.costs
    ]
    assert dec.interim_pick is not None
    assert expected.interim_pick is not None
    assert dec.interim_pick.model_dump(mode="json") == expected.interim_pick.model_dump(mode="json")
    assert dec.ties == []


def test_fixture_v2_decision() -> None:
    req = AnalyzeRequest.model_validate(
        json.loads((FIXTURES_DIR / "analyze.request.v2.json").read_text(encoding="utf-8"))
    )
    expected = AnalyzeResult.model_validate(
        json.loads((FIXTURES_DIR / "analyze.result.v2.json").read_text(encoding="utf-8"))
    )

    dec, warnings = _run_through_r6(req)

    assert warnings == []
    assert [c.model_dump(mode="json") for c in dec.costs] == [
        c.model_dump(mode="json") for c in expected.costs
    ]
    assert dec.interim_pick is not None
    assert expected.interim_pick is not None
    assert dec.interim_pick.model_dump(mode="json") == expected.interim_pick.model_dump(mode="json")
    assert dec.ties == []


def test_b_freight_9_ties_with_c() -> None:
    raw: dict[str, Any] = json.loads(
        (FIXTURES_DIR / "analyze.request.v1.json").read_text(encoding="utf-8")
    )
    raw["quotes"][1]["freight"]["value"]["lo"] = 9
    raw["quotes"][1]["freight"]["value"]["hi"] = 9
    req = AnalyzeRequest.model_validate(raw)

    dec, _ = _run_through_r6(req)

    by_id = {c.quote_id: c for c in dec.costs}
    assert by_id["A"].status == "dominated"
    assert by_id["B"].status == "candidate"
    assert by_id["C"].status == "candidate"
    assert by_id["B"].cost is not None and by_id["B"].cost.model_dump(mode="json") == {"lo": 65, "hi": 65}
    assert by_id["C"].cost is not None and by_id["C"].cost.model_dump(mode="json") == {"lo": 65, "hi": 65}

    assert len(dec.ties) == 1
    assert dec.ties[0].quote_ids == ["B", "C"]
    assert dec.interim_pick is not None
    assert dec.interim_pick.quote_id == "B"
    assert dec.interim_pick.tied_with == ["C"]
    assert dec.interim_pick.tie_note is not None


def test_zero_candidates_returns_null_pick_and_warning() -> None:
    raw: dict[str, Any] = json.loads(
        (FIXTURES_DIR / "analyze.request.v1.json").read_text(encoding="utf-8")
    )
    for q in raw["quotes"]:
        q["freight"] = None
    req = AnalyzeRequest.model_validate(raw)

    dec, warnings = _run_through_r6(req)
    assert dec.interim_pick is None
    assert len(warnings) >= 1
