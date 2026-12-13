"""Provider interface shared by Lyzr, Gemini and the mock. Every provider returns the same types."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Protocol

from quotelens_ai.extraction.gemini_client import LLMError, NotConfigured
from quotelens_ai.models import AnalyzeResult, ClarField, Lang, ProviderName

__all__ = ["DraftInput", "DraftText", "ExplainInput", "ExplainText", "LLMError", "NotConfigured", "Provider"]


@dataclass(frozen=True)
class DraftInput:
    """Only what the supplier may see. The flip threshold, rivals and cost of capital are never included."""

    language: Lang
    field: ClarField
    supplier_name: str
    contact_name: str | None
    owner_name: str
    material: str
    quoted_figures: tuple[tuple[str, float], ...]
    retry_issues: tuple[str, ...] = ()


@dataclass(frozen=True)
class DraftText:
    message_native: str
    message_english: str


@dataclass(frozen=True)
class ExplainInput:
    result: AnalyzeResult
    language: Lang
    allowed_numbers: tuple[str, ...]
    retry_issues: tuple[str, ...] = ()


@dataclass(frozen=True)
class ExplainText:
    headline: str
    bullets: list[str] = field(default_factory=list)


class Provider(Protocol):
    name: ProviderName

    def draft(self, inp: DraftInput) -> DraftText: ...

    def explain(self, inp: ExplainInput) -> ExplainText: ...
