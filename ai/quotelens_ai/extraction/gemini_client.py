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
import time
from dataclasses import dataclass
from typing import Any, Protocol

from pydantic import BaseModel

from quotelens_ai.config import Settings

logger = logging.getLogger("quotelens_ai")

# "Model overloaded" / rate limit: usually gone within a second or two, so one retry is worth it.
OVERLOAD_CODES = {429, 503}
RETRIES_ON_OVERLOAD = 1
RETRY_DELAY_S = 1.5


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
    def __init__(self, api_key: str, model: str, timeout_s: float) -> None:
        self._api_key = api_key
        self.model = model
        self._timeout_ms = int(timeout_s * 1000)

    def generate_json(
        self, *, system: str, parts: list[Part], schema: type[BaseModel], temperature: float
    ) -> str:
        from google import genai
        from google.genai import errors, types

        contents: list[Any] = []  # list[types.Part]; the SDK union type is invariant
        for p in parts:
            if p.text is not None:
                contents.append(types.Part.from_text(text=p.text))
            elif p.data is not None and p.mime:
                contents.append(types.Part.from_bytes(data=p.data, mime_type=p.mime))
        client = genai.Client(api_key=self._api_key, http_options=types.HttpOptions(timeout=self._timeout_ms))
        config = types.GenerateContentConfig(
            system_instruction=system,
            temperature=temperature,
            response_mime_type="application/json",
            response_schema=schema,
        )
        for attempt in range(1 + RETRIES_ON_OVERLOAD):
            try:
                response = client.models.generate_content(model=self.model, contents=contents, config=config)
                break
            except errors.APIError as exc:
                code = getattr(exc, "code", None)
                # Log the status only: messages can echo request content.
                logger.warning("Gemini API error (HTTP %s), attempt %d.", code, attempt + 1)
                if code in OVERLOAD_CODES and attempt < RETRIES_ON_OVERLOAD:
                    time.sleep(RETRY_DELAY_S)
                    continue
                raise LLMError(f"Gemini API error (HTTP {code})") from exc
            except Exception as exc:  # timeouts and transport errors surface as httpx / OS errors
                logger.warning("Gemini call failed: %s", type(exc).__name__)
                raise LLMError(f"Gemini call failed: {type(exc).__name__}") from exc
        text = response.text
        if not text:
            raise LLMError("Gemini returned an empty response")
        return text


def make_client(settings: Settings, timeout_s: float | None = None) -> JsonLLM:
    """Factory used by every caller. Tests monkeypatch this to inject a fake model."""
    if not settings.gemini_configured or settings.gemini_api_key is None:
        raise NotConfigured("GEMINI_API_KEY is not set")
    return GeminiClient(
        settings.gemini_api_key.get_secret_value(),
        settings.gemini_model,
        timeout_s if timeout_s is not None else settings.ai_timeout_s,
    )
