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
npm run typecheck   # tsc --noEmit
npm run test        # Vitest unit & component tests
npm run build       # Typecheck + production Vite bundle
```
