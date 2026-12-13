"""Shared test helpers. Tests are hermetic: no network, no real keys, unless marked `live`."""

from __future__ import annotations

import json
import os
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import BaseModel

from quotelens_ai.config import Settings, get_settings
from quotelens_ai.drafting import service
from quotelens_ai.extraction import gemini_client
from quotelens_ai.extraction.gemini_client import JsonLLM, LLMError, Part

FIXTURES = Path(__file__).parent / "fixtures"


def _real_key() -> str:
    """Key for `live` tests: from the environment, else from ai/.env (read before tests blank it)."""
    if os.environ.get("GEMINI_API_KEY"):
        return os.environ["GEMINI_API_KEY"]
    key = Settings().gemini_api_key
    return key.get_secret_value() if key else ""


REAL_GEMINI_KEY = _real_key()

SAMPLE_A = "Sir PP granules 60/kg, transport 6/kg extra. Dispatch in 3 days"
SAMPLE_B = "PP dana 56 rs kg. freight actual alag se"
SAMPLE_C = "Rate 63/kg. Freight 2/kg to your gate. Advance payment."
SAMPLES = f"{SAMPLE_A}\n\n{SAMPLE_B}\n\n{SAMPLE_C}"


def load(name: str) -> dict[str, Any]:
    data: dict[str, Any] = json.loads((FIXTURES / name).read_text(encoding="utf-8"))
    return data


@pytest.fixture(autouse=True)
def hermetic_env(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    for key, value in {
        "AI_MODE": "mock",
        "GEMINI_API_KEY": "",
        "GEMINI_MODEL": "gemini-3.5-flash-lite",
        "GEMINI_FALLBACK_MODELS": "gemini-3.1-flash-lite,gemini-3.8-flash",
        "GEMINI_RPM_PER_MODEL": "14",
        "DRAFT_PROVIDER": "mock",
        "LYZR_API_KEY": "",
        "LYZR_AGENT_ID_DRAFT": "",
        "LYZR_AGENT_ID_EXPLAIN": "",
        "LYZR_BASE_URL": "",
    }.items():
        monkeypatch.setenv(key, value)
    get_settings.cache_clear()
    service.clear_cache()
    yield
    get_settings.cache_clear()
    service.clear_cache()


@pytest.fixture
def client() -> TestClient:
    from quotelens_ai.api import dev_app

    return TestClient(dev_app, raise_server_exceptions=False)


def live_settings(**overrides: Any) -> Settings:
    base: dict[str, Any] = {"ai_mode": "live", "gemini_api_key": "test-key", "draft_provider": "gemini"}
    base.update(overrides)
    return Settings(**base)


class FakeLLM:
    """Scripted stand-in for Gemini. Each response is a JSON string, a dict, or an exception."""

    def __init__(self, responses: list[Any]) -> None:
        self.responses = list(responses)
        self.calls: list[dict[str, Any]] = []

    def generate_json(
        self, *, system: str, parts: list[Part], schema: type[BaseModel], temperature: float
    ) -> str:
        self.calls.append({"system": system, "parts": parts, "schema": schema, "temperature": temperature})
        if not self.responses:
            raise LLMError("no scripted response left")
        nxt = self.responses.pop(0)
        if isinstance(nxt, Exception):
            raise nxt
        if callable(nxt):
            nxt = nxt(parts)
        return nxt if isinstance(nxt, str) else json.dumps(nxt, ensure_ascii=False)


@pytest.fixture
def fake_llm(monkeypatch: pytest.MonkeyPatch) -> Callable[[list[Any]], FakeLLM]:
    def install(responses: list[Any]) -> FakeLLM:
        fake = FakeLLM(responses)

        def make_client(_settings: Settings, _timeout_s: float | None = None) -> JsonLLM:
            return fake

        monkeypatch.setattr(gemini_client, "make_client", make_client)
        return fake

    return install


def raw_field(value: Any = None, source_id: str | None = None, snippet: str | None = None,
              confidence: float = 0.0, locator: str | None = None) -> dict[str, Any]:  # fmt: skip
    return {
        "value": value,
        "source_id": source_id,
        "snippet": snippet,
        "locator": locator,
        "confidence": confidence,
    }


def raw_quote(**fields: dict[str, Any]) -> dict[str, Any]:
    names = ["supplier_name", "material", "grade", "spec", "price", "price_unit", "freight", "freight_basis",
             "gst_rate_pct", "payment_days"]  # fmt: skip
    q: dict[str, Any] = {n: fields.get(n, raw_field()) for n in names}
    q["language_detected"] = fields.pop("language_detected", "en") if "language_detected" in fields else "en"
    q["notes"] = []
    return q
