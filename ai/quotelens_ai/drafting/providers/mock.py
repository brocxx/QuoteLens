"""Deterministic templates. Always available, needs no network, and always passes the guardrail.

Hindi and Kannada wording was written for the demo and is marked for native-speaker review
(see ASSUMPTIONS.md). Numbers come only from the input: the draft uses the supplier's own
figure, the explanation uses numbers copied from the engine result.
"""

from __future__ import annotations

import re
from collections import defaultdict

from quotelens_ai.drafting.providers.base import DraftInput, DraftText, ExplainInput, ExplainText
from quotelens_ai.models import AnalyzeResult, Clarification, Lang, ProviderName, QuoteCost, Range
from quotelens_ai.textutil import fmt_number

# ---------------------------------------------------------------- draft templates

GREETING = {
    "en": ("Hello {c},", "Hello,"),
    "hi": ("नमस्ते {c} जी,", "नमस्ते,"),
    "kn": ("ನಮಸ್ಕಾರ {c} ಅವರೇ,", "ನಮಸ್ಕಾರ,"),
}
THANKS_RATE = {
    "en": " thank you for your rate of Rs {v} for {m}.",
    "hi": " {m} के ₹{v} रेट के लिए धन्यवाद।",
    "kn": " {m} ಗೆ ₹{v} ದರಕ್ಕೆ ಧನ್ಯವಾದಗಳು.",
}
THANKS_QUOTE = {
    "en": " thank you for your quote for {m}.",
    "hi": " {m} के कोटेशन के लिए धन्यवाद।",
    "kn": " {m} ಕೊಟೇಶನ್‌ಗೆ ಧನ್ಯವಾದಗಳು.",
}
QUESTION = {
    "freight": {
        "en": " Could you please tell us the freight per kg to deliver to our factory?",
        "hi": " कृपया बताइए कि हमारी फैक्ट्री तक फ्रेट प्रति किलो कितना लगेगा?",
        "kn": " ದಯವಿಟ್ಟು ತಿಳಿಸಿ, ನಮ್ಮ ಫ್ಯಾಕ್ಟರಿಗೆ ಪ್ರತಿ ಕೆಜಿಗೆ ಸಾಗಣೆ (freight) ಎಷ್ಟು ಆಗುತ್ತದೆ?",
    },
    "gst_rate_pct": {
        "en": " Could you please tell us the exact GST % on this rate?",
        "hi": " कृपया बताइए कि इस रेट पर GST कितने प्रतिशत लगेगा?",
        "kn": " ದಯವಿಟ್ಟು ತಿಳಿಸಿ, ಈ ದರಕ್ಕೆ GST ಎಷ್ಟು ಶೇಕಡಾ ಆಗುತ್ತದೆ?",
    },
    "payment_days": {
        "en": " Could you please tell us how many days of credit you give for payment?",
        "hi": " कृपया बताइए कि पेमेंट के लिए आप कितने दिन का क्रेडिट देंगे?",
        "kn": " ದಯವಿಟ್ಟು ತಿಳಿಸಿ, ಪಾವತಿಗೆ ಎಷ್ಟು ದಿನಗಳ ಕ್ರೆಡಿಟ್ ಕೊಡುತ್ತೀರಿ?",
    },
    "price": {
        "en": " Could you please confirm your exact price per kg?",
        "hi": " कृपया बताइए कि प्रति किलो आपका पक्का रेट क्या है?",
        "kn": " ದಯವಿಟ್ಟು ತಿಳಿಸಿ, ಪ್ರತಿ ಕೆಜಿಗೆ ನಿಮ್ಮ ಅಂತಿಮ ದರ ಎಷ್ಟು?",
    },
}


def short_material(label: str) -> str:
    """'Polypropylene granules (synthetic demo)' -> 'Polypropylene granules'."""
    return re.sub(r"\s*\([^)]*\)", "", label).strip() or label.strip()


def _price_figure(figs: tuple[tuple[str, float], ...]) -> str | None:
    for label, value in figs:
        low = label.casefold()
        if "price" in low or "rate" in low:
            unit = ""
            m = re.search(r"per_?(kg|quintal|tonne|ton|metre|piece|g)\b", low)
            if m:
                unit = "/" + m.group(1)
            return fmt_number(value) + unit
    return None


def _compose(lang: Lang, inp: DraftInput) -> str:
    with_c, without_c = GREETING[lang]
    greeting = (
        with_c.format(c=inp.contact_name.strip())
        if inp.contact_name and inp.contact_name.strip()
        else without_c
    )
    figure = _price_figure(inp.quoted_figures) if inp.field != "price" else None
    material = short_material(inp.material)
    thanks = (
        THANKS_RATE[lang].format(v=figure, m=material) if figure else THANKS_QUOTE[lang].format(m=material)
    )
    return greeting + thanks + QUESTION[inp.field][lang]


# ---------------------------------------------------------------- explain templates

FIELD_WORDS = {
    "en": {
        "freight": "freight",
        "price": "price",
        "gst_rate_pct": "GST rate",
        "payment_days": "payment days",
    },
    "hi": {"freight": "फ्रेट", "price": "रेट", "gst_rate_pct": "GST %", "payment_days": "पेमेंट के दिन"},
    "kn": {"freight": "ಸಾಗಣೆ ವೆಚ್ಚ", "price": "ದರ", "gst_rate_pct": "GST %", "payment_days": "ಪಾವತಿ ದಿನಗಳು"},
}
EXCLUSION = {
    "en": {
        "incompatible_spec": "its grade or spec does not match",
        "underspecified_spec": "its grade is not stated",
        "unbounded_price": "price not stated",
        "unbounded_freight": "freight not stated",
        "unbounded_gst": "GST rate not stated",
        "unbounded_payment_days": "payment days not stated",
        "unit_not_convertible": "its unit cannot be converted to kg",
    },
    "hi": {
        "incompatible_spec": "ग्रेड या स्पेक मेल नहीं खाता",
        "underspecified_spec": "ग्रेड नहीं बताया गया",
        "unbounded_price": "रेट नहीं बताया गया",
        "unbounded_freight": "फ्रेट नहीं बताया गया",
        "unbounded_gst": "GST दर नहीं बताई गई",
        "unbounded_payment_days": "पेमेंट के दिन नहीं बताए गए",
        "unit_not_convertible": "यूनिट को किलो में नहीं बदला जा सकता",
    },
    "kn": {
        "incompatible_spec": "ಗ್ರೇಡ್ ಅಥವಾ ಸ್ಪೆಕ್ ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ",
        "underspecified_spec": "ಗ್ರೇಡ್ ತಿಳಿಸಿಲ್ಲ",
        "unbounded_price": "ದರ ತಿಳಿಸಿಲ್ಲ",
        "unbounded_freight": "ಸಾಗಣೆ ವೆಚ್ಚ ತಿಳಿಸಿಲ್ಲ",
        "unbounded_gst": "GST ದರ ತಿಳಿಸಿಲ್ಲ",
        "unbounded_payment_days": "ಪಾವತಿ ದಿನಗಳು ತಿಳಿಸಿಲ್ಲ",
        "unit_not_convertible": "ಯೂನಿಟ್ ಅನ್ನು ಕೆಜಿಗೆ ಬದಲಾಯಿಸಲು ಆಗುವುದಿಲ್ಲ",
    },
}
T = {
    "en": {
        "no_pick": "No supplier can be picked yet: every quote is missing a figure we need.",
        "zero": "{n} is the lowest-cost choice within every stated range.",
        "pick": "{n} is the safest pick for now: you can overpay at most {r} per kg.",
        "tie": "{n} and {o} are tied as the safest pick, so you choose between them.",
        "costs": "Delivered cost per kg: {items}.",
        "no_costs": "No quote could be costed yet.",
        "dominated": "{x} can be set aside: even at best it costs more than {y} at worst.",
        "dominated_many": "{x} can be set aside: even at best, each costs more than {y} at worst.",
        "ask": "Ask {s} one question: its {f} (now {rng}). {note}",
        "ask_plain": "Ask {s} one question: its {f} (now {rng}).",
        "excluded": "{x} is left out for now: {why}.",
        "holds": "The pick holds even if every range is {w}% wider.",
        "fragile": "Fragile pick: if the ranges are {w}% wider, the best choice can change. "
        "Get the missing figure before you decide.",
        "ties": "Tie: {names} cost about the same, so the choice is yours.",
        "stable": "No more questions needed: this choice is stable.",
        "and": " and ",
        "per_kg": "{v} per kg",
        "pct": "{v}%",
        "days": "{v} days",
    },
    "hi": {
        "no_pick": "अभी कोई सप्लायर नहीं चुना जा सकता: हर कोटेशन में कोई ज़रूरी आंकड़ा नहीं है।",
        "zero": "{n} हर बताई गई रेंज में सबसे कम लागत वाला विकल्प है।",
        "pick": "अभी के लिए {n} सबसे सुरक्षित विकल्प है: आप ज़्यादा से ज़्यादा {r} प्रति किलो ज़्यादा दे सकते हैं।",
        "tie": "{n} और {o} सबसे सुरक्षित विकल्प के रूप में बराबर हैं, इसलिए चुनाव आपका है।",
        "costs": "प्रति किलो डिलीवर्ड लागत: {items}।",
        "no_costs": "अभी किसी कोटेशन की लागत नहीं निकाली जा सकी।",
        "dominated": "{x} को छोड़ा जा सकता है: इसकी सबसे अच्छी कीमत भी {y} की सबसे ऊंची कीमत से ज़्यादा है।",
        "dominated_many": "{x} को छोड़ा जा सकता है: इनकी सबसे अच्छी कीमत भी {y} की सबसे ऊंची कीमत से ज़्यादा है।",
        "ask": "{s} से एक सवाल पूछें: उसका {f} (अभी {rng})। {t} पर फ़ैसला बदल सकता है।",
        "ask_plain": "{s} से एक सवाल पूछें: उसका {f} (अभी {rng})।",
        "excluded": "{x} अभी शामिल नहीं है: {why}।",
        "holds": "अगर हर रेंज {w}% चौड़ी हो, तब भी यही विकल्प रहेगा।",
        "fragile": "नाज़ुक विकल्प: रेंज {w}% चौड़ी होने पर सबसे अच्छा विकल्प बदल सकता है। फ़ैसले से पहले बाकी आंकड़ा पता करें।",
        "ties": "बराबरी: {names} की लागत लगभग एक जैसी है, इसलिए चुनाव आपका है।",
        "stable": "अब और सवाल की ज़रूरत नहीं: यह चुनाव पक्का है।",
        "and": " और ",
        "per_kg": "{v} प्रति किलो",
        "pct": "{v}%",
        "days": "{v} दिन",
    },
    "kn": {
        "no_pick": "ಈಗ ಯಾವುದೇ ಸಪ್ಲೈಯರ್ ಆಯ್ಕೆ ಮಾಡಲು ಆಗುವುದಿಲ್ಲ: ಪ್ರತಿಯೊಂದು ಕೊಟೇಶನ್‌ನಲ್ಲಿ ಬೇಕಾದ ಒಂದು ಅಂಕೆ ಇಲ್ಲ.",
        "zero": "ಹೇಳಿದ ಎಲ್ಲಾ ವ್ಯಾಪ್ತಿಗಳಲ್ಲಿ {n} ಅತ್ಯಂತ ಕಡಿಮೆ ವೆಚ್ಚದ ಆಯ್ಕೆ.",
        "pick": "ಸದ್ಯಕ್ಕೆ {n} ಅತ್ಯಂತ ಸುರಕ್ಷಿತ ಆಯ್ಕೆ: ನೀವು ಹೆಚ್ಚೆಂದರೆ ಕೆಜಿಗೆ {r} ಹೆಚ್ಚು ಕೊಡಬಹುದು.",
        "tie": "{n} ಮತ್ತು {o} ಸಮಾನವಾಗಿ ಸುರಕ್ಷಿತ ಆಯ್ಕೆಗಳು, ಆದ್ದರಿಂದ ಆಯ್ಕೆ ನಿಮ್ಮದು.",
        "costs": "ಕೆಜಿಗೆ ತಲುಪಿದ ವೆಚ್ಚ: {items}.",
        "no_costs": "ಸದ್ಯಕ್ಕೆ ಯಾವುದೇ ಕೊಟೇಶನ್‌ನ ವೆಚ್ಚ ಲೆಕ್ಕ ಹಾಕಲು ಆಗಿಲ್ಲ.",
        "dominated": "{x} ಅನ್ನು ಬಿಡಬಹುದು: ಅದರ ಅತ್ಯುತ್ತಮ ದರವೂ {y} ನ ಅತಿ ಹೆಚ್ಚು ದರಕ್ಕಿಂತ ಹೆಚ್ಚು.",
        "dominated_many": "{x} ಅನ್ನು ಬಿಡಬಹುದು: ಅವುಗಳ ಅತ್ಯುತ್ತಮ ದರವೂ {y} ನ ಅತಿ ಹೆಚ್ಚು ದರಕ್ಕಿಂತ ಹೆಚ್ಚು.",
        "ask": "{s} ಗೆ ಒಂದು ಪ್ರಶ್ನೆ ಕೇಳಿ: ಅದರ {f} (ಈಗ {rng}). {t} ನಲ್ಲಿ ನಿರ್ಧಾರ ಬದಲಾಗಬಹುದು.",
        "ask_plain": "{s} ಗೆ ಒಂದು ಪ್ರಶ್ನೆ ಕೇಳಿ: ಅದರ {f} (ಈಗ {rng}).",
        "excluded": "{x} ಅನ್ನು ಸದ್ಯಕ್ಕೆ ಸೇರಿಸಿಲ್ಲ: {why}.",
        "holds": "ಎಲ್ಲಾ ವ್ಯಾಪ್ತಿಗಳು {w}% ಹೆಚ್ಚು ಅಗಲವಾದರೂ ಇದೇ ಆಯ್ಕೆ ಉಳಿಯುತ್ತದೆ.",
        "fragile": "ಅಸ್ಥಿರ ಆಯ್ಕೆ: ವ್ಯಾಪ್ತಿಗಳು {w}% ಅಗಲವಾದರೆ ಉತ್ತಮ ಆಯ್ಕೆ ಬದಲಾಗಬಹುದು. ನಿರ್ಧರಿಸುವ ಮೊದಲು ಬಾಕಿ ಅಂಕೆ ತಿಳಿದುಕೊಳ್ಳಿ.",
        "ties": "ಸಮಬಲ: {names} ವೆಚ್ಚ ಬಹುತೇಕ ಒಂದೇ, ಆದ್ದರಿಂದ ಆಯ್ಕೆ ನಿಮ್ಮದು.",
        "stable": "ಇನ್ನು ಪ್ರಶ್ನೆಗಳ ಅಗತ್ಯವಿಲ್ಲ: ಈ ಆಯ್ಕೆ ಸ್ಥಿರವಾಗಿದೆ.",
        "and": " ಮತ್ತು ",
        "per_kg": "ಕೆಜಿಗೆ {v}",
        "pct": "{v}%",
        "days": "{v} ದಿನ",
    },
}


def money(v: float) -> str:
    return "₹" + fmt_number(v)


def money_range(r: Range) -> str:
    return money(r.lo) if r.lo == r.hi else f"₹{fmt_number(r.lo)}–{fmt_number(r.hi)}"


def plain_range(r: Range) -> str:
    return fmt_number(r.lo) if r.lo == r.hi else f"{fmt_number(r.lo)}–{fmt_number(r.hi)}"


def _field_range(lang: Lang, c: Clarification) -> str:
    t = T[lang]
    if c.field in ("price", "freight"):
        return t["per_kg"].format(v=money_range(c.current_interval))
    if c.field == "gst_rate_pct":
        return t["pct"].format(v=plain_range(c.current_interval))
    return t["days"].format(v=plain_range(c.current_interval))


def _threshold_text(lang: Lang, c: Clarification) -> str | None:
    if c.flip_threshold is None:
        return None
    t = T[lang]
    v = fmt_number(c.flip_threshold)
    if c.field in ("price", "freight"):
        return t["per_kg"].format(v="₹" + v)
    if c.field == "gst_rate_pct":
        return t["pct"].format(v=v)
    return t["days"].format(v=v)


def explain_from_result(result: AnalyzeResult, lang: Lang) -> ExplainText:
    t = T[lang]
    names = {c.quote_id: c.supplier_name for c in result.costs}
    pick = result.interim_pick

    if pick is None:
        headline = t["no_pick"]
    elif pick.tied_with:
        others = t["and"].join(names.get(q, q) for q in pick.tied_with)
        headline = t["tie"].format(n=pick.supplier_name, o=others)
    elif pick.max_regret == 0:
        headline = t["zero"].format(n=pick.supplier_name)
    else:
        headline = t["pick"].format(n=pick.supplier_name, r=money(pick.max_regret))

    # (priority, order, text): the 5 highest-priority bullets are kept, shown in reading order.
    items: list[tuple[int, int, str]] = []
    costed = [c for c in result.costs if c.cost is not None]
    if costed:
        listing = ", ".join(f"{c.supplier_name} {money_range(c.cost)}" for c in costed if c.cost)
        items.append((0, 0, t["costs"].format(items=listing)))
    else:
        items.append((0, 0, t["no_costs"]))

    by_dominator: dict[str, list[QuoteCost]] = defaultdict(list)
    for c in result.costs:
        if c.status == "dominated" and c.dominated_by:
            by_dominator[c.dominated_by].append(c)
    for dom, losers in by_dominator.items():
        x = t["and"].join(c.supplier_name for c in losers)
        key = "dominated" if len(losers) == 1 else "dominated_many"
        items.append((4, 1, t[key].format(x=x, y=names.get(dom, dom))))

    if result.clarifications and not result.stable:
        clar = sorted(result.clarifications, key=lambda k: k.rank)[0]
        f = FIELD_WORDS[lang][clar.field]
        rng = _field_range(lang, clar)
        if lang == "en":
            text = (t["ask"] if clar.flip_note else t["ask_plain"]).format(
                s=clar.supplier_name, f=f, rng=rng, note=clar.flip_note
            )
        else:
            thr = _threshold_text(lang, clar)
            text = (t["ask"] if thr else t["ask_plain"]).format(s=clar.supplier_name, f=f, rng=rng, t=thr)
        items.append((1, 2, text.strip()))
    elif result.stable:
        items.append((1, 2, t["stable"]))

    for c in result.costs:
        if c.status == "excluded":
            why = ", ".join(EXCLUSION[lang].get(code, code) for code in c.exclusion_reasons) or "-"
            items.append((5, 3, t["excluded"].format(x=c.supplier_name, why=why)))

    for tie in result.ties:
        tie_names = t["and"].join(names.get(q, q) for q in tie.quote_ids)
        items.append((2, 4, t["ties"].format(names=tie_names)))

    w = fmt_number(result.sensitivity.widen_pct)
    items.append(
        (
            3 if result.sensitivity.fragile else 6,
            5,
            t["fragile" if result.sensitivity.fragile else "holds"].format(w=w),
        )
    )

    kept = sorted(sorted(items, key=lambda i: i[0])[:5], key=lambda i: i[1])
    bullets = [text for _, _, text in kept]
    if len(bullets) < 3 and not result.stable and not result.clarifications:
        bullets.append(t["stable"] if pick is not None else t["no_costs"])
    return ExplainText(headline=headline, bullets=bullets)


class MockProvider:
    name: ProviderName = "mock"

    def draft(self, inp: DraftInput) -> DraftText:
        return DraftText(message_native=_compose(inp.language, inp), message_english=_compose("en", inp))

    def explain(self, inp: ExplainInput) -> ExplainText:
        return explain_from_result(inp.result, inp.language)
