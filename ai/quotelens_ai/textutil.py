"""Small deterministic text helpers shared by extraction, reply parsing and guardrails."""

from __future__ import annotations

import re
from decimal import Decimal, InvalidOperation

# Devanagari (U+0966..U+096F) and Kannada (U+0CE6..U+0CEF) digits -> ASCII.
_DIGIT_MAP = {ord(c): str(i) for i, c in enumerate("०१२३४५६७८९")}
_DIGIT_MAP.update({ord(c): str(i) for i, c in enumerate("೦೧೨೩೪೫೬೭೮೯")})

DEVANAGARI_RE = re.compile(r"[ऀ-ॿ]")
KANNADA_RE = re.compile(r"[ಀ-೿]")
LATIN_RE = re.compile(r"[A-Za-z]")

# A number: 56 | 56.5 | 1,20,000 | 120,000 (Indian or western grouping). "56,60" stays two numbers.
# Letters may touch it ("Rs56", "56rs"): every digit sequence counts, which the guardrail relies on.
NUMBER_RE = re.compile(r"(?<![\d.])(\d{1,3}(?:,\d{2})*,\d{3}(?:\.\d+)?|\d+(?:\.\d+)?)(?!\d)")


def normalize_digits(text: str) -> str:
    """Translate Indic digits to ASCII. Length-preserving, so offsets stay valid."""
    return text.translate(_DIGIT_MAP)


def collapse_ws(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def norm_for_match(text: str) -> str:
    """Case-insensitive, whitespace-collapsed, Indic digits as ASCII."""
    return collapse_ws(normalize_digits(text)).casefold()


def is_verbatim(snippet: str, source_text: str) -> bool:
    """E2: the snippet must occur in the source (case-insensitive, whitespace-collapsed)."""
    s = norm_for_match(snippet)
    return bool(s) and s in norm_for_match(source_text)


def to_decimal(token: str) -> Decimal | None:
    try:
        return Decimal(token.replace(",", ""))
    except InvalidOperation:
        return None


def numbers_in(text: str) -> list[Decimal]:
    """Every number written in `text` (Indic digits included), as Decimal."""
    out: list[Decimal] = []
    for m in NUMBER_RE.finditer(normalize_digits(text)):
        d = to_decimal(m.group(1))
        if d is not None:
            out.append(d)
    return out


def canonical(d: Decimal | float | int) -> Decimal:
    """Numeric identity for comparisons: 56 == 56.0 == 56.00."""
    value = d if isinstance(d, Decimal) else Decimal(str(d))
    return value.normalize() if value != 0 else Decimal(0)


def fmt_number(value: float | Decimal) -> str:
    """56.0 -> '56', 62.8 -> '62.8', 0.0050 -> '0.005'. Never rounds."""
    d = canonical(value)
    text = format(d, "f")
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text


def word_count(text: str) -> int:
    return len([w for w in re.split(r"\s+", text.strip()) if w])
