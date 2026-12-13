"""Plain-words explanation of an engine result (`/api/explain`).

The explainer only re-words what the engine decided. Every number in its output is checked
against the numbers present in the `AnalyzeResult` (costs, max_regret, clarifications with
their thresholds, widen pct) before the response leaves this module.
"""

from __future__ import annotations

from quotelens_ai.config import Settings
from quotelens_ai.drafting.guardrail import allowed_explain_numbers, check_explain
from quotelens_ai.drafting.providers.base import ExplainInput, ExplainText, Provider
from quotelens_ai.drafting.service import run_chain
from quotelens_ai.models import ExplainRequest, ExplainResponse, GuardrailResult
from quotelens_ai.textutil import fmt_number


def explain(req: ExplainRequest, settings: Settings) -> ExplainResponse:
    allowed = tuple(sorted({fmt_number(d) for d in allowed_explain_numbers(req.result)}, key=float))

    def generate(provider: Provider, issues: tuple[str, ...]) -> ExplainText:
        return provider.explain(
            ExplainInput(
                result=req.result, language=req.language, allowed_numbers=allowed, retry_issues=issues
            )
        )

    def check(out: ExplainText) -> GuardrailResult:
        return check_explain(req.result, req.language, out.headline, out.bullets)

    text, verdict, used = run_chain(settings, "explain", req.model_dump(mode="json"), generate, check)
    return ExplainResponse(headline=text.headline, bullets=text.bullets, guardrail=verdict, provider=used)
