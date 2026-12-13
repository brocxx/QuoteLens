"""Phase 4: deterministic guardrail, 20+ cases."""

from __future__ import annotations

from typing import Any

import pytest

from quotelens_ai.drafting.guardrail import (
    allowed_explain_numbers,
    check_draft,
    check_explain,
    rival_names,
)
from quotelens_ai.models import AnalyzeResult, DraftRequest
from quotelens_ai.textutil import canonical

from .conftest import load

HI_OK = "नमस्ते, PP granules के ₹56/kg रेट के लिए धन्यवाद। कृपया बताइए कि हमारी फैक्ट्री तक फ्रेट प्रति किलो कितना लगेगा?"
KN_OK = (
    "ನಮಸ್ಕಾರ, PP granules ಗೆ ₹56/kg ದರಕ್ಕೆ ಧನ್ಯವಾದಗಳು. ದಯವಿಟ್ಟು ತಿಳಿಸಿ, ನಮ್ಮ ಫ್ಯಾಕ್ಟರಿಗೆ ಪ್ರತಿ ಕೆಜಿಗೆ ಸಾಗಣೆ (freight) ಎಷ್ಟು ಆಗುತ್ತದೆ?"
)
EN_OK = (
    "Hello, thank you for your rate of Rs 56/kg for PP granules. Could you please tell us the freight per kg "
    "to deliver to our factory?"
)


def req(lang: str = "hi", field: str = "freight", figures: list[dict[str, Any]] | None = None,
        material: str = "PP granules", name: str = "Supplier B") -> DraftRequest:  # fmt: skip
    clar = dict(load("analyze.result.v1.json")["clarifications"][0])
    clar["field"] = field
    return DraftRequest.model_validate(
        {
            "clarification": clar,
            "supplier": {"name": name, "preferred_language": lang},
            "owner_name": "Owner",
            "material_label": material,
            "supplier_quoted_figures": figures
            if figures is not None
            else [{"label": "price_per_kg", "value": 56}],
        }
    )


def issues(r: DraftRequest, native: str, english: str = EN_OK) -> list[str]:
    return check_draft(r, native, english).issues


# 1-3: the reference messages pass
@pytest.mark.parametrize(("lang", "native"), [("hi", HI_OK), ("kn", KN_OK), ("en", EN_OK)])
def test_reference_messages_pass(lang: str, native: str) -> None:
    assert issues(req(lang), native) == []


# 4
def test_leaking_flip_threshold() -> None:
    bad = EN_OK.replace("?", "? Below Rs 9 you win.").replace("? Below", ". Below").rstrip(".") + "?"
    out = issues(req("en"), bad, bad)
    assert any("break-even" in i for i in out)


# 5
def test_leaking_threshold_in_devanagari_digits() -> None:
    bad = HI_OK.replace("कितना लगेगा?", "₹९ से कम हो तो बताइए?")
    assert any("break-even" in i or "not one the supplier quoted" in i for i in issues(req("hi"), bad))


# 6
def test_mentions_rival_from_flip_note() -> None:
    assert rival_names(req()) == ["Supplier C"]
    bad = EN_OK.replace("Hello,", "Hello, Supplier C is cheaper,")
    out = issues(req("en"), bad, bad)
    assert any("Supplier C" in i for i in out)


# 7
def test_mentions_other_supplier_label() -> None:
    bad = EN_OK.replace("Hello,", "Hello, unlike Supplier D,")
    assert any("Supplier D" in i for i in issues(req("en"), bad, bad))


# 8
def test_own_name_is_fine() -> None:
    ok = EN_OK.replace("Hello,", "Hello Supplier B team,")
    assert issues(req("en"), ok, ok) == []


# 9
def test_two_questions() -> None:
    bad = EN_OK + " And what is the GST?"
    assert any("exactly one question" in i for i in issues(req("en"), bad, bad))


# 10
def test_no_question() -> None:
    bad = EN_OK.replace("?", ".")
    assert any("exactly one question" in i for i in issues(req("en"), bad, bad))


# 11
def test_wrong_script_hindi_in_latin() -> None:
    assert any("Devanagari" in i for i in issues(req("hi"), EN_OK))


# 12
def test_wrong_script_kannada_written_in_devanagari() -> None:
    assert any("Kannada" in i for i in issues(req("kn"), HI_OK))


# 13
def test_english_must_not_be_hindi() -> None:
    assert any("English" in i for i in issues(req("en"), HI_OK, EN_OK))


# 14
def test_word_limit() -> None:
    long = "Hello, " + "please kindly " * 25 + "tell us the freight per kg?"
    assert any("words" in i for i in issues(req("en"), long, long))


# 15
def test_cost_of_capital() -> None:
    bad = EN_OK.replace("Hello,", "Hello, our cost of capital is high,")
    assert any("cost of capital" in i for i in issues(req("en"), bad, bad))


# 16
def test_order_intent() -> None:
    bad = EN_OK.replace("Hello,", "Hello, we will confirm the order soon,")
    assert any("order" in i for i in issues(req("en"), bad, bad))


# 17
def test_order_intent_hindi() -> None:
    bad = HI_OK.replace("नमस्ते,", "नमस्ते, ऑर्डर पक्का है,")
    assert any("ऑर्डर" in i for i in issues(req("hi"), bad))


# 18
def test_discount_and_negotiation() -> None:
    for phrase in ("Can you give a discount", "Please reduce the rate", "Let us negotiate"):
        bad = EN_OK.replace("Hello,", f"Hello, {phrase},")
        assert not check_draft(req("en"), bad, bad).passed, phrase


# 19
def test_deadline_pressure() -> None:
    bad = EN_OK.replace("Hello,", "Hello, urgent, reply by tomorrow,")
    out = issues(req("en"), bad, bad)
    assert any("urgent" in i for i in out) and any("by tomorrow" in i for i in out)


# 20
def test_advance_forbidden_unless_payment_question() -> None:
    bad = EN_OK.replace("Hello,", "Hello, we pay advance,")
    assert any("advance" in i for i in issues(req("en"), bad, bad))
    ok = "Hello, thank you for your rate of Rs 56/kg. Do you need advance or how many days of credit do you give?"
    assert not any("advance" in i for i in issues(req("en", field="payment_days"), ok, ok))


# 21
def test_unquoted_number() -> None:
    bad = EN_OK.replace("Rs 56/kg", "Rs 55/kg")
    assert any("55" in i for i in issues(req("en"), bad, bad))


# 22
def test_number_formats_of_quoted_figure_are_allowed() -> None:
    ok = EN_OK.replace("Rs 56/kg", "₹56.00 per kg")
    assert issues(req("en"), ok, ok) == []


# 23
def test_no_figures_means_no_digits() -> None:
    assert any("56" in i for i in issues(req("en", figures=[]), EN_OK, EN_OK))


# 24
def test_digits_in_material_label_allowed() -> None:
    msg = "Hello, thank you for your quote for MS sheet 2mm. Could you please tell us the freight per kg?"
    assert issues(req("en", figures=[], material="MS sheet 2mm"), msg, msg) == []


# 25
def test_threshold_equal_to_own_figure_is_not_a_leak() -> None:
    r = req("en", figures=[{"label": "price_per_kg", "value": 9}])
    msg = "Hello, thank you for your rate of Rs 9/kg. Could you please tell us the freight per kg?"
    assert not any("break-even" in i for i in issues(r, msg, msg))


# 26
def test_english_translation_is_checked_too() -> None:
    bad_en = EN_OK.replace("Hello,", "Hello, Supplier C quoted less,")
    out = issues(req("hi"), HI_OK, bad_en)
    assert any(i.startswith("message_english") and "Supplier C" in i for i in out)


# 27
def test_empty_message() -> None:
    assert any("empty" in i for i in issues(req("hi"), "", EN_OK))


# 28
def test_unparseable_digit_runs_are_caught() -> None:
    bad = EN_OK.replace("Rs 56/kg", "Rs 56/kg (ref 1.2.3)")
    assert not check_draft(req("en"), bad, bad).passed


# ------------------------------------------------------------ explain checker


def result_v1() -> AnalyzeResult:
    return AnalyzeResult.model_validate(load("analyze.result.v1.json"))


def test_explain_allowed_numbers_cover_result() -> None:
    allowed = allowed_explain_numbers(result_v1())
    for n in (66, 64, 70, 65, 2, 5, 1, 9, 8, 14, 20, 0, 60, 56, 63, 6):
        assert canonical(n) in allowed, n
    assert canonical(3) not in allowed  # 'rank' and counts are not decision numbers


def test_explain_passes_and_rejects_invented_number() -> None:
    bullets = ["Delivered cost: Supplier A ₹66, Supplier B ₹64–70, Supplier C ₹65.", "Ask Supplier B for freight.",
               "The pick holds if ranges are 20% wider."]  # fmt: skip
    assert check_explain(
        result_v1(), "en", "Supplier C is the safest pick: at most ₹1 per kg.", bullets
    ).passed
    bad = check_explain(result_v1(), "en", "Supplier C saves you ₹1.5 per kg.", bullets)
    assert not bad.passed and any("1.5" in i for i in bad.issues)


def test_explain_bullet_count_and_headline_sentences() -> None:
    r = check_explain(result_v1(), "en", "Pick C. It is safe.", ["only one"])
    assert any("one sentence" in i for i in r.issues) and any("3 to 5" in i for i in r.issues)


def test_explain_script_check() -> None:
    bullets = ["a", "b", "c"]
    assert not check_explain(result_v1(), "hi", "Supplier C is the pick.", bullets).passed
