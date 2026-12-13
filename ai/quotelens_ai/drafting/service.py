"""Provider-agnostic drafting service with automatic fallback and guardrail-driven regeneration.

Order: chosen provider -> gemini -> mock (duplicates removed). A provider that fails
(NotConfigured, timeout, HTTP error, bad JSON) is skipped with a warning in the log. A provider
whose output fails the guardrail is asked once more with the issues listed; if it fails again,
its output is returned with `guardrail.passed = false` and the UI blocks approval.
"""

from __future__ import annotations

import hashlib
import json
import logging
import uuid
from collections import OrderedDict
from collections.abc import Callable
from typing import TypeVar

from quotelens_ai.config import Settings
from quotelens_ai.drafting.guardrail import check_draft
from quotelens_ai.drafting.providers.base import DraftInput, DraftText, LLMError, Provider
from quotelens_ai.drafting.providers.gemini import GeminiProvider
from quotelens_ai.drafting.providers.lyzr import LyzrProvider
from quotelens_ai.drafting.providers.mock import MockProvider
from quotelens_ai.models import DraftRequest, DraftResponse, GuardrailResult, ProviderName

logger = logging.getLogger("quotelens_ai")

R = TypeVar("R")

_CACHE_MAX = 128
_cache: OrderedDict[str, object] = OrderedDict()


def provider_order(settings: Settings) -> list[ProviderName]:
    order: list[ProviderName] = []
    for name in (settings.draft_provider, "gemini", "mock"):
        if name not in order:
            order.append(name)
        if name == "mock":
            break  # the mock never fails, so nothing after it would ever run
    if settings.ai_mode == "mock":
        return ["mock"]  # AI_MODE=mock: never touch the network
    return order


def make_provider(name: ProviderName, settings: Settings) -> Provider:
    if name == "lyzr":
        return LyzrProvider(settings)
    if name == "gemini":
        return GeminiProvider(settings)
    return MockProvider()


def _cache_key(kind: str, provider: str, payload: object) -> str:
    raw = json.dumps(payload, sort_keys=True, ensure_ascii=False, default=str)
    return hashlib.sha256(f"{kind}|{provider}|{raw}".encode()).hexdigest()


def clear_cache() -> None:
    _cache.clear()


def run_chain(
    settings: Settings,
    kind: str,
    cache_payload: object,
    generate: Callable[[Provider, tuple[str, ...]], R],
    check: Callable[[R], GuardrailResult],
) -> tuple[R, GuardrailResult, ProviderName]:
    """Try providers in order; regenerate once on guardrail failure. Mock is the final safety net."""
    last_error: str | None = None
    for name in provider_order(settings):
        key = _cache_key(kind, name, cache_payload)
        if name != "mock" and key in _cache:
            cached = _cache[key]
            _cache.move_to_end(key)
            return cached  # type: ignore[return-value]
        try:
            provider = make_provider(name, settings)
            out = generate(provider, ())
            verdict = check(out)
            if not verdict.passed:
                logger.info("%s %s failed the guardrail; regenerating once.", name, kind)
                out = generate(provider, tuple(verdict.issues))
                verdict = check(out)
        except LLMError as exc:
            last_error = f"{name}: {exc}"
            logger.warning("Provider %s failed for %s (%s); falling back.", name, kind, type(exc).__name__)
            continue
        result = (out, verdict, name)
        if name != "mock" and verdict.passed:
            _cache[key] = result
            if len(_cache) > _CACHE_MAX:
                _cache.popitem(last=False)
        return result
    # Unreachable in practice: the mock provider never raises.
    raise RuntimeError(f"all providers failed; last error: {last_error}")


def draft_input(req: DraftRequest, retry: tuple[str, ...] = ()) -> DraftInput:
    return DraftInput(
        language=req.supplier.preferred_language,
        field=req.clarification.field,
        supplier_name=req.supplier.name,
        contact_name=req.supplier.contact_name,
        owner_name=req.owner_name,
        material=req.material_label,
        quoted_figures=tuple((f.label, float(f.value)) for f in req.supplier_quoted_figures),
        retry_issues=retry,
    )


def draft(req: DraftRequest, settings: Settings) -> DraftResponse:
    def generate(provider: Provider, issues: tuple[str, ...]) -> DraftText:
        return provider.draft(draft_input(req, issues))

    def check(out: DraftText) -> GuardrailResult:
        return check_draft(req, out.message_native, out.message_english)

    # The cache key covers everything the guardrail looks at, not only what the model sees.
    text, verdict, used = run_chain(settings, "draft", req.model_dump(mode="json"), generate, check)
    return DraftResponse(
        draft_id=f"draft-{uuid.uuid4().hex[:12]}",
        language=req.supplier.preferred_language,
        message_native=text.message_native,
        message_english=text.message_english,
        needs_owner_approval=True,
        guardrail=verdict,
        provider=used,
    )
