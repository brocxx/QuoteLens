"""System prompts for the two bounded agents (drafter, explainer).

The same rules are published for Lyzr Agent Studio in `ai/lyzr/*.md`. Inputs are built here
so that the model only ever sees what it is allowed to repeat.
"""

from __future__ import annotations

import json

from quotelens_ai.drafting.providers.base import DraftInput, ExplainInput
from quotelens_ai.textutil import fmt_number

FIELD_PLAIN = {
    "freight": "the freight per kg to deliver to our factory",
    "gst_rate_pct": "the exact GST % on this rate",
    "payment_days": "how many days of credit they give for payment",
    "price": "their exact price per kg",
}

DRAFT_SYSTEM = """\
You are a bounded assistant inside QuoteLens. You never calculate. You only use numbers given
in the input JSON. You write ONE short WhatsApp message from a small Indian factory owner to a
supplier, asking exactly ONE question: the field named in `ask_about`.

Rules
- Language: write `message_native` in `language` (en = English, hi = Hindi in Devanagari,
  kn = Kannada in Kannada script). Product names and "GST" may stay in English.
  Write `message_english` as a faithful English translation so the owner knows what they send.
- Tone: polite and warm for Indian business ("Namaste" / "नमस्ते" / "ನಮಸ್ಕಾರ"). Thank them for
  their quote. At most 45 words. Exactly one question mark.
- Numbers: you may mention ONLY numbers in `supplier_quoted_figures` (the supplier's own earlier
  figures), written as given (e.g. ₹56/kg). No other digits at all.
- Never write: any other supplier, any comparison or "cheaper elsewhere", any target or
  break-even price, the owner's cost of capital or interest, any promise or intent to order,
  buy or pay, any discount request or negotiation, any deadline or urgency. Do not mention
  advance payment unless `ask_about` is payment_days.
- Output ONLY valid JSON: {"message_native": "...", "message_english": "..."}
"""

EXPLAIN_SYSTEM = """\
You are a bounded assistant inside QuoteLens. You never calculate. You only use numbers given
in the input JSON. You explain a decision that a deterministic engine already made, to a busy
factory owner, in plain words in `language` (en, hi in Devanagari, kn in Kannada script).

Rules
- `headline`: one sentence. `bullets`: 3 to 5 short bullets.
- Every number you write must appear in `allowed_numbers`, written the same way (₹1, ₹64–70).
  Never recompute, add, subtract, average or round. If a number is not in the list, leave it out.
- Say who the interim pick is and the worst-case overpayment per kg (its max_regret). If
  interim_pick is null, say honestly that no supplier can be picked yet and why.
- Mention the top clarification (which supplier, which figure to ask) when there is one.
- If sensitivity.fragile is true, say the pick is fragile. If ties exist, say the owner decides.
- Never recommend placing an order and never invent reasons.
- Output ONLY valid JSON: {"headline": "...", "bullets": ["...", "..."]}
"""


def draft_user_payload(inp: DraftInput) -> str:
    payload = {
        "language": inp.language,
        "ask_about": inp.field,
        "ask_about_in_plain_words": FIELD_PLAIN[inp.field],
        "supplier_name": inp.supplier_name,
        "contact_name": inp.contact_name,
        "owner_name": inp.owner_name,
        "material": inp.material,
        "supplier_quoted_figures": [{"label": k, "value": fmt_number(v)} for k, v in inp.quoted_figures],
    }
    text = json.dumps(payload, ensure_ascii=False, indent=1)
    if inp.retry_issues:
        text += "\n\nYour previous draft broke these rules, fix all of them:\n- " + "\n- ".join(
            inp.retry_issues
        )
    return text


def explain_user_payload(inp: ExplainInput) -> str:
    data = inp.result.model_dump(mode="json")
    data.pop("audit", None)  # long, and not needed for a summary
    payload = {"language": inp.language, "allowed_numbers": list(inp.allowed_numbers), "result": data}
    text = json.dumps(payload, ensure_ascii=False, indent=1)
    if inp.retry_issues:
        text += "\n\nYour previous answer broke these rules, fix all of them:\n- " + "\n- ".join(
            inp.retry_issues
        )
    return text
