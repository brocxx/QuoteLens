# QuoteLens

**Know which missing detail changes your decision.**

An agentic AI copilot that stops small Indian manufacturers from overpaying for raw material. It reads
half-complete supplier quotes from WhatsApp (text, photos, PDFs, voice notes; English, Hindi, Kannada),
works out which unknown actually changes the buying decision, and drafts **one** polite question to the
right supplier in their own language.

**[Live demo](https://quotelens-bice.vercel.app)** · Tech4Bharat at GAVS 2026 · Problem statement 4.1, Agentic AI ·
Agents on **Lyzr**, extraction on **Gemini** · Team offrecord, RVCE Bengaluru

![QuoteLens decision screen: Supplier C is the interim pick, worst-case overpayment ₹1/kg, and the one question to ask Supplier B](web/docs/screenshots/readme-decision.png)

## The problem

Owners of small fabrication, plastics, garment and component units buy material themselves, and quotes
arrive on WhatsApp half-complete: *"PP dana 56 rs kg. freight actual alag se"* (freight billed separately).
The cheapest sticker price often hides freight, GST or credit-term costs, so owners overpay on every order.

## The insight: an incomplete quote is a range

Worked example (synthetic numbers, ₹/kg):

| Supplier | Quote | Delivered cost | Worst-case overpayment |
|---|---|---|---|
| A | 60 + freight 6 | 66 | 2 (dominated: even its best case is worse than C's worst) |
| B | 56 + freight unknown, 8–14 from the transporter's rate card | **64–70** | 5 |
| C | 63 + freight 2 | 65 | **1 → interim pick** |

B looks cheapest but could cost the most. Only B's freight can change the decision: B wins only below
₹9/kg. So QuoteLens asks B that one question. B replies "freight 12", B becomes ₹68, and C is confirmed
with zero worst-case overpayment.

## How it works

1. **Add quotes:** paste WhatsApp messages, or drop photos, PDFs and voice notes.
2. **Verify (gate 1):** every extracted field links to the exact words it came from. The owner confirms;
   an unknown becomes a range with a cited source, and is never guessed.
3. **Decide:** a deterministic engine computes Indian landed cost, drops dominated quotes, picks the
   option with the smallest worst-case overpayment (minimax regret), and ranks which unknown to ask about.
4. **Ask (gate 2):** a **Lyzr agent** drafts the question in Hindi, Kannada or English. Code checks it,
   the owner approves it and sends it on WhatsApp, then pastes the reply back. QuoteLens re-ranks until
   the decision is stable.

![Hindi follow-up drafted by the Lyzr agent, with the guardrail checks passed](web/docs/screenshots/readme-lyzr-draft.png)

## Architecture

```mermaid
flowchart LR
  Q["Supplier quotes<br/>text · photo · PDF · voice"] --> X["Gemini extraction<br/>fields + verbatim snippets"]
  X --> G1{{"Gate 1: owner verifies"}}
  G1 --> E["Decision engine (Python, Decimal)<br/>landed cost · dominance · minimax regret<br/>question ranking · sensitivity"]
  E --> L["Lyzr agents<br/>Drafter · Explainer"]
  L --> GR["Guardrail (code)"]
  GR --> G2{{"Gate 2: owner approves and sends"}}
  G2 --> R["Reply parser"]
  R --> E
```

**The rule: agentic where it helps, deterministic where money is decided.** Language models only read
documents and write short text; every rupee and every ranking comes from unit-tested Python.

- **Lyzr:** two hosted agents. The Drafter writes the one follow-up question in the supplier's language;
  the Explainer turns the engine's result into plain words. Called through Lyzr's v3 inference API with
  structured JSON output. Fallback: Lyzr → Gemini → offline templates, so the demo never dies.
- **Gemini:** multimodal extraction with JSON-schema output, spread across three models within free-tier
  per-minute quotas.

## Why the numbers can be trusted

- **Source-locked reading:** every extracted value is copied word for word from the quote, and its number
  must appear in that snippet.
- **Nothing is guessed:** a missing value stays unknown until the owner gives a cited range; a quote with
  an unbounded unknown is set aside, never filled in.
- **Guardrailed agent:** a draft may contain only the supplier's own numbers. Code blocks the break-even, a
  rival's name or price, the owner's finances, a second question, or the wrong script.
- **Proven property:** property-based tests show that narrowing a range never increases worst-case regret,
  so a supplier's answer can never make the decision riskier.

| Check | Result |
|---|---|
| Automated tests | **241 passing**: AI layer 184, engine 38, web 19; plus browser end-to-end tests |
| Live extraction (Gemini, 30 labelled samples*) | 97.1% of stated fields, 98.8% of unknowns left empty, 100% verbatim snippets |
| Drafts (live Lyzr) | 12 / 12 passed the guardrail; 12 / 12 deliberately bad drafts blocked |
| Golden example | engine output equals the frozen fixture exactly |
| Lighthouse on the live site | performance 96, accessibility 100, best practices 100, SEO 100 |

*Our own labelled set (English, Hinglish, Hindi, Kannada, adversarial cases): a regression baseline, not
field accuracy. Details in [`ai/eval/README.md`](ai/eval/README.md).

## Built for Bharat

- **Local languages:** reads quotes in Hindi, Kannada, Hinglish and English; drafts and explanations in the
  language the owner picks.
- **Low literacy:** voice notes as input, a visual cost strip instead of tables, one plain-words verdict.
- **Patchy networks:** a light web app; if the AI is unreachable, an offline mode keeps the whole flow working.
- **Low-cost phones:** works in any browser down to a 390 px screen; no install; messages go out via WhatsApp.

Next: a full Kannada and Hindi interface, read-aloud explanations, an installable offline app, and quotes
sent straight to a WhatsApp Business number.

## Repository

| Folder | What | Read more |
|---|---|---|
| [`engine/`](engine) | `quotelens_engine`: landed cost, comparability, dominance, minimax regret, clarification ranking, sensitivity | [README](engine/README.md) · [formulas](engine/docs/formulas.md) |
| [`ai/`](ai) | `quotelens_ai`: Gemini extraction, reply parsing, Lyzr / Gemini drafting and explanations, guardrails, eval harness | [README](ai/README.md) · [Lyzr agents](ai/lyzr) |
| [`web/`](web) | React + TypeScript + Vite app | [README](web/README.md) · [QA report](web/docs/QA.md) |
| [`contracts/`](contracts) | the shared JSON contract (`schema.ts`) and golden fixtures all three parts are tested against | |
| [`server/`](server) | one FastAPI app mounting the engine and AI routers | [DEPLOY.md](DEPLOY.md) |

## Run it locally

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

Open http://localhost:5173. Without keys (`AI_MODE=mock`, the default) the backend still works end to end
with the offline parser and template drafts; with `VITE_USE_MOCKS=true` the web app runs with no backend.
Each folder's README lists its tests. Deployment (Render + Vercel): [`DEPLOY.md`](DEPLOY.md).

## Team offrecord

3rd-semester Computer Science students at R.V. College of Engineering, Bengaluru.

- **Ekansh Nandan Sharma** (team lead): decision engine and product
- **Disha G N**: frontend and user experience
- **Raksha R S**: AI layer, Lyzr agents and integration
