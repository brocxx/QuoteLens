"""Gemini provider for drafting and explaining (structured JSON output)."""

from __future__ import annotations

from pydantic import BaseModel, ValidationError

from quotelens_ai.config import Settings
from quotelens_ai.drafting.prompts import (
    DRAFT_SYSTEM,
    EXPLAIN_SYSTEM,
    draft_user_payload,
    explain_user_payload,
)
from quotelens_ai.drafting.providers.base import DraftInput, DraftText, ExplainInput, ExplainText, LLMError
from quotelens_ai.extraction import gemini_client
from quotelens_ai.extraction.gemini_client import Part
from quotelens_ai.models import ProviderName

DRAFT_TEMPERATURE = 0.2
EXPLAIN_TEMPERATURE = 0.1


class _DraftJSON(BaseModel):
    message_native: str
    message_english: str


class _ExplainJSON(BaseModel):
    headline: str
    bullets: list[str]


class GeminiProvider:
    name: ProviderName = "gemini"

    def __init__(self, settings: Settings) -> None:
        self._client = gemini_client.make_client(settings)  # raises NotConfigured without a key

    def draft(self, inp: DraftInput) -> DraftText:
        text = self._client.generate_json(
            system=DRAFT_SYSTEM,
            parts=[Part(text=draft_user_payload(inp))],
            schema=_DraftJSON,
            temperature=DRAFT_TEMPERATURE,
        )
        try:
            out = _DraftJSON.model_validate_json(text)
        except ValidationError as exc:
            raise LLMError("Gemini draft did not match the schema") from exc
        return DraftText(
            message_native=out.message_native.strip(), message_english=out.message_english.strip()
        )

    def explain(self, inp: ExplainInput) -> ExplainText:
        text = self._client.generate_json(
            system=EXPLAIN_SYSTEM,
            parts=[Part(text=explain_user_payload(inp))],
            schema=_ExplainJSON,
            temperature=EXPLAIN_TEMPERATURE,
        )
        try:
            out = _ExplainJSON.model_validate_json(text)
        except ValidationError as exc:
            raise LLMError("Gemini explanation did not match the schema") from exc
        return ExplainText(headline=out.headline.strip(), bullets=[b.strip() for b in out.bullets])
