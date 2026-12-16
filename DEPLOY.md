# Deploying QuoteLens: Render (API) + Vercel (web)

```
browser ──> Vercel: static React app (web/dist) ──HTTPS──> Render: FastAPI (engine + AI layer)
                                                              ├─ Gemini (extraction, fallback drafts)
                                                              └─ Lyzr agents (drafts, explanations)
```

Why the API is on Render rather than in a Vercel function: uploads go up to 10 MB per file (photos, PDFs,
voice notes) and extraction can take tens of seconds; Vercel functions cap request bodies at about
4.5 MB. Keys stay on Render only; the browser never sees them.

Config in the repo: `render.yaml` (Render Blueprint), `vercel.json` (build + SPA rewrite),
`server/main.py` (reads `CORS_ORIGINS`). Do the steps in this order, because each side needs the
other's URL.

## 1. Render: the API

1. https://dashboard.render.com -> **New** -> **Blueprint** -> connect GitHub -> pick this repo
   (branch `main`). Render reads `render.yaml` and proposes the service `quotelens-api`.
2. It asks for the secret values (never committed):

   | Key | Value |
   |---|---|
   | `GEMINI_API_KEY` | your Gemini key (same as in `ai/.env`) |
   | `LYZR_API_KEY` | the Lyzr key |
   | `LYZR_AGENT_ID_DRAFT` | `6b1e98802e54a200f8a8d635` |
   | `LYZR_AGENT_ID_EXPLAIN` | `6b1e9954a1408f543b98ab05` |
   | `CORS_ORIGINS` | leave empty for now (filled in step 3) |

3. **Apply**. The first build takes a few minutes. When it is live, note the URL, e.g.
   `https://quotelens-api.onrender.com`, and open `https://quotelens-api.onrender.com/api/health/ai`:
   it should show `"mode":"live"`, `"gemini_configured":true`, `"lyzr_configured":true`.

## 2. Vercel: the web app

1. https://vercel.com/new -> import this repo. Leave **Root Directory** as the repository root
   (`vercel.json` there builds `web/`). Framework preset: Other / auto.
2. **Environment Variables** (Production and Preview):

   | Key | Value |
   |---|---|
   | `VITE_USE_MOCKS` | `false` |
   | `VITE_API_BASE` | the Render URL from step 1, no trailing slash |

3. **Deploy**. Note the site URL, e.g. `https://quotelens.vercel.app`.

These are build-time variables: after changing them, redeploy (Deployments -> ... -> Redeploy).

## 3. Connect them (CORS)

Render -> `quotelens-api` -> **Environment** -> set `CORS_ORIGINS` to the Vercel URL (comma-separate
several, e.g. a custom domain too; no trailing slash) -> **Save, rebuild and deploy**.

Open the Vercel URL and run the demo flow. If the browser console shows a CORS error, the origin in
`CORS_ORIGINS` does not exactly match the address bar (https, no trailing slash).

## Good to know

- **Cold starts.** Render's free plan sleeps after ~15 minutes idle and needs up to a minute to wake.
  The web app pings the API when it opens, but open the site a minute before a demo (or use a paid
  instance) so the first click is fast.
- **Preview deployments** on Vercel get their own URLs; add one to `CORS_ORIGINS` if you need it.
- **Cost exposure.** The API is public: anyone who finds the Render URL can spend Gemini/Lyzr quota.
  Fine for a hackathon demo; rotate the keys afterwards.
- **Offline fallback.** Set `AI_MODE=mock` on Render to demo with no keys at all.
- Auto-deploy is on for `main` on both services.
