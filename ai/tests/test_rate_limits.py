"""Gemini free-tier quota handling: 15 requests/minute per model, fallback models, 429 cool-downs."""

from __future__ import annotations

from typing import Any

import pytest
from google.genai import errors
from pydantic import BaseModel

from quotelens_ai.config import Settings
from quotelens_ai.extraction import gemini_client
from quotelens_ai.extraction.gemini_client import (
    GeminiClient,
    LLMError,
    ModelRateLimiter,
    Part,
    retry_delay_s,
)


class Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


class Schema(BaseModel):
    ok: bool


def quota_error(delay: str = "26s") -> errors.APIError:
    return errors.APIError(
        429,
        {
            "error": {
                "code": 429,
                "status": "RESOURCE_EXHAUSTED",
                "message": "quota",
                "details": [
                    {
                        "@type": "type.googleapis.com/google.rpc.QuotaFailure",
                        "violations": [{"quotaId": "GenerateRequestsPerMinutePerProjectPerModel-FreeTier"}],
                    },
                    {"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": delay},
                ],
            }
        },
    )


class ScriptedClient(GeminiClient):
    """GeminiClient with the network call replaced by a script per model."""

    def __init__(self, script: dict[str, list[Any]], limiter: ModelRateLimiter, rpm: int = 14) -> None:
        super().__init__("key", list(script), timeout_s=5, rpm=rpm, limiter=limiter)
        self.script = script
        self.sent: list[str] = []

    def _send(
        self, model: str, contents: list[Any], system: str, schema: type[BaseModel], temperature: float
    ) -> str:
        self.sent.append(model)
        nxt = self.script[model].pop(0) if self.script[model] else '{"ok": true}'
        if isinstance(nxt, Exception):
            raise nxt
        return str(nxt)


def call(client: GeminiClient) -> str:
    return client.generate_json(system="s", parts=[Part(text="x")], schema=Schema, temperature=0)


def test_limiter_counts_a_sliding_minute() -> None:
    clock = Clock()
    lim = ModelRateLimiter(clock)
    assert all(lim.try_acquire("m", 3) for _ in range(3))
    assert not lim.try_acquire("m", 3)
    assert lim.seconds_until_free("m", 3) == pytest.approx(60)
    clock.now += 60
    assert lim.try_acquire("m", 3)


def test_limiter_cool_down() -> None:
    clock = Clock()
    lim = ModelRateLimiter(clock)
    lim.cool_down("m", 26)
    assert not lim.try_acquire("m", 14)
    clock.now += 26
    assert lim.try_acquire("m", 14)


def test_retry_delay_parsed_from_google_error() -> None:
    assert retry_delay_s(quota_error("26s")) == 26
    assert retry_delay_s(RuntimeError("x")) == gemini_client.DEFAULT_COOLDOWN_S


def test_switches_model_before_quota_is_hit() -> None:
    lim = ModelRateLimiter(Clock())
    client = ScriptedClient({"lite": [], "lite-2": [], "flash": []}, lim, rpm=2)
    for _ in range(5):
        call(client)
    assert client.sent == ["lite", "lite", "lite-2", "lite-2", "flash"]


def test_429_cools_model_down_and_falls_back_immediately() -> None:
    lim = ModelRateLimiter(Clock())
    client = ScriptedClient({"lite": [quota_error()], "lite-2": []}, lim)
    assert call(client) == '{"ok": true}'
    assert client.sent == ["lite", "lite-2"] and client.last_model == "lite-2"
    call(client)
    assert client.sent[-1] == "lite-2", "the rate-limited model rests for Google's retryDelay"


def test_overloaded_and_timeout_fall_back() -> None:
    lim = ModelRateLimiter(Clock())
    overloaded = errors.APIError(503, {"error": {"code": 503, "status": "UNAVAILABLE", "message": "busy"}})
    client = ScriptedClient({"a": [overloaded], "b": [TimeoutError()], "c": []}, lim)
    call(client)
    assert client.sent == ["a", "b", "c"]


def test_client_errors_do_not_fall_back() -> None:
    lim = ModelRateLimiter(Clock())
    bad = errors.APIError(400, {"error": {"code": 400, "status": "INVALID_ARGUMENT", "message": "bad"}})
    client = ScriptedClient({"a": [bad], "b": []}, lim)
    with pytest.raises(LLMError):
        call(client)
    assert client.sent == ["a"]


def test_all_models_exhausted_raises_so_the_app_uses_its_offline_fallback(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(gemini_client, "MAX_WAIT_FOR_SLOT_S", 0.0)
    lim = ModelRateLimiter(Clock())
    client = ScriptedClient({"a": [quota_error()], "b": [quota_error()]}, lim)
    with pytest.raises(LLMError):
        call(client)


def test_settings_model_chain() -> None:
    s = Settings(gemini_model="x", gemini_fallback_models="y, x ,z,")
    assert s.gemini_models == ["x", "y", "z"]
    assert Settings().gemini_models == ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.8-flash"]
