"""Unit tests for LyzrProvider against mocked /v3/inference/chat/ responses."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import httpx
import pytest
from pydantic import SecretStr

from quotelens_ai.config import Settings
from quotelens_ai.drafting.providers.base import ExplainInput, LLMError, NotConfigured
from quotelens_ai.drafting.providers.lyzr import LyzrProvider
from quotelens_ai.drafting.service import draft_input
from quotelens_ai.models import AnalyzeResult, DraftRequest

FIXTURES = Path(__file__).parent / "fixtures"


def load_fixture(name: str) -> dict[str, Any]:
    data: dict[str, Any] = json.loads((FIXTURES / name).read_text(encoding="utf-8"))
    return data


def _lyzr_settings() -> Settings:
    return Settings(
        ai_mode="live",
        draft_provider="lyzr",
        lyzr_api_key=SecretStr("test-lyzr-key"),
        lyzr_base_url="https://agent-prod.studio.lyzr.ai",
        lyzr_agent_id_draft="6b1e98802e54a200f8a8d635",
        lyzr_agent_id_explain="6b1e9954a1408f543b98ab05",
    )


def test_lyzr_raises_not_configured_when_missing_keys() -> None:
    req = DraftRequest.model_validate(
        {
            "clarification": load_fixture("analyze.result.v1.json")["clarifications"][0],
            "supplier": {"name": "Supplier B", "preferred_language": "hi"},
            "owner_name": "Owner",
            "material_label": "PP granules",
            "supplier_quoted_figures": [{"label": "price_per_kg", "value": 56}],
        }
    )
    with pytest.raises(NotConfigured):
        LyzrProvider(Settings()).draft(draft_input(req))


def test_lyzr_draft_and_explain_parse_response(monkeypatch: pytest.MonkeyPatch) -> None:
    captured: list[dict[str, Any]] = []

    class FakeClient:
        def __init__(self, **_kwargs: Any) -> None:
            pass

        def __enter__(self) -> FakeClient:
            return self

        def __exit__(self, *_args: Any) -> None:
            pass

        def post(self, url: str, headers: dict[str, str], json: dict[str, Any]) -> httpx.Response:
            captured.append({"url": url, "headers": headers, "json": json})
            if json["agent_id"] == "6b1e98802e54a200f8a8d635":
                body = {
                    "response": (
                        '{"message_native": "नमस्ते, ₹56/kg के लिए धन्यवाद। फ्रेट कितना होगा?", '
                        '"message_english": "Hello, thank you for Rs 56/kg. What is the freight?"}'
                    )
                }
            else:
                body = {
                    "response": (
                        '{"headline": "Supplier C is safest: max overpayment ₹1/kg.", '
                        '"bullets": ["Supplier A ₹66", "Supplier B ₹64-70", "Supplier C ₹65"]}'
                    )
                }
            return httpx.Response(200, json=body)

    monkeypatch.setattr("quotelens_ai.drafting.providers.lyzr.httpx.Client", FakeClient)

    provider = LyzrProvider(_lyzr_settings())

    d_req = DraftRequest.model_validate(
        {
            "clarification": load_fixture("analyze.result.v1.json")["clarifications"][0],
            "supplier": {"name": "Supplier B", "preferred_language": "hi"},
            "owner_name": "Owner",
            "material_label": "PP granules",
            "supplier_quoted_figures": [{"label": "price_per_kg", "value": 56}],
        }
    )
    d_out = provider.draft(draft_input(d_req))
    assert "56" in d_out.message_native
    assert captured[0]["url"] == "https://agent-prod.studio.lyzr.ai/v3/inference/chat/"
    assert captured[0]["headers"]["x-api-key"] == "test-lyzr-key"
    assert json.loads(captured[0]["json"]["message"])["language"] == "hi"

    e_inp = ExplainInput(
        result=AnalyzeResult.model_validate(load_fixture("analyze.result.v1.json")),
        language="en",
        allowed_numbers=("1", "64", "65", "66", "70"),
    )
    e_out = provider.explain(e_inp)
    assert len(e_out.bullets) == 3
    assert captured[1]["json"]["agent_id"] == "6b1e9954a1408f543b98ab05"


def test_lyzr_http_500_raises_llm_error(monkeypatch: pytest.MonkeyPatch) -> None:
    class FakeClient:
        def __init__(self, **_kwargs: Any) -> None:
            pass

        def __enter__(self) -> FakeClient:
            return self

        def __exit__(self, *_args: Any) -> None:
            pass

        def post(self, _url: str, **_kwargs: Any) -> httpx.Response:
            return httpx.Response(500, json={"error": "upstream"})

    monkeypatch.setattr("quotelens_ai.drafting.providers.lyzr.httpx.Client", FakeClient)
    provider = LyzrProvider(_lyzr_settings())
    e_inp = ExplainInput(
        result=AnalyzeResult.model_validate(load_fixture("analyze.result.v1.json")),
        language="en",
        allowed_numbers=("1", "64", "65", "66", "70"),
    )
    with pytest.raises(LLMError):
        provider.explain(e_inp)
