# QuoteLens Web (`quotelens-web`)

Calm, deterministic-first React + TypeScript + Vite frontend for QuoteLens.

## Setup

```bash
cd web
npm install
npm run dev
```

## Environment Variables

Copy `.env.example` to `.env` if you want to override defaults:

- `VITE_USE_MOCKS` (default `true`): When `true`, all API calls (`extract`, `analyze`, `parseReply`, `draft`, `explain`) use realistic local mock adapters backed by the frozen golden fixtures. Set to `false` to connect to the live FastAPI backend.
- `VITE_API_BASE` (default `http://localhost:8000`): Base URL for the merged FastAPI server.

## Verification Commands

```bash
npm run typecheck     # tsc --noEmit (TypeScript 7)
npm run lint          # ESLint (typescript-eslint runs on the TypeScript 6 API, see below)
npm run format:check  # Prettier
npm run test          # Vitest unit & component tests
npm run build         # Typecheck + production Vite bundle
npm run test:e2e      # Playwright: happy path (1440 + 390 px), axe WCAG AA in light + dark, keyboard
```

QA results (Lighthouse, axe, visual review) are in [`docs/QA.md`](docs/QA.md); screenshots of every screen
at 1440 / 768 / 390 px are in [`docs/screenshots/`](docs/screenshots). Regenerate them with
`SCREENSHOTS=1 npx playwright test screenshots --project=desktop`.

First Playwright run only: `npx playwright install chromium`.

To run the same happy path against the real merged backend (live extraction, engine, drafting), start
the server from the repository root (`uvicorn server.main:app --port 8000`), then:

```bash
E2E_REAL_API=1 npx playwright test --project=desktop
```

### TypeScript 7 and ESLint

TypeScript 7 has no JavaScript API, which typescript-eslint needs. Following Microsoft's TypeScript 7
announcement ("Running side-by-side with TypeScript 6.0"), `package.json` installs TypeScript 7 as
`@typescript/native` (it provides `tsc`) and points the `typescript` name at the compatibility package
`@typescript/typescript6` for tools. `npx tsc --version` still reports 7.x.
