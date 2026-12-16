# QuoteLens

Supplier rates for small Indian factories arrive half-complete over WhatsApp. QuoteLens treats a missing
figure as an interval, works out which unknown actually changes the buying decision, and drafts one polite
question to the right supplier in English, Hindi or Kannada. AI only reads and drafts; every number and
ranking comes from deterministic Python, and nothing is sent or ordered without the owner.

| Folder | Owner | What |
|---|---|---|
| [`contracts/`](contracts) | team | frozen JSON contract (`schema.ts`) and golden fixtures |
| [`engine/`](engine) | Ekansh | `quotelens_engine`: landed cost, dominance, minimax regret, clarification ranking |
| [`ai/`](ai) | Raksha | `quotelens_ai`: Gemini extraction, reply parsing, guarded drafting and explanations |
| [`web/`](web) | Disha | React + TypeScript + Vite app |
| [`server/`](server) | merge | one FastAPI app mounting the engine and AI routers on `:8000` |

## Run the whole product

```bash
# 1. Backend (Python 3.11+), from the repository root
python -m venv .venv && .venv\Scripts\Activate.ps1      # macOS/Linux: source .venv/bin/activate
pip install -e engine -e ai fastapi uvicorn
cp ai/.env.example ai/.env                              # add GEMINI_API_KEY, set AI_MODE=live
                                                        # optional: DRAFT_PROVIDER=lyzr + LYZR_* keys
uvicorn server.main:app --port 8000

# 2. Frontend, in a second terminal
cd web
npm install
VITE_USE_MOCKS=false npm run dev                        # PowerShell: $env:VITE_USE_MOCKS="false"; npm run dev
```

Open http://localhost:5173. Without a Gemini key (`AI_MODE=mock`, the default) the backend still runs end to
end with the offline parser and template drafts. With `VITE_USE_MOCKS=true` (the default) the web app runs
with no backend at all.

Drafts and explanations come from the Lyzr agents when `DRAFT_PROVIDER=lyzr`, falling back to Gemini and
then built-in templates; the UI shows which one wrote each text.

Health checks: `GET /api/health/engine`, `GET /api/health/ai`. Each folder's README has its own tests.

## Deploy

API on Render, web app on Vercel: see [`DEPLOY.md`](DEPLOY.md).
