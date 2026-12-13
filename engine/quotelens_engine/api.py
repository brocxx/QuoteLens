"""FastAPI router and standalone dev_app for QuoteLens Decision Engine."""

from __future__ import annotations

from fastapi import APIRouter, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from quotelens_engine.engine import analyze
from quotelens_engine.models import AnalyzeRequest, AnalyzeResult, ApiError, ApiErrorDetail

ENGINE_VERSION = "0.1.0"

router = APIRouter()


@router.get("/api/health/engine")
def health_engine() -> dict[str, str]:
    """Health check for the deterministic engine."""
    return {"status": "ok", "service": "engine", "version": ENGINE_VERSION}


@router.post(
    "/api/analyze",
    response_model=AnalyzeResult,
    responses={
        422: {"model": ApiError, "description": "Invalid request payload"},
        500: {"model": ApiError, "description": "Internal engine error"},
    },
)
def analyze_endpoint(req: AnalyzeRequest) -> AnalyzeResult | JSONResponse:
    """Run deterministic landed-cost and interval-regret analysis."""
    try:
        return analyze(req)
    except Exception:
        err = ApiError(
            error=ApiErrorDetail(
                code="engine_error",
                message="Unexpected error during engine analysis.",
            )
        )
        return JSONResponse(status_code=500, content=err.model_dump(mode="json"))


def create_dev_app() -> FastAPI:
    """Create standalone FastAPI app for local engine development."""
    app = FastAPI(title="QuoteLens Engine", version=ENGINE_VERSION)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        err = ApiError(
            error=ApiErrorDetail(
                code="invalid_request",
                message="Invalid analysis request.",
                details=exc.errors(),
            )
        )
        return JSONResponse(status_code=422, content=err.model_dump(mode="json"))

    @app.exception_handler(Exception)
    async def generic_exception_handler(_request: Request, _exc: Exception) -> JSONResponse:
        err = ApiError(
            error=ApiErrorDetail(
                code="engine_error",
                message="Unexpected internal engine error.",
            )
        )
        return JSONResponse(status_code=500, content=err.model_dump(mode="json"))

    app.include_router(router)
    return app


dev_app = create_dev_app()
