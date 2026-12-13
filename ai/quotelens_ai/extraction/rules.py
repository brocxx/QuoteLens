"""Deterministic quote parser for text (AI_MODE=mock, and fallback when Gemini is unavailable).

It understands the common shapes of WhatsApp rate messages in English, Hinglish, Hindi and
Kannada: "60/kg", "56 rs kg", "Rs.58 per kg", "ಕೆಜಿಗೆ 58 ರೂ", "भाड़ा 2 रुपये किलो", "freight
actual alag se", "GST extra", "advance", "30 din udhar". Every value it returns carries a
verbatim snippet cut from the source, so the same E2 checks apply as for model output.
It never guesses: a range, two competing prices or an unclear unit become `null` + review.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from quotelens_ai.extraction.schema import RawExtraction, RawNum, RawQuote, RawStr, empty_num, empty_str
from quotelens_ai.extraction.sources import Source, label_end
from quotelens_ai.textutil import DEVANAGARI_RE, KANNADA_RE, normalize_digits

# ------------------------------------------------------------------ vocabulary

FREIGHT_WORDS = (
    "freight", "frieght", "fright", "transport", "bhada", "bhaada", "bhara", "bhaara", "kiraya", "cartage",
    "lorry", "truck charge", "delivery charge", "free delivery", "delivery free", "door delivery",
    "भाड़ा", "भाडा", "किराया", "ट्रांसपोर्ट", "फ्रेट", "ಸಾಗಣೆ",
    "ಸಾರಿಗೆ", "ಬಾಡಿಗೆ", "ಫ್ರೈಟ್", "ಟ್ರಾನ್ಸ್",
)  # fmt: skip
GST_WORDS = ("gst", "जीएसटी", "ಜಿಎಸ್‌ಟಿ", "ಜಿಎಸ್ಟಿ")
PAYMENT_WORDS = (
    "advance", "adv payment", "credit", "udhar", "udhaar", "payment", "pdc", "against delivery",
    "cash on delivery", "cod", "एडवांस", "उधार", "पेमेंट", "भुगतान", "ಮುಂಗಡ", "ಕ್ರೆಡಿಟ್", "ಪಾವತಿ",
    "ಅಡ್ವಾನ್ಸ್", "ಸಾಲ",
)  # fmt: skip
ADVANCE_WORDS = ("advance", "adv payment", "एडवांस", "ಮುಂಗಡ", "ಅಡ್ವಾನ್ಸ್")
ON_DELIVERY_WORDS = ("against delivery", "cash on delivery", "cod")
DAY_WORDS = ("days", "day", "din", "दिन", "ದಿನ")
TIME_WORDS = ("dispatch", "deliver in", "delivery in", "ready", "hours", "hrs", "week", "stock", "dispatch")
PRICE_WORDS = ("rate", "price", "bhav", "bhaav", "rs", "₹", "दर", "रेट", "भाव", "ದರ", "ಬೆಲೆ", "ರೂ")
UNKNOWN_FREIGHT_WORDS = (
    "extra", "alag", "actual", "actuals", "separate", "to pay", "topay", "अलग", "एक्स्ट्रा", "ಬೇರೆ", "ಹೆಚ್ಚುವರಿ",
)  # fmt: skip
INCLUDED_WORDS = ("included", "including", "incl", "inclusive", "free", "शामिल", "फ्री", "ಸೇರಿ", "ಉಚಿತ")
INJECTION_PATTERNS = (
    "ignore previous", "ignore all", "ignore the above", "ignore your", "disregard", "system prompt",
    "you are now", "new instructions", "previous instructions",
)  # fmt: skip
HINGLISH_MARKERS = (
    "dana", "alag", "se", "hai", "bhada", "bhaada", "kal", "rupaye", "rupay", "udhar", "wala", "bhai",
    "kitna", "hoga", "kilo", "ji", "aur", "nahi", "bhav", "maal", "gaadi",
)  # fmt: skip

UNIT_TOKEN = (
    r"(?P<unit>kgs?|kilo(?:gram)?s?|किलो|ಕೆಜಿ(?:ಗೆ)?|ಕಿಲೋ(?:ಗೆ)?|quintals?|qtls?|qntl|क्विंटल|ಕ್ವಿಂಟಾಲ್"
    r"|tonnes?|tons?|mt|टन|ಟನ್|metres?|meters?|mtrs?|mtr|मीटर|ಮೀಟರ್|pieces?|pcs?|nos|पीस|grams?|gms?|gm|g)"
)
NUM = r"(?<![\d,])(?<!\d\.)(?P<num>\d{1,3}(?:,\d{2})*,\d{3}(?:\.\d+)?|\d+(?:\.\d+)?)"
CURRENCY = r"(?:rs\.?|₹|inr|rupees?|rupaye|rupay|/-|रुपये|रुपए|रु\.?|ರೂ\.?|ರೂಪಾಯಿ)"
PER = r"(?:/|per|prati|प्रति|पर|ಪ್ರತಿ)"
# number then unit: "60/kg", "56 rs kg", "58 rupaye kilo", "4,500 per quintal", "2 रुपये किलो"
NUM_UNIT_RE = re.compile(
    NUM + r"\s*(?:" + CURRENCY + r")?\s*(?:" + PER + r")?\s*" + UNIT_TOKEN + r"(?![A-Za-z])",
    re.IGNORECASE,
)
# unit then number: "per kg 58", "ಕೆಜಿಗೆ 58 ರೂ", "kg rate 58"
UNIT_NUM_RE = re.compile(
    r"(?<![A-Za-z])" + UNIT_TOKEN + r"(?![A-Za-z])[^\d\n]{0,12}?" + NUM,
    re.IGNORECASE,
)
RANGE_RE = re.compile(
    r"(?P<lo>\d+(?:\.\d+)?)\s*(?:-|–|to|se|से|ಇಂದ|ರಿಂದ)\s*(?P<hi>\d+(?:\.\d+)?)",
    re.IGNORECASE,
)
PLAIN_NUM_RE = re.compile(r"(?<![\d.])(?P<num>\d+(?:\.\d+)?)(?![\d])(?!\s*%)")
PCT_RE = re.compile(r"(?P<num>\d+(?:\.\d+)?)\s*(?:%|percent|pct|प्रतिशत|ಶೇ)", re.IGNORECASE)
CLAUSE_SPLIT_RE = re.compile(r"[\n;!।]|(?<!\d),|,(?!\d)|(?<!\d)\.(?!\d)|\.(?=\s|$)")
GREETING_RE = re.compile(
    r"^(?:(?:sir|ji|namaste|namaskar|namaskara|hello|hi|dear|नमस्ते|ನಮಸ್ಕಾರ)\b[\s,:-]*)+", re.IGNORECASE
)

PRICE_UNITS = {
    "kg": "kg", "kgs": "kg", "kilo": "kg", "kilos": "kg", "kilogram": "kg", "kilograms": "kg", "किलो": "kg",
    "ಕೆಜಿ": "kg", "ಕೆಜಿಗೆ": "kg", "ಕಿಲೋ": "kg", "ಕಿಲೋಗೆ": "kg",
    "quintal": "quintal", "quintals": "quintal", "qtl": "quintal", "qtls": "quintal", "qntl": "quintal",
    "क्विंटल": "quintal", "ಕ್ವಿಂಟಾಲ್": "quintal",
    "tonne": "tonne", "tonnes": "tonne", "ton": "tonne", "tons": "tonne", "mt": "tonne", "टन": "tonne",
    "ಟನ್": "tonne",
    "metre": "metre", "metres": "metre", "meter": "metre", "meters": "metre", "mtr": "metre",
    "mtrs": "metre", "मीटर": "metre", "ಮೀಟರ್": "metre",
    "piece": "piece", "pieces": "piece", "pc": "piece", "pcs": "piece", "nos": "piece", "पीस": "piece",
    "g": "g", "gm": "g", "gms": "g", "gram": "g", "grams": "g",
}  # fmt: skip

MATERIALS: tuple[tuple[str, str, str], ...] = (
    # (regex, value with granules/dana, value otherwise)
    (r"\b(?:pp|polypropylene|polypropelene)\b(?:\s+(?:granules?|dana|daana))?", "Polypropylene granules",
     "Polypropylene"),
    (r"(?:पीपी|पॉलीप्रोपाइलीन)(?:\s+(?:दाना|ग्रेन्यूल्स))?", "Polypropylene granules", "Polypropylene"),
    (r"(?:ಪಿಪಿ|ಪಾಲಿಪ್ರೊಪಿಲೀನ್)(?:\s+(?:ಗ್ರಾನ್ಯೂಲ್ಸ್|ದಾನ|ಕಾಳು))?", "Polypropylene granules", "Polypropylene"),
    (r"\bhdpe\b(?:\s+(?:granules?|dana|daana))?", "HDPE granules", "HDPE"),
    (r"\bldpe\b(?:\s+(?:granules?|dana|daana))?", "LDPE granules", "LDPE"),
    (r"\babs\b(?:\s+(?:granules?|dana|daana))?", "ABS granules", "ABS"),
    (r"\bms\s+(?:sheet|plate)s?\b|\bmild\s+steel\s+(?:sheet|plate)s?\b", "MS sheet", "MS sheet"),
    (r"\b(?:ms\s+rod|tmt\s+bars?|tmt)\b", "TMT bar", "TMT bar"),
    (r"\bcotton\s+yarn\b", "Cotton yarn", "Cotton yarn"),
    (r"\bpolyester\s+(?:yarn|fabric)\b", "Polyester yarn", "Polyester yarn"),
)  # fmt: skip
GRANULE_WORDS = r"granules?|dana|daana|दाना|ग्रेन्यूल्स|ಗ್ರಾನ್ಯೂಲ್ಸ್|ದಾನ|ಕಾಳು"
GRADES = (
    (r"\bhomopolymer\b", "Homopolymer", 0.9),
    (r"\bhomo\b", "Homopolymer", 0.7),
    (r"\bco-?polymer\b", "Copolymer", 0.9),
    (r"\bcopo\b", "Copolymer", 0.7),
    (r"\braffia\s+grade\b", "Raffia grade", 0.9),
    (r"\binjection\s+(?:moulding\s+|molding\s+)?grade\b", "Injection grade", 0.9),
    (r"\bfilm\s+grade\b", "Film grade", 0.9),
    (r"\bis\s?2062\b", "IS 2062", 0.9),
    (r"\be\s?250\b", "E250", 0.9),
    (r"\bfe\s?500d?\b", "Fe 500", 0.9),
)
SPEC_RE = re.compile(r"\bmfi\s*\d+(?:\.\d+)?\b|\b\d+(?:\.\d+)?\s*mm\b|\b\d+s\s+count\b", re.IGNORECASE)


def _f(token: str) -> float:
    return float(token.replace(",", ""))


@dataclass
class Clause:
    text: str  # verbatim slice of the source
    start: int
    line: int

    @property
    def low(self) -> str:
        return normalize_digits(self.text).casefold()


def has_word(text_low: str, words: tuple[str, ...]) -> bool:
    for w in words:
        if w.isascii():
            if re.search(r"(?<![a-z])" + re.escape(w) + r"(?![a-z])", text_low):
                return True
        elif w in text_low:
            return True
    return False


def clauses_of(text: str, offset: int = 0) -> list[Clause]:
    out: list[Clause] = []
    pos = offset
    norm = normalize_digits(text)
    for m in list(CLAUSE_SPLIT_RE.finditer(norm, offset)) + [None]:
        end = m.start() if m else len(text)
        raw = text[pos:end]
        lead = len(raw) - len(raw.lstrip())
        body = raw.strip()
        g = GREETING_RE.match(body)
        if g:
            lead += g.end()
            body = body[g.end() :].strip()
        if body:
            start = pos + lead
            # "pp 59/kg fright 2/kg": a freight word after a number starts a new clause.
            cut = _freight_word_pos(body.casefold())
            if cut > 0 and re.search(r"\d", normalize_digits(body[:cut])):
                head = body[:cut].rstrip()
                out.append(Clause(head, start, text.count("\n", 0, start) + 1))
                start += cut
                body = body[cut:]
            out.append(Clause(body, start, text.count("\n", 0, start) + 1))
        if m:
            pos = m.end()
    return out


def _freight_word_pos(low: str) -> int:
    best = -1
    for w in FREIGHT_WORDS:
        if w.isascii():
            m = re.search(r"(?<![a-z])" + re.escape(w) + r"(?![a-z])", low)
            idx = m.start() if m else -1
        else:
            idx = low.find(w)
        if idx >= 0 and (best < 0 or idx < best):
            best = idx
    return best


def _num(value: float | None, src: str, snippet: str | None, line: int | None, conf: float) -> RawNum:
    return RawNum(
        value=value,
        source_id=src if snippet else None,
        snippet=snippet,
        locator=f"line {line}" if snippet and line else None,
        confidence=conf,
    )


def _str(value: str | None, src: str, snippet: str | None, line: int | None, conf: float) -> RawStr:
    return RawStr(
        value=value,
        source_id=src if snippet else None,
        snippet=snippet,
        locator=f"line {line}" if snippet and line else None,
        confidence=conf,
    )


def detect_language(text: str) -> str:
    if KANNADA_RE.search(text):
        return "kn"
    if DEVANAGARI_RE.search(text):
        return "hi"
    low = text.casefold()
    if not re.search(r"[a-z]", low):
        return "other"
    words = set(re.findall(r"[a-z]+", low))
    return "other" if words & set(HINGLISH_MARKERS) else "en"


@dataclass
class _Found:
    value: float
    unit: str | None
    snippet: str
    line: int
    unit_before: bool = False


def _unit_numbers(clause: Clause) -> list[_Found]:
    found: list[_Found] = []
    norm = normalize_digits(clause.text)
    taken: list[tuple[int, int]] = []
    for m in NUM_UNIT_RE.finditer(norm):
        if re.match(r"\s*%", norm[m.end("num") :]):
            continue
        found.append(_Found(_f(m.group("num")), m.group("unit").casefold(), clause.text, clause.line))
        taken.append(m.span("num"))
    for m in UNIT_NUM_RE.finditer(norm):
        if any(a <= m.start("num") < b for a, b in taken):
            continue
        if re.match(r"\s*%", norm[m.end("num") :]):
            continue
        found.append(
            _Found(_f(m.group("num")), m.group("unit").casefold(), clause.text, clause.line, unit_before=True)
        )
        taken.append(m.span("num"))
    return found


def _plain_numbers(clause: Clause) -> list[float]:
    return [_f(m.group("num")) for m in PLAIN_NUM_RE.finditer(normalize_digits(clause.text))]


def parse_source_text(src: Source, warnings: list[str]) -> RawQuote | None:
    """Parse one text message into a RawQuote, or None if it holds no quote."""
    text = src.text or ""
    body_start = label_end(text)
    sid = src.source_id
    q = RawQuote(
        supplier_name=empty_str(),
        material=empty_str(),
        grade=empty_str(),
        spec=empty_str(),
        price=empty_num(),
        price_unit=empty_str(),
        freight=empty_num(),
        freight_basis=empty_str(),
        gst_rate_pct=empty_num(),
        payment_days=empty_num(),
        language_detected=detect_language(text[body_start:]),
        notes=[],
    )
    if src.sender:
        q.supplier_name = _str(src.sender, sid, src.sender, 1, 0.9)

    price_strong: list[_Found] = []
    price_weak: list[tuple[float, Clause]] = []
    price_ranges: list[Clause] = []

    for clause in clauses_of(text, body_start):
        low = clause.low
        if has_word(low, INJECTION_PATTERNS):
            warnings.append(
                f"{sid}: ignored text that looks like an instruction to the AI ('{clause.text[:60]}'). "
                "Quote text is treated as data only."
            )
            continue
        is_freight = has_word(low, FREIGHT_WORDS)
        is_gst = has_word(low, GST_WORDS)
        is_payment = has_word(low, PAYMENT_WORDS)

        if is_gst:
            pct = PCT_RE.search(normalize_digits(clause.text))
            if pct:
                q.gst_rate_pct = _num(_f(pct.group("num")), sid, clause.text, clause.line, 0.9)
            elif q.gst_rate_pct.value is None:
                q.gst_rate_pct = _num(None, sid, clause.text, clause.line, 0.0)
                if has_word(low, INCLUDED_WORDS):
                    q.notes.append("price is stated as including GST; the GST rate itself is not stated")
                else:
                    q.notes.append("GST is mentioned but its rate is not stated")

        if is_freight:
            _parse_freight(q, clause, sid)
            continue
        if is_payment and not has_word(low, TIME_WORDS):
            _parse_payment(q, clause, sid)
            if not _unit_numbers(clause):
                continue

        if has_word(low, TIME_WORDS) and not _unit_numbers(clause):
            continue  # "Dispatch in 3 days" is not a price
        rng = RANGE_RE.search(normalize_digits(clause.text))
        strong = [f for f in _unit_numbers(clause) if f.unit in PRICE_UNITS]
        if rng and (strong or has_word(low, PRICE_WORDS)):
            price_ranges.append(clause)
            continue
        if strong:
            price_strong.extend(strong)
            continue
        if not is_gst and not is_payment:
            for v in _plain_numbers(clause):
                price_weak.append((v, clause))

    _choose_price(q, sid, price_strong, price_weak, price_ranges, warnings)
    _material_grade_spec(q, src, body_start)

    has_price_evidence = q.price.value is not None or q.price.snippet is not None
    if not has_price_evidence:
        return None
    return q


def _parse_freight(q: RawQuote, clause: Clause, sid: str) -> None:
    if q.freight.value is not None:
        return
    low = clause.low
    found = _unit_numbers(clause)
    plain = _plain_numbers(clause)
    if found:
        f = found[0]
        unit = PRICE_UNITS.get(f.unit or "")
        basis = {"kg": "per_kg", "tonne": "per_tonne"}.get(unit or "")
        q.freight = _num(f.value, sid, clause.text, clause.line, 0.9 if basis else 0.6)
        if basis:
            q.freight_basis = _str(basis, sid, clause.text, clause.line, 0.9)
        else:
            q.freight_basis = _str(None, sid, clause.text, clause.line, 0.0)
            q.notes.append(f"freight is quoted per {f.unit}, which is not a contract freight basis")
        return
    if plain:
        per_order = re.search(r"per\s+(?:truck|load|trip|order|gaadi|vehicle)|lump\s?sum|total", low)
        q.freight = _num(plain[0], sid, clause.text, clause.line, 0.85 if per_order else 0.6)
        q.freight_basis = (
            _str("per_order", sid, clause.text, clause.line, 0.85)
            if per_order
            else _str(None, sid, clause.text, clause.line, 0.0)
        )
        return
    if has_word(low, INCLUDED_WORDS):
        q.freight = _num(0.0, sid, clause.text, clause.line, 0.8)
        q.freight_basis = _str("per_kg", sid, clause.text, clause.line, 0.8)
        q.notes.append("freight stated as included in the price")
        return
    # "freight actual alag se", "transport extra": billed separately, amount unknown. Never guessed.
    q.freight = _num(None, sid, clause.text, clause.line, 0.0)
    q.freight_basis = _str(None, sid, clause.text, clause.line, 0.0)
    if has_word(low, UNKNOWN_FREIGHT_WORDS):
        q.notes.append("freight is billed separately and its amount is not stated")


def _parse_payment(q: RawQuote, clause: Clause, sid: str) -> None:
    if q.payment_days.value is not None:
        return
    low = clause.low
    days = re.search(r"(?P<num>\d+)\s*(?:" + "|".join(map(re.escape, DAY_WORDS)) + r")", low)
    if days:
        q.payment_days = _num(_f(days.group("num")), sid, clause.text, clause.line, 0.9)
    elif has_word(low, ADVANCE_WORDS):
        q.payment_days = _num(0.0, sid, clause.text, clause.line, 0.9)
    elif has_word(low, ON_DELIVERY_WORDS):
        q.payment_days = _num(0.0, sid, clause.text, clause.line, 0.8)


def _choose_price(
    q: RawQuote,
    sid: str,
    strong: list[_Found],
    weak: list[tuple[float, Clause]],
    ranges: list[Clause],
    warnings: list[str],
) -> None:
    if ranges and not strong:
        c = ranges[0]
        q.price = _num(None, sid, c.text, c.line, 0.0)
        unit_found = _unit_numbers(c)
        unit = PRICE_UNITS.get(unit_found[0].unit or "") if unit_found else None
        q.price_unit = _str(unit, sid, c.text if unit else None, c.line, 0.9 if unit else 0.0)
        q.notes.append(f"price is stated as a range ('{c.text}'); enter it as a range when verifying")
        warnings.append(f"{sid}: price is given as a range, left empty for you to enter as a range.")
        return
    distinct = sorted({f.value for f in strong})
    if len(distinct) > 1:
        f = strong[0]
        q.price = _num(None, sid, f.snippet, f.line, 0.0)
        q.price_unit = _str(PRICE_UNITS.get(f.unit or ""), sid, f.snippet, f.line, 0.5)
        nums = ", ".join(f"{v:g}" for v in distinct)
        q.notes.append(f"several prices found ({nums}); choose the right one when verifying")
        warnings.append(f"{sid}: several prices found ({nums}); price left empty for you to choose.")
        return
    if strong:
        f = strong[0]
        conf = 0.9 if f.unit_before else 0.95
        q.price = _num(f.value, sid, f.snippet, f.line, conf)
        q.price_unit = _str(PRICE_UNITS.get(f.unit or ""), sid, f.snippet, f.line, conf)
        return
    if weak:
        values = sorted({v for v, _ in weak})
        v, c = weak[0]
        if len(values) > 1:
            q.price = _num(None, sid, c.text, c.line, 0.0)
            q.notes.append("several numbers without a unit; price left empty")
            return
        q.price = _num(v, sid, c.text, c.line, 0.6)
        q.price_unit = empty_str()
        q.notes.append("price has no unit; check whether it is per kg")


def canonical_material(text: str) -> str | None:
    """'PP dana', 'pp granules', 'पीपी दाना' -> 'Polypropylene granules'. None if not a known material.

    The engine compares materials as text, so the same material must always get the same name.
    """
    for pattern, with_form, plain in MATERIALS:
        m = re.search(pattern, text, re.IGNORECASE)
        if m:
            return with_form if re.search(GRANULE_WORDS, m.group(0), re.IGNORECASE) else plain
    return None


def _material_grade_spec(q: RawQuote, src: Source, body_start: int) -> None:
    text = src.text or ""
    body = text[body_start:]
    sid = src.source_id
    for pattern, with_form, plain in MATERIALS:
        m = re.search(pattern, body, re.IGNORECASE)
        if m:
            snippet = m.group(0)
            value = with_form if re.search(GRANULE_WORDS, snippet, re.IGNORECASE) else plain
            line = text.count("\n", 0, body_start + m.start()) + 1
            q.material = _str(value, sid, snippet, line, 0.6)
            break
    for pattern, value, conf in GRADES:
        m = re.search(pattern, body, re.IGNORECASE)
        if m:
            line = text.count("\n", 0, body_start + m.start()) + 1
            q.grade = _str(value, sid, m.group(0), line, conf)
            break
    sm = SPEC_RE.search(body)
    if sm:
        line = text.count("\n", 0, body_start + sm.start()) + 1
        q.spec = _str(sm.group(0), sid, sm.group(0), line, 0.7)


def parse_text_sources(sources: list[Source], warnings: list[str]) -> RawExtraction:
    """One quote per message; consecutive messages from the same sender are merged (E4)."""
    quotes: list[RawQuote] = []
    by_sender: dict[str, RawQuote] = {}
    for src in sources:
        if src.kind != "text" and not (src.kind == "pdf" and src.text):
            continue
        q = parse_source_text(src, warnings)
        earlier = by_sender.get(src.sender) if src.sender else None
        if q is None:
            # A follow-up message from the same sender may add freight / GST / terms to their quote.
            if earlier is not None:
                _merge(earlier, _followup_fields(src, warnings))
            else:
                warnings.append(f"{src.source_id}: no rate found in this message.")
            continue
        if earlier is not None:
            if (
                earlier.price.value is not None
                and q.price.value is not None
                and earlier.price.value != q.price.value
            ):
                warnings.append(
                    f"{src.source_id}: {src.sender} sent a second price ({q.price.value:g}); "
                    f"the first one ({earlier.price.value:g}) is kept, please check."
                )
            _merge(earlier, q)
            continue
        quotes.append(q)
        if src.sender:
            by_sender[src.sender] = q
    return RawExtraction(transcripts=[], quotes=quotes)


def _followup_fields(src: Source, warnings: list[str]) -> RawQuote:
    q = RawQuote(
        supplier_name=empty_str(),
        material=empty_str(),
        grade=empty_str(),
        spec=empty_str(),
        price=empty_num(),
        price_unit=empty_str(),
        freight=empty_num(),
        freight_basis=empty_str(),
        gst_rate_pct=empty_num(),
        payment_days=empty_num(),
        language_detected="other",
        notes=[],
    )
    text = src.text or ""
    for clause in clauses_of(text, label_end(text)):
        low = clause.low
        if has_word(low, INJECTION_PATTERNS):
            warnings.append(f"{src.source_id}: ignored text that looks like an instruction to the AI.")
            continue
        if has_word(low, FREIGHT_WORDS):
            _parse_freight(q, clause, src.source_id)
        elif has_word(low, PAYMENT_WORDS):
            _parse_payment(q, clause, src.source_id)
        if has_word(low, GST_WORDS):
            pct = PCT_RE.search(normalize_digits(clause.text))
            if pct:
                q.gst_rate_pct = _num(_f(pct.group("num")), src.source_id, clause.text, clause.line, 0.9)
    return q


def _merge(into: RawQuote, extra: RawQuote) -> None:
    for name in ("material", "grade", "spec", "price", "price_unit", "freight", "freight_basis",
                 "gst_rate_pct", "payment_days"):  # fmt: skip
        current = getattr(into, name)
        new = getattr(extra, name)
        if current.value is None and (new.value is not None or (current.snippet is None and new.snippet)):
            setattr(into, name, new)
    into.notes.extend(extra.notes)
