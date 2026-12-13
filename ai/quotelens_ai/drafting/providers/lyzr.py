"""Lyzr Agent Studio provider.

# VERIFY AGAINST LYZR DOCS
The exact Lyzr inference request (URL path, auth header name, body fields, where the agent's
answer sits in the response) has not been given to us yet. Per the team rules we do not guess
endpoint paths or header names. Until Ekansh pastes the "example request" from the agent's
API panel in Lyzr Agent Studio, this provider raises `NotConfigured`, and the service falls
back to Gemini, then to the mock, with `provider` reporting what was really used.

When the example arrives, implement `_call_agent()` exactly as shown there (httpx, timeout =
AI_TIMEOUT_S), keep `draft()` / `explain()` as they are, and add a test with a recorded response.
The agents' instructions live in `ai/lyzr/drafter_agent.md` and `ai/lyzr/explainer_agent.md`.
"""

from __future__ import annotations

from quotelens_ai.config import Settings
from quotelens_ai.drafting.prompts import draft_user_payload, explain_user_payload
from quotelens_ai.drafting.providers.base import (
    DraftInput,
    DraftText,
    ExplainInput,
    ExplainText,
    NotConfigured,
)
from quotelens_ai.models import ProviderName


class LyzrProvider:
    name: ProviderName = "lyzr"

    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    def _call_agent(self, agent_id: str | None, message: str) -> str:
        # VERIFY AGAINST LYZR DOCS: replace this with the request from the Lyzr API panel.
        del agent_id, message
        raise NotConfigured(
            "Lyzr request format not verified yet: waiting for the example request from Lyzr Agent Studio"
        )

    def draft(self, inp: DraftInput) -> DraftText:
        self._call_agent(self._settings.lyzr_agent_id_draft, draft_user_payload(inp))
        raise NotConfigured("unreachable until _call_agent is implemented")

    def explain(self, inp: ExplainInput) -> ExplainText:
        self._call_agent(self._settings.lyzr_agent_id_explain, explain_user_payload(inp))
        raise NotConfigured("unreachable until _call_agent is implemented")
