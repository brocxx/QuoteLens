# Assumptions — `quotelens_engine`

1. **Contract numbers as `Decimal`:** All monetary and quantity inputs (`lo`, `hi`, `order_qty_kg`, `cost_of_capital_pct_annual`, `sensitivity_widen_pct`, `tie_epsilon`, `kg_per_unit`) are parsed into `decimal.Decimal` (converting Python `float` via `str(v)` to avoid binary float artifacts) and computed with `Decimal` context precision 28. On JSON serialisation, values are rounded half-up to 4 decimal places and emitted as JSON numbers (`int` when integral, `float` otherwise) to match `contracts/schema.ts` (`number`) and `analyze.result.v1.json`.
2. **Optional `snippet` and `kg_per_unit`:** In `Provenance`, `snippet` is optional (`str | None = None`). In `PriceInput`, `kg_per_unit` is optional (`Decimal | None = None`) and only required when converting `piece` or `metre` to `kg` in mixed-unit scenarios.
3. **Request defaults:** `AnalyzeRequest.basis` defaults to `"net_cost"`, `sensitivity_widen_pct` defaults to `Decimal("20")`, and `tie_epsilon` defaults to `Decimal("0.005")`, matching the comments in `contracts/schema.ts`.
4. **Validation rules:** Following section "Engineering rules" in `01_EKANSH_engine_prompt.md`, `AnalyzeRequest` validates:
   - `lo <= hi` on all `Interval` and `Range` models
   - non-negative numbers (`lo >= 0`, `hi >= 0`, `cost_of_capital_pct_annual >= 0`, `sensitivity_widen_pct >= 0`, `tie_epsilon >= 0`, `kg_per_unit > 0` when provided)
   - `quotes` list non-empty (`len >= 1`) with unique `quote_id` values
   - `order_qty_kg > 0`
   - `0 <= gst_rate_pct <= 100`
   - `payment_days >= 0`
   - `extra="forbid"` on all contract models.
5. **Python version:** Local environment runs Python 3.14.3; `pyproject.toml` specifies `requires-python = ">=3.11"`.
