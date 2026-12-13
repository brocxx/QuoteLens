"""CLI entrypoint for `python -m quotelens_engine demo`."""

from __future__ import annotations

import argparse
from decimal import Decimal

from quotelens_engine.engine import analyze
from quotelens_engine.models import AnalyzeRequest


def _golden_demo_request() -> AnalyzeRequest:
    return AnalyzeRequest.model_validate(
        {
            "request_id": "demo-001",
            "material_label": "Polypropylene granules (synthetic demo)",
            "order_qty_kg": 1000,
            "basis": "net_cost",
            "required_grade": "Homopolymer",
            "owner": {"cost_of_capital_pct_annual": 14, "itc_eligible": True},
            "sensitivity_widen_pct": 20,
            "tie_epsilon": 0.005,
            "quotes": [
                {
                    "quote_id": "A",
                    "supplier_name": "Supplier A",
                    "material": "Polypropylene granules",
                    "grade": "Homopolymer",
                    "spec": None,
                    "price": {
                        "value": {
                            "lo": 60,
                            "hi": 60,
                            "provenance": {
                                "kind": "document",
                                "ref": "src-A",
                                "snippet": "PP granules 60/kg",
                            },
                        },
                        "unit": "kg",
                    },
                    "freight": {
                        "value": {
                            "lo": 6,
                            "hi": 6,
                            "provenance": {
                                "kind": "document",
                                "ref": "src-A",
                                "snippet": "transport 6/kg extra",
                            },
                        },
                        "basis": "per_kg",
                    },
                    "gst_rate_pct": None,
                    "payment_days": None,
                    "comparability_override": None,
                },
                {
                    "quote_id": "B",
                    "supplier_name": "Supplier B",
                    "material": "Polypropylene granules",
                    "grade": "Homopolymer",
                    "spec": None,
                    "price": {
                        "value": {
                            "lo": 56,
                            "hi": 56,
                            "provenance": {
                                "kind": "document",
                                "ref": "src-B",
                                "snippet": "PP dana 56 rs kg",
                            },
                        },
                        "unit": "kg",
                    },
                    "freight": {
                        "value": {
                            "lo": 8,
                            "hi": 14,
                            "provenance": {
                                "kind": "rate_card",
                                "ref": "Transporter rate card (synthetic)",
                                "snippet": "Rs 8-14 per kg on this lane",
                            },
                        },
                        "basis": "per_kg",
                    },
                    "gst_rate_pct": None,
                    "payment_days": None,
                    "comparability_override": None,
                },
                {
                    "quote_id": "C",
                    "supplier_name": "Supplier C",
                    "material": "Polypropylene granules",
                    "grade": "Homopolymer",
                    "spec": None,
                    "price": {
                        "value": {
                            "lo": 63,
                            "hi": 63,
                            "provenance": {
                                "kind": "document",
                                "ref": "src-C",
                                "snippet": "Rate 63/kg",
                            },
                        },
                        "unit": "kg",
                    },
                    "freight": {
                        "value": {
                            "lo": 2,
                            "hi": 2,
                            "provenance": {
                                "kind": "document",
                                "ref": "src-C",
                                "snippet": "Freight 2/kg to your gate",
                            },
                        },
                        "basis": "per_kg",
                    },
                    "gst_rate_pct": None,
                    "payment_days": None,
                    "comparability_override": None,
                },
            ],
        }
    )


def _fmt(val: Decimal | None) -> str:
    if val is None:
        return "-"
    q = val.quantize(Decimal("0.0001"))
    return str(int(q)) if q == q.to_integral_value() else str(q.normalize())


def run_demo() -> int:
    """Print a readable decision table for the golden example."""
    req = _golden_demo_request()
    res = analyze(req)

    print(f"QuoteLens Engine Demo — {req.material_label} (basis={res.basis}, INR/kg)")
    print("-" * 74)
    print(f"{'ID':<4} {'Supplier':<14} {'Status':<11} {'Cost Range':<16} {'Max Regret':<12} {'Dom By'}")
    print("-" * 74)
    for c in res.costs:
        cost_str = f"[{_fmt(c.cost.lo)}, {_fmt(c.cost.hi)}]" if c.cost else "excluded"
        reg_str = f"Rs {_fmt(c.max_regret)}" if c.max_regret is not None else "-"
        dom_str = c.dominated_by or "-"
        print(
            f"{c.quote_id:<4} {c.supplier_name:<14} {c.status:<11} "
            f"{cost_str:<16} {reg_str:<12} {dom_str}"
        )
    print("-" * 74)
    if res.interim_pick:
        print(
            f"Interim Pick: {res.interim_pick.supplier_name} "
            f"(max regret Rs {_fmt(res.interim_pick.max_regret)}/kg)"
        )
    if res.clarifications:
        top = res.clarifications[0]
        print(f"Ask First (#{top.rank}): {top.flip_note}")
    print(f"Stable: {res.stable} | Sensitivity pick_stable: {res.sensitivity.pick_stable}")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m quotelens_engine")
    sub = parser.add_subparsers(dest="command")
    sub.add_parser("demo", help="Run the golden 3-supplier example and print a summary table")
    args = parser.parse_args(argv)
    if args.command == "demo":
        return run_demo()
    parser.print_help()
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
