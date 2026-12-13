"""Lyzr Agent Studio provider (`POST /v3/inference/chat/`)."""

from __future__ import annotations

import json
import uuid
from typing import Any

import httpx
from pydantic import BaseModel, ValidationError

from quotelens_ai.config import Settings
from quotelens_ai.drafting.prompts import draft_user_payload, explain_user_payload
from quotelens_ai.drafting.providers.base import (
    DraftInput,
    DraftText,
    ExplainInput,
    ExplainText,
    LLMError,
    NotConfigured,
)
from quotelens_ai.models import ProviderName


class _DraftJSON(BaseModel):
    message_native: str
    message_english: str


class _ExplainJSON(BaseModel):
    headline: str
    bullets: list[str]


def _strip_code_fences(text: str) -> str:
    s = text.strip()
    if s.startswith("```"):
        lines = s.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        s = "\n".join(lines).strip()
    return s


def _extract_agent_payload(data: Any) -> str:
    if isinstance(data, dict):
        for key in ("response", "agent_response", "message", "output"):
            if key in data and data[key] is not None:
                val = data[key]
                return json.dumps(val) if isinstance(val, dict) else _strip_code_fences(str(val))
        return json.dumps(data)
    return _strip_code_fences(str(data))


class LyzrProvider:
    name: ProviderName = "lyzr"

    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    def _call_agent(self, agent_id: str | None, message: str) -> str:
        api_key = (
            self._settings.lyzr_api_key.get_secret_value().strip()
            if self._settings.lyzr_api_key
            else ""
        )
        base_url = (self._settings.lyzr_base_url or "").strip().rstrip("/")
        aid = (agent_id or "").strip()

        if not api_key or not base_url or not aid:
            raise NotConfigured(
                "Lyzr is not configured (need LYZR_API_KEY, LYZR_BASE_URL, and agent_id)"
            )

        url = f"{base_url}/v3/inference/chat/"
        payload = {
            "user_id": "quotelens-owner",
            "agent_id": aid,
            "session_id": f"{aid}-{uuid.uuid4().hex[:10]}",
            "message": message,
        }
        headers = {
            "Content-Type": "application/json",
            "x-api-key": api_key,
        }

        try:
            with httpx.Client(timeout=self._settings.ai_timeout_s) as client:
                resp = client.post(url, headers=headers, json=payload)
        except httpx.HTTPError as exc:
            raise LLMError(f"Lyzr request failed: {exc}") from exc

        if resp.status_code >= 400:
            raise LLMError(f"Lyzr returned HTTP {resp.status_code}")

        try:
            data = resp.json()
        except ValueError as exc:
            raise LLMError("Lyzr returned non-JSON response") from exc

        return _extract_agent_payload(data)

    def draft(self, inp: DraftInput) -> DraftText:
        raw = self._call_agent(self._settings.lyzr_agent_id_draft, draft_user_payload(inp))
        try:
            out = _DraftJSON.model_validate_json(raw)
        except ValidationError as exc:
            raise LLMError("Lyzr draft did not match the schema") from exc
        return DraftText(
            message_native=out.message_native.strip(),
            message_english=out.message_english.strip(),
        )

    def explain(self, inp: ExplainInput) -> ExplainText:
        raw = self._call_agent(self._settings.lyzr_agent_id_explain, explain_user_payload(inp))
        try:
            out = _ExplainJSON.model_validate_json(raw)
        except ValidationError as exc:
            raise LLMError("Lyzr explanation did not match the schema") from exc
        return ExplainText(
            headline=out.headline.strip(),
            bullets=[b.strip() for b in out.bullets],
        )
