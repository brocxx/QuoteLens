"""Hypothesis property tests for the engine's core invariants (5a-5f)."""

from __future__ import annotations

from decimal import Decimal
from typing import Any

from hypothesis import given, settings
from hypothesis import strategies as st

from quotelens_engine import analyze
from quotelens_engine.models import AnalyzeRequest


def _prov(ref: str) -> dict[str, str]:
    return {"kind": "document", "ref": ref, "snippet": "synthetic"}


@st.composite
def valid_requests(draw: st.DrawFn) -> AnalyzeRequest:
    n_quotes = draw(st.integers(min_value=2, max_value=6))
    basis = draw(st.sampled_from(["cash_outflow", "net_cost", "financing_adjusted"]))
    itc_eligible = draw(st.booleans())
    cost_of_capital = draw(st.integers(min_value=0, max_value=30))

    quotes: list[dict[str, Any]] = []
    for i in range(n_quotes):
        p_lo = draw(st.integers(min_value=20, max_value=150))
        p_w = draw(st.integers(min_value=0, max_value=30))
        f_lo = draw(st.integers(min_value=0, max_value=25))
        f_w = draw(st.integers(min_value=0, max_value=20))
        g_lo = draw(st.sampled_from([0, 5, 12, 18]))
        g_w = draw(st.integers(min_value=0, max_value=10))
        d_lo = draw(st.integers(min_value=0, max_value=45))
        d_w = draw(st.integers(min_value=0, max_value=30))

        quotes.append(
            {
                "quote_id": f"Q{i}",
                "supplier_name": f"Supplier {i}",
                "material": "PP granules",
                "grade": "Homopolymer",
                "spec": None,
                "price": {
                    "value": {"lo": p_lo, "hi": p_lo + p_w, "provenance": _prov(f"p-{i}")},
                    "unit": "kg",
                },
                "freight": {
                    "value": {"lo": f_lo, "hi": f_lo + f_w, "provenance": _prov(f"f-{i}")},
                    "basis": "per_kg",
                },
                "gst_rate_pct": {
                    "lo": g_lo,
                    "hi": min(100, g_lo + g_w),
                    "provenance": _prov(f"g-{i}"),
                },
                "payment_days": {
                    "lo": d_lo,
                    "hi": d_lo + d_w,
                    "provenance": _prov(f"d-{i}"),
                },
                "comparability_override": None,
            }
        )

    return AnalyzeRequest.model_validate(
        {
            "request_id": "prop-test",
            "material_label": "PP granules",
            "order_qty_kg": 1000,
            "basis": basis,
            "required_grade": "Homopolymer",
            "owner": {
                "cost_of_capital_pct_annual": cost_of_capital,
                "itc_eligible": itc_eligible,
            },
            "sensitivity_widen_pct": 20,
            "tie_epsilon": 0.005,
            "quotes": quotes,
        }
    )


@given(req=valid_requests())
@settings(max_examples=80, deadline=None)
def test_property_a_b_d_e_core_invariants(req: AnalyzeRequest) -> None:
    res1 = analyze(req)
    res2 = analyze(req)

    # (e) deterministic
    assert res1.model_dump(mode="json") == res2.model_dump(mode="json")

    candidates = [c for c in res1.costs if c.status == "candidate"]
    dominated = [c for c in res1.costs if c.status == "dominated"]

    # (a) max_regret >= 0 for all bounded quotes
    for c in res1.costs:
        if c.max_regret is not None:
            assert c.max_regret >= Decimal("0")

    # (b) pick's max_regret is minimum among candidates
    if res1.interim_pick is not None:
        assert candidates
        min_cand_regret = min(c.max_regret for c in candidates if c.max_regret is not None)
        assert res1.interim_pick.max_regret == min_cand_regret

        # (d) dominated quotes never become the pick
        dominated_ids = {c.quote_id for c in dominated}
        assert res1.interim_pick.quote_id not in dominated_ids


@given(req=valid_requests(), data=st.data())
@settings(max_examples=80, deadline=None)
def test_property_c_narrowing_never_increases_minimax_regret(
    req: AnalyzeRequest, data: st.DataObject
) -> None:
    res_before = analyze(req)
    assert res_before.interim_pick is not None

    # Pick a quote and narrow its freight interval inside [lo, hi]
    idx = data.draw(st.integers(min_value=0, max_value=len(req.quotes) - 1))
    q = req.quotes[idx]
    assert q.freight is not None
    lo = q.freight.value.lo
    hi = q.freight.value.hi
    if hi > lo:
        new_lo = Decimal(data.draw(st.integers(min_value=int(lo), max_value=int(hi))))
        new_hi = Decimal(data.draw(st.integers(min_value=int(new_lo), max_value=int(hi))))
        narrowed_freight = q.freight.model_copy(
            update={
                "value": q.freight.value.model_copy(update={"lo": new_lo, "hi": new_hi})
            }
        )
        new_quotes = [
            q.model_copy(update={"freight": narrowed_freight}) if i == idx else item
            for i, item in enumerate(req.quotes)
        ]
        res_after = analyze(req.model_copy(update={"quotes": new_quotes}))
    else:
        res_after = res_before

    assert res_after.interim_pick is not None
    assert res_after.interim_pick.max_regret <= res_before.interim_pick.max_regret


@given(req=valid_requests())
@settings(max_examples=60, deadline=None)
def test_property_f_quote_order_invariance(req: AnalyzeRequest) -> None:
    res_fwd = analyze(req)
    res_rev = analyze(req.model_copy(update={"quotes": list(reversed(req.quotes))}))

    fwd_by_id = {c.quote_id: c for c in res_fwd.costs}
    rev_by_id = {c.quote_id: c for c in res_rev.costs}
    assert set(fwd_by_id.keys()) == set(rev_by_id.keys())

    for qid, c_fwd in fwd_by_id.items():
        c_rev = rev_by_id[qid]
        assert c_fwd.status == c_rev.status
        assert c_fwd.cost == c_rev.cost
        assert c_fwd.max_regret == c_rev.max_regret
        assert c_fwd.dominated_by == c_rev.dominated_by

    assert res_fwd.interim_pick is not None and res_rev.interim_pick is not None
    assert res_fwd.interim_pick.max_regret == res_rev.interim_pick.max_regret
    if not res_fwd.ties:
        assert res_fwd.interim_pick.quote_id == res_rev.interim_pick.quote_id
    assert res_fwd.stable == res_rev.stable
    assert [c.model_dump(mode="json") for c in res_fwd.clarifications] == [
        c.model_dump(mode="json") for c in res_rev.clarifications
    ]
