"""Phase 4 tests for FastAPI router, dev_app, error shapes, performance, and demo CLI."""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from quotelens_engine.__main__ import main as cli_main
from quotelens_engine.api import ENGINE_VERSION, dev_app
from quotelens_engine.models import ApiError

FIXTURES_DIR = Path(__file__).parent / "fixtures"
client = TestClient(dev_app, raise_server_exceptions=False)


def test_health_endpoint() -> None:
    resp = client.get("/api/health/engine")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "service": "engine", "version": ENGINE_VERSION}


def test_analyze_golden_v1_http() -> None:
    req_data = json.loads((FIXTURES_DIR / "analyze.request.v1.json").read_text(encoding="utf-8"))
    expected = json.loads((FIXTURES_DIR / "analyze.result.v1.json").read_text(encoding="utf-8"))

    resp = client.post(
        "/api/analyze",
        json=req_data,
        headers={"Origin": "http://localhost:5173"},
    )
    assert resp.status_code == 200
    assert resp.headers.get("access-control-allow-origin") == "http://localhost:5173"

    body = resp.json()
    assert body["interim_pick"] == expected["interim_pick"]
    assert body["clarifications"] == expected["clarifications"]
    assert body["costs"] == expected["costs"]
    assert body["stable"] is False


def test_invalid_input_returns_422_api_error() -> None:
    req_data = json.loads((FIXTURES_DIR / "analyze.request.v1.json").read_text(encoding="utf-8"))
    req_data["quotes"] = []  # invalid: empty quotes

    resp = client.post("/api/analyze", json=req_data)
    assert resp.status_code == 422
    parsed = ApiError.model_validate(resp.json())
    assert parsed.error.code == "invalid_request"


def test_unexpected_exception_returns_500_api_error(monkeypatch: Any) -> None:
    def _boom(_req: Any) -> Any:
        raise RuntimeError("boom")

    monkeypatch.setattr("quotelens_engine.api.analyze", _boom)
    req_data = json.loads((FIXTURES_DIR / "analyze.request.v1.json").read_text(encoding="utf-8"))
    resp = client.post("/api/analyze", json=req_data)
    assert resp.status_code == 500
    parsed = ApiError.model_validate(resp.json())
    assert parsed.error.code == "engine_error"
    assert "boom" not in resp.text


def test_performance_20_quotes_under_200ms() -> None:
    quotes = []
    for i in range(20):
        lo = 55 + (i % 7)
        hi = lo + (i % 5)
        quotes.append(
            {
                "quote_id": f"Q{i:02d}",
                "supplier_name": f"Supplier {i}",
                "material": "Polypropylene granules",
                "grade": "Homopolymer",
                "spec": None,
                "price": {
                    "value": {"lo": lo, "hi": hi, "provenance": {"kind": "document", "ref": f"s-{i}"}},
                    "unit": "kg",
                },
                "freight": {
                    "value": {
                        "lo": 2,
                        "hi": 2 + (i % 6),
                        "provenance": {"kind": "rate_card", "ref": f"r-{i}"},
                    },
                    "basis": "per_kg",
                },
                "gst_rate_pct": None,
                "payment_days": None,
                "comparability_override": None,
            }
        )

    payload = {
        "request_id": "perf-20",
        "material_label": "PP granules",
        "order_qty_kg": 1000,
        "basis": "net_cost",
        "required_grade": "Homopolymer",
        "owner": {"cost_of_capital_pct_annual": 14, "itc_eligible": True},
        "sensitivity_widen_pct": 20,
        "tie_epsilon": 0.005,
        "quotes": quotes,
    }

    start = time.perf_counter()
    resp = client.post("/api/analyze", json=payload)
    elapsed_ms = (time.perf_counter() - start) * 1000.0

    assert resp.status_code == 200
    assert elapsed_ms < 200.0, f"20-quote request took {elapsed_ms:.1f} ms (>= 200 ms)"


def test_demo_cli(capsys: Any) -> None:
    code = cli_main(["demo"])
    assert code == 0
    out = capsys.readouterr().out
    assert "Supplier C" in out
    assert "Rs 9/kg" in out


def test_analyze_golden_v1_full_equality() -> None:
    """Merge checklist: POST /api/analyze with request v1 equals analyze.result.v1.json exactly."""
    req_data = json.loads((FIXTURES_DIR / "analyze.request.v1.json").read_text(encoding="utf-8"))
    expected = json.loads((FIXTURES_DIR / "analyze.result.v1.json").read_text(encoding="utf-8"))
    resp = client.post("/api/analyze", json=req_data)
    assert resp.status_code == 200
    assert resp.json() == expected


def test_analyze_golden_v2_equal_except_audit_wording() -> None:
    """Contract 5.4 fixes v2's facts, not its prose; the two frozen fixtures word audit steps differently."""
    req_data = json.loads((FIXTURES_DIR / "analyze.request.v2.json").read_text(encoding="utf-8"))
    expected = json.loads((FIXTURES_DIR / "analyze.result.v2.json").read_text(encoding="utf-8"))
    resp = client.post("/api/analyze", json=req_data)
    assert resp.status_code == 200
    body = resp.json()
    assert [a["step"] for a in body.pop("audit")] == [a["step"] for a in expected.pop("audit")]
    assert body == expected
