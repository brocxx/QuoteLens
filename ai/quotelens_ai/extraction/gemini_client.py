"""Thin wrapper over the official Google Gen AI SDK (`google-genai`).

Verified against the installed SDK source (google-genai 3.9.0):
`genai.Client(api_key=..., http_options=types.HttpOptions(timeout=<ms>))`,
`client.models.generate_content(model=..., contents=[...], config=types.GenerateContentConfig(...))`,
`types.Part.from_text(text=...)`, `types.Part.from_bytes(data=..., mime_type=...)`, `response.text`.
`response_schema` accepts a Pydantic model class (converted by the SDK, Optional -> nullable).

Everything else in the package talks to the `JsonLLM` protocol, so tests inject fakes and no
test ever needs the network.
"""

from __future__ import annotations

import logging
import threading
import time
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Protocol

from pydantic import BaseModel

from quotelens_ai.config import Settings

logger = logging.getLogger("quotelens_ai")

# The free tier allows 15 requests per minute *per model* (measured: Google's 429 names the quota
# "GenerateRequestsPerMinutePerProjectPerModel-FreeTier", value 15). So we count our own calls per
# model, move to the next model in GEMINI_FALLBACK_MODELS before a model's minute is used up, and
# rest a model for Google's retryDelay after a 429.
WINDOW_S = 60.0
FALLBACK_CODES = {429, 500, 502, 503, 504}  # rate limit, overloaded, deadline: another model may answer
MAX_WAIT_FOR_SLOT_S = 8.0  # if every model is busy, wait this long at most for a free slot
DEFAULT_COOLDOWN_S = 30.0


class ModelRateLimiter:
    """Process-wide sliding-window request counter per model, plus 429 cool-downs."""

    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._lock = threading.Lock()
        self._calls: dict[str, deque[float]] = {}
        self._cooldown_until: dict[str, float] = {}

    def _prune(self, model: str, now: float) -> deque[float]:
        q = self._calls.setdefault(model, deque())
        while q and now - q[0] >= WINDOW_S:
            q.popleft()
        return q

    def try_acquire(self, model: str, rpm: int) -> bool:
        """Reserve one request for `model` if it is under its per-minute budget and not cooling down."""
        with self._lock:
            now = self._clock()
            if self._cooldown_until.get(model, 0.0) > now:
                return False
            q = self._prune(model, now)
            if len(q) >= rpm:
                return False
            q.append(now)
            return True

    def seconds_until_free(self, model: str, rpm: int) -> float:
        with self._lock:
            now = self._clock()
            wait = max(0.0, self._cooldown_until.get(model, 0.0) - now)
            q = self._prune(model, now)
            if len(q) >= rpm:
                wait = max(wait, WINDOW_S - (now - q[0]))
            return wait

    def cool_down(self, model: str, seconds: float) -> None:
        with self._lock:
            self._cooldown_until[model] = self._clock() + seconds

    def reset(self) -> None:
        with self._lock:
            self._calls.clear()
            self._cooldown_until.clear()


LIMITER = ModelRateLimiter()


def retry_delay_s(exc: Exception) -> float:
    """Google's suggested wait from a 429 (RetryInfo.retryDelay, e.g. "26s"), else a default."""
    details = getattr(exc, "details", None)
    if isinstance(details, dict):
        for item in (details.get("error") or {}).get("details", []) or []:
            if isinstance(item, dict) and "RetryInfo" in str(item.get("@type", "")):
                raw = str(item.get("retryDelay", "")).rstrip("s")
                try:
                    return max(1.0, float(raw))
                except ValueError:
                    break
    return DEFAULT_COOLDOWN_S


class LLMError(Exception):
    """A provider call failed (network, timeout, HTTP 4xx/5xx, empty answer)."""


class NotConfigured(LLMError):
    """The provider has no key / endpoint configured."""


@dataclass(frozen=True)
class Part:
    """One piece of model input: text, or raw bytes with a mime type."""

    text: str | None = None
    data: bytes | None = None
    mime: str | None = None


class JsonLLM(Protocol):
    def generate_json(
        self, *, system: str, parts: list[Part], schema: type[BaseModel], temperature: float
    ) -> str: ...


class GeminiClient:
    """Calls Gemini with structured output, spreading load across a list of models."""

    def __init__(
        self,
        api_key: str,
        models: list[str],
        timeout_s: float,
        rpm: int = 14,
        limiter: ModelRateLimiter | None = None,
    ) -> None:
        if not models:
            raise ValueError("at least one Gemini model is required")
        self._api_key = api_key
        self.models = models
        self._timeout_s = timeout_s
        self._rpm = rpm
        self._limiter = limiter or LIMITER
        self.last_model: str | None = None

    @property
    def model(self) -> str:
        return self.models[0]

    def _send(
        self, model: str, contents: list[Any], system: str, schema: type[BaseModel], temperature: float
    ) -> str:
        """One request to one model. Raises errors.APIError or transport errors."""
        from google import genai
        from google.genai import types

        client = genai.Client(
            api_key=self._api_key, http_options=types.HttpOptions(timeout=int(self._timeout_s * 1000))
        )
        response = client.models.generate_content(
            model=model,
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=system,
                temperature=temperature,
                response_mime_type="application/json",
                response_schema=schema,
            ),
        )
        text = response.text
        if not text:
            raise LLMError("Gemini returned an empty response")
        return text

    def _pick_model(self, tried: set[str]) -> str | None:
        candidates = [m for m in self.models if m not in tried]
        for m in candidates:
            if self._limiter.try_acquire(m, self._rpm):
                return m
        if not candidates:
            return None
        # Every remaining model is at its per-minute budget: wait briefly for the first free slot.
        wait = min(self._limiter.seconds_until_free(m, self._rpm) for m in candidates)
        if wait > MAX_WAIT_FOR_SLOT_S:
            return None
        time.sleep(wait + 0.05)
        for m in candidates:
            if self._limiter.try_acquire(m, self._rpm):
                return m
        return None

    def generate_json(
        self, *, system: str, parts: list[Part], schema: type[BaseModel], temperature: float
    ) -> str:
        from google.genai import errors, types

        contents: list[Any] = []  # list[types.Part]; the SDK union type is invariant
        for p in parts:
            if p.text is not None:
                contents.append(types.Part.from_text(text=p.text))
            elif p.data is not None and p.mime:
                contents.append(types.Part.from_bytes(data=p.data, mime_type=p.mime))

        tried: set[str] = set()
        last_error = "no Gemini model available"
        while True:
            model = self._pick_model(tried)
            if model is None:
                logger.warning("All Gemini models are busy or failed: %s", last_error)
                raise LLMError(f"Gemini unavailable ({last_error})")
            tried.add(model)
            try:
                text = self._send(model, contents, system, schema, temperature)
                self.last_model = model
                return text
            except errors.APIError as exc:
                code = getattr(exc, "code", None)
                # Log the status only: messages can echo request content.
                logger.warning("Gemini %s: HTTP %s.", model, code)
                last_error = f"{model} HTTP {code}"
                if code == 429:
                    self._limiter.cool_down(model, retry_delay_s(exc))
                if code not in FALLBACK_CODES:
                    raise LLMError(f"Gemini API error (HTTP {code})") from exc
            except LLMError as exc:
                last_error = f"{model}: {exc}"
            except Exception as exc:  # timeouts and transport errors surface as httpx / OS errors
                logger.warning("Gemini %s call failed: %s", model, type(exc).__name__)
                last_error = f"{model} {type(exc).__name__}"


def make_client(settings: Settings, timeout_s: float | None = None) -> JsonLLM:
    """Factory used by every caller. Tests monkeypatch this to inject a fake model."""
    if not settings.gemini_configured or settings.gemini_api_key is None:
        raise NotConfigured("GEMINI_API_KEY is not set")
    return GeminiClient(
        settings.gemini_api_key.get_secret_value(),
        settings.gemini_models,
        timeout_s if timeout_s is not None else settings.ai_timeout_s,
        rpm=settings.gemini_rpm_per_model,
    )
