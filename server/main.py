"""QuoteLens integration shim: one FastAPI app serving the engine and the AI layer.

Written as specified in the team's setup guide. Each package stays standalone; this file only
mounts their routers.

Local:
    pip install -e engine -e ai fastapi uvicorn
    uvicorn server.main:app --port 8000        # from the repository root

Render (see render.yaml / DEPLOY.md):
    uvicorn server.main:app --host 0.0.0.0 --port $PORT

CORS_ORIGINS: comma-separated browser origins allowed to call the API, e.g.
"https://quotelens.vercel.app". The local Vite dev and preview servers are always allowed.
"""

import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from quotelens_ai import router as ai_router
from quotelens_engine import router as engine_router

LOCAL_ORIGINS = ["http://localhost:5173", "http://localhost:4173"]


def allowed_origins() -> list[str]:
    extra = [o.strip().rstrip("/") for o in os.environ.get("CORS_ORIGINS", "").split(",")]
    return LOCAL_ORIGINS + [o for o in extra if o and o not in LOCAL_ORIGINS]


app = FastAPI(title="QuoteLens")
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins(),
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(engine_router)
app.include_router(ai_router)
