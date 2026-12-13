"""Phase 0: every endpoint answers with schema-valid data in AI_MODE=mock; errors follow ApiError."""

from __future__ import annotations

import json
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient

from quotelens_ai import router
from quotelens_ai.api import AI_VERSION
from quotelens_ai.extraction.sources import MAX_FILE_BYTES
from quotelens_ai.models import (
    ApiError,
    DraftResponse,
    ExplainResponse,
    ExtractedBatch,
    ParseReplyResponse,
)

from .conftest import FIXTURES, SAMPLES, load

CONTRACT_FIXTURES = Path(__file__).resolve().parents[2] / "contracts" / "contracts" / "fixtures"
PACKAGE_FIXTURES = Path(__file__).resolve().parents[1] / "quotelens_ai" / "fixtures"


def _draft_request(lang: str = "hi") -> dict[str, object]:
    return {
        "clarification": load("analyze.result.v1.json")["clarifications"][0],
        "supplier": {"name": "Supplier B", "preferred_language": lang},
        "owner_name": "Owner",
        "material_label": "Polypropylene granules (synthetic demo)",
        "supplier_quoted_figures": [{"label": "price_per_kg", "value": 56}],
    }


def test_health(client: TestClient) -> None:
    r = client.get("/api/health/ai")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok" and body["service"] == "ai" and body["version"] == AI_VERSION
    assert body["mode"] == "mock" and body["gemini_configured"] is False
    assert "key" not in json.dumps(body).lower().replace("gemini_configured", "")


def test_fixture_copies_match_frozen_contract() -> None:
    if not CONTRACT_FIXTURES.exists():
        return  # standalone checkout of ai/ only
    for name in ("extract.response.json", "draft.response.json"):
        frozen = json.loads((CONTRACT_FIXTURES / name).read_text(encoding="utf-8"))
        assert json.loads((PACKAGE_FIXTURES / name).read_text(encoding="utf-8")) == frozen
    for path in FIXTURES.glob("*.json"):
        assert json.loads(path.read_text(encoding="utf-8")) == json.loads(
            (CONTRACT_FIXTURES / path.name).read_text(encoding="utf-8")
        )


def test_extract_pasted_samples_schema_valid(client: TestClient) -> None:
    r = client.post("/api/extract", data={"pasted_text": SAMPLES})
    assert r.status_code == 200, r.text
    batch = ExtractedBatch.model_validate(r.json())
    assert [q.quote_id for q in batch.quotes] == ["A", "B", "C"]
    assert [s.source_id for s in batch.sources] == ["src-A", "src-B", "src-C"]
    # Same key facts as the frozen mock fixture.
    expected = ExtractedBatch.model_validate(load("extract.response.json"))
    for got, exp in zip(batch.quotes, expected.quotes, strict=True):
        for name in ("price", "price_unit", "freight", "freight_basis", "gst_rate_pct", "payment_days"):
            assert getattr(got, name).value == getattr(exp, name).value, (got.quote_id, name)
        assert got.grade.value is None and got.grade.needs_review is True


def test_extract_accepts_files_bracket_field_and_text_file(client: TestClient) -> None:
    r = client.post(
        "/api/extract",
        files=[("files[]", ("quote.txt", b"Rate 61/kg. Freight 3/kg", "text/plain"))],
    )
    assert r.status_code == 200, r.text
    batch = ExtractedBatch.model_validate(r.json())
    assert batch.quotes[0].price.value == 61
    assert batch.sources[0].filename == "quote.txt"


def test_extract_bad_mime_415(client: TestClient) -> None:
    r = client.post("/api/extract", files=[("files", ("x.exe", b"MZ...", "application/x-msdownload"))])
    assert r.status_code == 415
    err = ApiError.model_validate(r.json())
    assert err.error.code == "unsupported_media_type"


def test_extract_oversize_413(client: TestClient) -> None:
    big = b"0" * (MAX_FILE_BYTES + 1)
    r = client.post("/api/extract", files=[("files", ("big.png", big, "image/png"))])
    assert r.status_code == 413
    assert ApiError.model_validate(r.json()).error.code == "file_too_large"


def test_extract_empty_422(client: TestClient) -> None:
    r = client.post("/api/extract", data={"pasted_text": "   "})
    assert r.status_code == 422
    assert ApiError.model_validate(r.json()).error.code == "no_quotes_found"


def test_extract_unrelated_text_422(client: TestClient) -> None:
    r = client.post("/api/extract", data={"pasted_text": "Happy Diwali sir, wishing you and family"})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "no_quotes_found"


def test_extract_json_body_rejected_415(client: TestClient) -> None:
    r = client.post("/api/extract", json={"pasted_text": SAMPLES})
    assert r.status_code == 415


def test_parse_reply(client: TestClient) -> None:
    r = client.post(
        "/api/parse-reply",
        json={"reply_text": "freight 12 per kg", "pending": {"quote_id": "B", "field": "freight"}},
    )
    assert r.status_code == 200
    body = ParseReplyResponse.model_validate(r.json())
    assert body.updates[0].lo == 12 and body.updates[0].hi == 12
    assert r.json()["updates"][0]["freight_basis"] == "per_kg"


def test_parse_reply_omits_absent_optional_freight_basis(client: TestClient) -> None:
    r = client.post(
        "/api/parse-reply",
        json={"reply_text": "GST 18%", "pending": {"quote_id": "B", "field": "gst_rate_pct"}},
    )
    assert r.status_code == 200
    assert "freight_basis" not in r.json()["updates"][0]


def test_draft_mock_all_languages(client: TestClient) -> None:
    for lang in ("en", "hi", "kn"):
        r = client.post("/api/draft", json=_draft_request(lang))
        assert r.status_code == 200, r.text
        body = DraftResponse.model_validate(r.json())
        assert body.needs_owner_approval is True and r.json()["needs_owner_approval"] is True
        assert body.language == lang and body.provider == "mock"
        assert body.guardrail.passed, body.guardrail.issues
        assert "9" not in body.message_native and "Supplier C" not in body.message_native


def test_explain_mock(client: TestClient) -> None:
    r = client.post("/api/explain", json={"result": load("analyze.result.v1.json"), "language": "en"})
    assert r.status_code == 200, r.text
    body = ExplainResponse.model_validate(r.json())
    assert body.guardrail.passed and 3 <= len(body.bullets) <= 5
    assert "Supplier C" in body.headline and "₹1" in body.headline


def test_invalid_json_body_gives_api_error(client: TestClient) -> None:
    r = client.post("/api/draft", json={"clarification": {}})
    assert r.status_code == 422
    err = ApiError.model_validate(r.json())
    assert err.error.code == "invalid_request"
    assert isinstance(err.error.details, list)


def test_extra_keys_rejected(client: TestClient) -> None:
    body = {"reply_text": "12", "pending": {"quote_id": "B", "field": "freight"}, "unexpected": 1}
    r = client.post("/api/parse-reply", json=body)
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_request"


def test_router_keeps_error_shape_in_a_bare_host_app() -> None:
    """The merge shim only calls include_router, so errors must be shaped inside the routes."""
    app = FastAPI()
    app.include_router(router)
    c = TestClient(app, raise_server_exceptions=False)
    r = c.post("/api/parse-reply", json={"nope": True})
    assert r.status_code == 422 and "error" in r.json()
    r = c.post("/api/extract", files=[("files", ("a.gif", b"GIF89a", "image/gif"))])
    assert r.status_code == 415 and r.json()["error"]["code"] == "unsupported_media_type"


def test_cors_for_vite_dev_server(client: TestClient) -> None:
    r = client.options(
        "/api/health/ai",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"},
    )
    assert r.headers.get("access-control-allow-origin") == "http://localhost:5173"
