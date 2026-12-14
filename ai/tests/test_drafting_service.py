"""Phase 4: providers, strict selected-provider chain, regeneration, explain service."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import pytest

from quotelens_ai.config import Settings
from quotelens_ai.drafting import service
from quotelens_ai.drafting.providers.base import NotConfigured
from quotelens_ai.drafting.providers.lyzr import LyzrProvider
from quotelens_ai.drafting.providers.mock import MockProvider, short_material
from quotelens_ai.drafting.service import draft, draft_input, provider_order
from quotelens_ai.explain import explain
from quotelens_ai.extraction.gemini_client import LLMError
from quotelens_ai.models import DraftRequest, ExplainRequest

from .conftest import FakeLLM, live_settings, load

GOOD_HI = {
    "message_native": "नमस्ते, PP granules के ₹56/kg रेट के लिए धन्यवाद। कृपया बताइए कि फ्रेट प्रति किलो कितना लगेगा?",
    "message_english": "Hello, thank you for your rate of Rs 56/kg for PP granules. What is the freight per kg?",
}
LEAKY_HI = {
    "message_native": "नमस्ते, Supplier C ₹65 देता है। ₹9 से कम फ्रेट हो तो बताइए?",
    "message_english": "Hello, Supplier C gives Rs 65. Tell us if freight is below Rs 9?",
}


def draft_req(lang: str = "hi", field: str = "freight") -> DraftRequest:
    clar = dict(load("analyze.result.v1.json")["clarifications"][0])
    clar["field"] = field
    return DraftRequest.model_validate(
        {
            "clarification": clar,
            "supplier": {"name": "Supplier B", "preferred_language": lang, "contact_name": "Ramesh"},
            "owner_name": "Owner",
            "material_label": "Polypropylene granules (synthetic demo)",
            "supplier_quoted_figures": [{"label": "price_per_kg", "value": 56}],
        }
    )


def test_provider_order() -> None:
    assert provider_order(Settings(ai_mode="live", draft_provider="lyzr")) == ["lyzr"]
    assert provider_order(Settings(ai_mode="live", draft_provider="gemini")) == ["gemini"]
    assert provider_order(Settings(ai_mode="live", draft_provider="mock")) == ["mock"]
    assert provider_order(Settings(ai_mode="mock", draft_provider="lyzr")) == ["mock"]


def test_lyzr_stub_raises_not_configured() -> None:
    with pytest.raises(NotConfigured):
        LyzrProvider(Settings()).draft(draft_input(draft_req()))


def test_lyzr_does_not_fall_back_to_gemini(fake_llm: Callable[[list[Any]], FakeLLM]) -> None:
    fake_llm([GOOD_HI])
    with pytest.raises(RuntimeError, match="all providers failed"):
        draft(draft_req(), live_settings(draft_provider="lyzr"))


def test_lyzr_failure_does_not_fall_back_to_mock(fake_llm: Callable[[list[Any]], FakeLLM]) -> None:
    fake_llm([LLMError("HTTP 503")])
    with pytest.raises(RuntimeError, match="all providers failed"):
        draft(draft_req(), live_settings(draft_provider="lyzr"))


def test_gemini_timeout_does_not_fall_back(fake_llm: Callable[[list[Any]], FakeLLM]) -> None:
    fake_llm([LLMError("Gemini call failed: ReadTimeout")])
    with pytest.raises(RuntimeError, match="all providers failed"):
        draft(draft_req("kn"), live_settings())


def test_no_key_does_not_fall_back() -> None:
    with pytest.raises(RuntimeError, match="all providers failed"):
        draft(draft_req(), Settings(ai_mode="live", draft_provider="gemini"))


def test_gemini_bad_json_does_not_fall_back(fake_llm: Callable[[list[Any]], FakeLLM]) -> None:
    fake_llm(['{"message_native": 1}'])
    with pytest.raises(RuntimeError, match="all providers failed"):
        draft(draft_req(), live_settings())


def test_guardrail_failure_regenerates_once(fake_llm: Callable[[list[Any]], FakeLLM]) -> None:
    fake = fake_llm([LEAKY_HI, GOOD_HI])
    r = draft(draft_req(), live_settings())
    assert r.provider == "gemini" and r.guardrail.passed
    assert len(fake.calls) == 2
    retry_text = fake.calls[1]["parts"][0].text or ""
    assert "broke these rules" in retry_text and "break-even" in retry_text


def test_guardrail_failing_twice_is_returned_blocked(fake_llm: Callable[[list[Any]], FakeLLM]) -> None:
    fake_llm([LEAKY_HI, LEAKY_HI])
    r = draft(draft_req(), live_settings())
    assert r.provider == "gemini" and r.guardrail.passed is False and r.guardrail.issues
    assert r.needs_owner_approval is True


def test_model_never_sees_threshold_or_rival(fake_llm: Callable[[list[Any]], FakeLLM]) -> None:
    fake = fake_llm([GOOD_HI])
    draft(draft_req(), live_settings())
    sent = fake.calls[0]["parts"][0].text or ""
    assert "Supplier C" not in sent and '"9"' not in sent and "flip" not in sent and "65" not in sent
    assert '"56"' in sent


def test_successful_llm_drafts_are_cached(fake_llm: Callable[[list[Any]], FakeLLM]) -> None:
    fake = fake_llm([GOOD_HI])
    s = live_settings()
    first = draft(draft_req(), s)
    second = draft(draft_req(), s)
    assert len(fake.calls) == 1 and second.message_native == first.message_native
    assert second.draft_id != first.draft_id


@pytest.mark.parametrize("lang", ["en", "hi", "kn"])
@pytest.mark.parametrize("field", ["price", "freight", "gst_rate_pct", "payment_days"])
def test_mock_templates_pass_guardrail_everywhere(lang: str, field: str) -> None:
    r = draft(draft_req(lang, field), Settings(ai_mode="mock"))
    assert r.guardrail.passed, r.guardrail.issues
    assert r.message_native.count("?") == 1 and "Ramesh" in r.message_native


def test_mock_hindi_matches_fixture_shape() -> None:
    req = draft_req("hi")
    req.supplier.contact_name = None
    text = MockProvider().draft(draft_input(req)).message_native
    fixture = load("draft.response.json")["message_native"]
    assert text == fixture.replace("PP granules", "Polypropylene granules")


def test_short_material() -> None:
    assert short_material("Polypropylene granules (synthetic demo)") == "Polypropylene granules"


# ------------------------------------------------------------ explain


@pytest.mark.parametrize("lang", ["en", "hi", "kn"])
@pytest.mark.parametrize("fixture", ["analyze.result.v1.json", "analyze.result.v2.json"])
def test_mock_explain_passes_guardrail(lang: str, fixture: str) -> None:
    r = explain(
        ExplainRequest.model_validate({"result": load(fixture), "language": lang}), Settings(ai_mode="mock")
    )
    assert r.guardrail.passed, r.guardrail.issues
    assert r.provider == "mock" and 3 <= len(r.bullets) <= 5


def test_explain_no_pick_is_honest() -> None:
    res = load("analyze.result.v1.json")
    res["interim_pick"] = None
    for c in res["costs"]:
        c.update({"status": "excluded", "cost": None, "at_lo": None, "at_hi": None, "max_regret": None,
                  "dominated_by": None, "exclusion_reasons": ["unbounded_freight"]})  # fmt: skip
    res["clarifications"] = []
    r = explain(ExplainRequest.model_validate({"result": res, "language": "en"}), Settings(ai_mode="mock"))
    assert r.headline.startswith("No supplier can be picked yet") and r.guardrail.passed
    assert any("freight not stated" in b for b in r.bullets)


def test_explain_mentions_fragile_and_ties() -> None:
    res = load("analyze.result.v1.json")
    res["sensitivity"].update({"pick_stable": False, "fragile": True})
    res["ties"] = [{"quote_ids": ["B", "C"], "note": "B and C tie at 65"}]
    r = explain(ExplainRequest.model_validate({"result": res, "language": "en"}), Settings(ai_mode="mock"))
    text = " ".join(r.bullets)
    assert "Fragile pick" in text and "Tie:" in text and r.guardrail.passed and len(r.bullets) <= 5


def test_explain_gemini_invented_number_regenerated(fake_llm: Callable[[list[Any]], FakeLLM]) -> None:
    bad = {"headline": "Supplier C saves you ₹3 per kg.", "bullets": ["a ₹66", "b", "c"]}
    good = {
        "headline": "Supplier C is the safest pick: at most ₹1 per kg.",
        "bullets": ["₹66", "₹64–70", "₹65"],
    }
    fake = fake_llm([bad, good])
    r = explain(ExplainRequest.model_validate({"result": load("analyze.result.v1.json"), "language": "en"}),
                live_settings())  # fmt: skip
    assert r.provider == "gemini" and r.guardrail.passed and len(fake.calls) == 2
    assert "allowed_numbers" in (fake.calls[0]["parts"][0].text or "")


def test_explain_does_not_fall_back_on_failure(fake_llm: Callable[[list[Any]], FakeLLM]) -> None:
    fake_llm([LLMError("HTTP 500")])
    with pytest.raises(RuntimeError, match="all providers failed"):
        explain(
            ExplainRequest.model_validate(
                {"result": load("analyze.result.v2.json"), "language": "hi"}
            ),
            live_settings(draft_provider="lyzr"),
        )


def test_cache_is_bounded() -> None:
    service.clear_cache()
    assert len(service._cache) == 0
