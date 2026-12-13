# QuoteLens Decision Engine (`quotelens_engine`)

Deterministic landed-cost, interval-regret, clarification-ranking, and sensitivity engine for QuoteLens.

- **No LLM calls, no network calls, no floats for money.**
- All arithmetic uses `decimal.Decimal` (context precision 28), rounded half-up to 4 decimal places only on JSON serialisation.
- Pure function `analyze(req: AnalyzeRequest) -> AnalyzeResult` wrapped by a thin FastAPI `router`.

## Quickstart

```bash
cd engine
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
```

Run tests, linter, and typechecker:

```bash
pytest -q
ruff check .
mypy quotelens_engine tests
```

Run the standalone API server (port `8001`):

```bash
uvicorn quotelens_engine.api:dev_app --port 8001
```

Run the CLI demo for the golden 3-supplier example:

```bash
python -m quotelens_engine demo
```

## How the Golden Example Works

1. **Supplier A:** `60 + 6 = 66` Rs/kg (exact)
2. **Supplier B:** `56 + [8, 14] = [64, 70]` Rs/kg (rate-card freight interval)
3. **Supplier C:** `63 + 2 = 65` Rs/kg (exact)

- **Dominance:** A's best case (`66`) is strictly above C's worst case (`65`), so A is dominated by C.
- **Max regret:** `A = 2`, `B = 5`, `C = 1` $\to$ **interim pick = C**.
- **Clarification:** B's freight `[8, 14]` is the only unknown that matters. Resolving it drops worst-case regret from `1` to `0`, with flip threshold `56 + x = 65` $\to$ `x = 9` Rs/kg.
- **After B replies `freight 12`:** B becomes `[68, 68]` (dominated by C), C's regret drops to `0`, `clarifications = []`, and `stable = true`.

## Formulas & Assumptions

- Mathematical specification: [docs/formulas.md](docs/formulas.md)
- Contract and edge-case assumptions: [ASSUMPTIONS.md](ASSUMPTIONS.md)
- Exported OpenAPI schema: [openapi.json](openapi.json)
