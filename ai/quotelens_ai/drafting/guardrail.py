"""Deterministic guardrails (no LLM). Every draft and explanation passes through here.

Draft checks (both `message_native` and `message_english`):
  1. numbers: every number written must be one the supplier themself quoted (or a digit
     already in the material label); anything else, e.g. the flip threshold, fails;
  2. forbidden content: other suppliers' names, the flip threshold, "cost of capital",
     order / payment intent, discount or negotiation, deadline pressure, and "advance"
     unless we are asking about payment days;
  3. exactly one question mark;
  4. at most 45 words;
  5. script: Hindi must contain Devanagari, Kannada must contain Kannada characters,
     English must contain neither.
Explanation checks: every number must exist in the engine result, 3-5 bullets, one-sentence
headline, script check.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from decimal import Decimal

from quotelens_ai.models import AnalyzeResult, DraftRequest, GuardrailResult
from quotelens_ai.textutil import (
    DEVANAGARI_RE,
    KANNADA_RE,
    LATIN_RE,
    NUMBER_RE,
    canonical,
    fmt_number,
    normalize_digits,
    numbers_in,
    word_count,
)

MAX_WORDS = 45

ALWAYS_FORBIDDEN = (
    "cost of capital", "interest rate", "order", "confirm the order", "purchase order", "we will buy",
    "we will pay", "will pay you", "payment will be", "discount", "best price", "lowest price", "reduce",
    "negotiat", "cheaper", "other supplier", "another supplier", "competitor", "other quote", "urgent",
    "urgently", "asap", "immediately", "today itself", "by tomorrow", "deadline", "last chance",
    "ऑर्डर", "आर्डर", "डिस्काउंट", "छूट", "कम कीजिए", "कम करें", "जल्दी", "आज ही", "तुरंत", "दूसरे सप्लायर",
    "ಆರ್ಡರ್", "ರಿಯಾಯಿತಿ", "ಡಿಸ್ಕೌಂಟ್", "ತುರ್ತು", "ಇಂದೇ", "ತಕ್ಷಣ", "ಬೇರೆ ಸಪ್ಲೈಯರ್",
)  # fmt: skip
ADVANCE_WORDS = ("advance", "एडवांस", "अग्रिम", "ಮುಂಗಡ", "ಅಡ್ವಾನ್ಸ್")
SUPPLIER_LABEL_RE = re.compile(r"\bsupplier\s+([A-Z]{1,2})\b", re.IGNORECASE)
RIVAL_IN_NOTE_RE = re.compile(
    r"(?:ties with|tie with|than|vs\.?|versus|against)\s+(.+?)(?:\s*\(|[.,;]|$)", re.IGNORECASE
)


def _contains(text_low: str, phrase: str) -> bool:
    if phrase.isascii():
        return re.search(r"(?<![a-z])" + re.escape(phrase.casefold()), text_low) is not None
    return phrase in text_low


def allowed_draft_numbers(req: DraftRequest) -> set[Decimal]:
    allowed = {canonical(f.value) for f in req.supplier_quoted_figures}
    allowed |= {canonical(n) for n in numbers_in(req.material_label)}
    return allowed


def rival_names(req: DraftRequest) -> list[str]:
    """Other suppliers' names we can know about from the request (the rival in flip_note)."""
    own = req.supplier.name.strip().casefold()
    names: set[str] = set()
    for m in RIVAL_IN_NOTE_RE.finditer(req.clarification.flip_note):
        name = m.group(1).strip()
        if name and name.casefold() != own and len(name) <= 60:
            names.add(name)
    return sorted(names)


def _number_issues(text: str, allowed: set[Decimal], where: str) -> list[str]:
    issues: list[str] = []
    norm = normalize_digits(text)
    for m in NUMBER_RE.finditer(norm):
        value = canonical(Decimal(m.group(1).replace(",", "")))
        if value not in allowed:
            issues.append(f"{where}: number {m.group(1)} is not one the supplier quoted")
    leftover = NUMBER_RE.sub(" ", norm)
    if re.search(r"\d", leftover):
        issues.append(f"{where}: contains a digit sequence that could not be checked")
    return issues


def _script_issue(text: str, lang: str, where: str) -> str | None:
    if lang == "hi" and not DEVANAGARI_RE.search(text):
        return f"{where}: Hindi message has no Devanagari text"
    if lang == "kn" and not KANNADA_RE.search(text):
        return f"{where}: Kannada message has no Kannada script"
    if lang == "en" and (DEVANAGARI_RE.search(text) or KANNADA_RE.search(text) or not LATIN_RE.search(text)):
        return f"{where}: English message must be in English"
    return None


def check_draft(req: DraftRequest, message_native: str, message_english: str) -> GuardrailResult:
    issues: list[str] = []
    lang = req.supplier.preferred_language
    allowed = allowed_draft_numbers(req)
    threshold = req.clarification.flip_threshold
    rivals = rival_names(req)
    own_label = SUPPLIER_LABEL_RE.search(req.supplier.name)
    own_letter = own_label.group(1).casefold() if own_label else None

    for where, text in (("message_native", message_native), ("message_english", message_english)):
        if not text or not text.strip():
            issues.append(f"{where}: empty")
            continue
        low = normalize_digits(text).casefold()
        issues += _number_issues(text, allowed, where)
        if threshold is not None and canonical(threshold) not in allowed:
            if canonical(threshold) in {canonical(n) for n in numbers_in(text)}:
                issues.append(f"{where}: leaks the break-even value {fmt_number(threshold)}")
        for phrase in ALWAYS_FORBIDDEN:
            if _contains(low, phrase):
                issues.append(f"{where}: forbidden wording '{phrase}'")
        if req.clarification.field != "payment_days":
            for phrase in ADVANCE_WORDS:
                if _contains(low, phrase):
                    issues.append(f"{where}: mentions advance payment, which we did not ask about")
        for rival in rivals:
            if rival.casefold() in low:
                issues.append(f"{where}: mentions another supplier ({rival})")
        for m in SUPPLIER_LABEL_RE.finditer(text):
            if m.group(1).casefold() != own_letter:
                issues.append(f"{where}: mentions another supplier (Supplier {m.group(1)})")
        q = text.count("?") + text.count("？")
        if q != 1:
            issues.append(f"{where}: must ask exactly one question (found {q} question marks)")
        words = word_count(text)
        if words > MAX_WORDS:
            issues.append(f"{where}: {words} words, the limit is {MAX_WORDS}")

    script = _script_issue(message_native, lang, "message_native")
    if script:
        issues.append(script)
    eng = _script_issue(message_english, "en", "message_english")
    if eng:
        issues.append(eng)
    return GuardrailResult(passed=not issues, issues=_dedupe(issues))


# ---------------------------------------------------------------- explain


def _walk_numbers(obj: object) -> Iterable[float]:
    if isinstance(obj, bool) or obj is None:
        return
    if isinstance(obj, int | float):
        yield float(obj)
    elif isinstance(obj, dict):
        for v in obj.values():
            yield from _walk_numbers(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from _walk_numbers(v)


def allowed_explain_numbers(result: AnalyzeResult) -> set[Decimal]:
    """All numbers in costs, max_regret, the pick, clarifications (incl. thresholds) and widen pct."""
    data = result.model_dump(mode="json")
    allowed: set[Decimal] = set()
    clar = [{k: v for k, v in c.items() if k != "rank"} for c in data["clarifications"]]
    for part in (data["costs"], data["interim_pick"], clar, data["sensitivity"]["widen_pct"]):
        allowed |= {canonical(Decimal(str(v))) for v in _walk_numbers(part)}
    for c in data["clarifications"]:
        allowed |= {canonical(n) for n in numbers_in(c["flip_note"])}
    return allowed


def check_explain(result: AnalyzeResult, language: str, headline: str, bullets: list[str]) -> GuardrailResult:
    issues: list[str] = []
    allowed = allowed_explain_numbers(result)
    if not headline.strip():
        issues.append("headline: empty")
    issues += _number_issues(headline, allowed, "headline")
    body = headline.strip().rstrip(".!?।")
    if re.search(r"[.!?।]\s+\S", re.sub(r"\d\.\d", "0", body)):
        issues.append("headline: must be one sentence")
    if not 3 <= len(bullets) <= 5:
        issues.append(f"bullets: need 3 to 5, got {len(bullets)}")
    for i, b in enumerate(bullets, start=1):
        if not b.strip():
            issues.append(f"bullet {i}: empty")
        issues += _number_issues(b, allowed, f"bullet {i}")
    script = _script_issue(" ".join([headline, *bullets]), language, "explanation")
    if script:
        issues.append(script)
    return GuardrailResult(passed=not issues, issues=_dedupe(issues))


def _dedupe(items: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for i in items:
        if i not in seen:
            seen.add(i)
            out.append(i)
    return out
