"""Tests for Pydantic v2 contract models and golden fixture round-trips."""

from __future__ import annotations

import json
from decimal import Decimal
from pathlib import Path

import pytest
from pydantic import ValidationError

from quotelens_engine.models import AnalyzeRequest, AnalyzeResult, ApiError

FIXTURES_DIR = Path(__file__).parent / "fixtures"


@pytest.mark.parametrize(
    ("filename", "model_cls"),
    [
        ("analyze.request.v1.json", AnalyzeRequest),
        ("analyze.request.v2.json", AnalyzeRequest),
        ("analyze.result.v1.json", AnalyzeResult),
        ("analyze.result.v2.json", AnalyzeResult),
    ],
)
def test_fixture_round_trip(filename: str, model_cls: type[AnalyzeRequest] | type[AnalyzeResult]) -> None:
    raw_text = (FIXTURES_DIR / filename).read_text(encoding="utf-8")
    raw_data = json.loads(raw_text)

    parsed = model_cls.model_validate(raw_data)
    dumped = parsed.model_dump(mode="json", exclude_unset=True)

    assert dumped == raw_data


def test_extra_fields_forbidden() -> None:
    raw = json.loads((FIXTURES_DIR / "analyze.request.v1.json").read_text(encoding="utf-8"))
    raw["unexpected_field"] = 123
    with pytest.raises(ValidationError):
        AnalyzeRequest.model_validate(raw)


def test_interval_lo_gt_hi_rejected() -> None:
    raw = json.loads((FIXTURES_DIR / "analyze.request.v1.json").read_text(encoding="utf-8"))
    raw["quotes"][0]["price"]["value"]["lo"] = 70
    raw["quotes"][0]["price"]["value"]["hi"] = 60
    with pytest.raises(ValidationError):
        AnalyzeRequest.model_validate(raw)


def test_negative_numbers_rejected() -> None:
    raw = json.loads((FIXTURES_DIR / "analyze.request.v1.json").read_text(encoding="utf-8"))
    raw["quotes"][0]["price"]["value"]["lo"] = -1
    with pytest.raises(ValidationError):
        AnalyzeRequest.model_validate(raw)


def test_empty_quotes_rejected() -> None:
    raw = json.loads((FIXTURES_DIR / "analyze.request.v1.json").read_text(encoding="utf-8"))
    raw["quotes"] = []
    with pytest.raises(ValidationError):
        AnalyzeRequest.model_validate(raw)


def test_duplicate_quote_id_rejected() -> None:
    raw = json.loads((FIXTURES_DIR / "analyze.request.v1.json").read_text(encoding="utf-8"))
    raw["quotes"][1]["quote_id"] = "A"
    with pytest.raises(ValidationError):
        AnalyzeRequest.model_validate(raw)


def test_order_qty_must_be_positive() -> None:
    raw = json.loads((FIXTURES_DIR / "analyze.request.v1.json").read_text(encoding="utf-8"))
    raw["order_qty_kg"] = 0
    with pytest.raises(ValidationError):
        AnalyzeRequest.model_validate(raw)


def test_gst_bounds_validated() -> None:
    raw = json.loads((FIXTURES_DIR / "analyze.request.v1.json").read_text(encoding="utf-8"))
    prov = {"kind": "document", "ref": "src-A"}
    raw["quotes"][0]["gst_rate_pct"] = {"lo": 18, "hi": 105, "provenance": prov}
    with pytest.raises(ValidationError):
        AnalyzeRequest.model_validate(raw)


def test_decimal_rounding_on_json_serialization() -> None:
    raw = json.loads((FIXTURES_DIR / "analyze.request.v1.json").read_text(encoding="utf-8"))
    raw["tie_epsilon"] = "0.0050000"
    raw["quotes"][0]["price"]["value"]["lo"] = "65.00000000001"
    raw["quotes"][0]["price"]["value"]["hi"] = "65.12346"
    parsed = AnalyzeRequest.model_validate(raw)
    assert isinstance(parsed.tie_epsilon, Decimal)
    dumped = parsed.model_dump(mode="json")
    assert dumped["tie_epsilon"] == 0.005
    assert dumped["quotes"][0]["price"]["value"]["lo"] == 65
    assert dumped["quotes"][0]["price"]["value"]["hi"] == 65.1235


def test_api_error_model() -> None:
    err = ApiError(
        error={"code": "invalid_request", "message": "bad input", "details": [{"loc": ["quotes"]}]}
    )
    assert err.model_dump(mode="json") == {
        "error": {
            "code": "invalid_request",
            "message": "bad input",
            "details": [{"loc": ["quotes"]}],
        }
    }
