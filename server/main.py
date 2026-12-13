"""QuoteLens integration shim: one FastAPI app on :8000 serving the engine and the AI layer.

Written as specified in the team's setup guide. Each package stays standalone; this file only
mounts their routers.

    pip install -e engine -e ai fastapi uvicorn
    uvicorn server.main:app --port 8000        # from the repository root
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from quotelens_ai import router as ai_router
from quotelens_engine import router as engine_router

app = FastAPI(title="QuoteLens")
app.add_middleware(
    CORSMiddleware,
    # Vite dev server and `vite preview`
    allow_origins=["http://localhost:5173", "http://localhost:4173"],
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(engine_router)
app.include_router(ai_router)
