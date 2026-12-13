"""FastAPI router for the AI layer, and a standalone `dev_app` (port 8002).

Endpoints (contract section 4):
  POST /api/extract       multipart: files[] (or files), pasted_text, hint_languages
  POST /api/parse-reply   ParseReplyRequest -> ParseReplyResponse
  POST /api/draft         DraftRequest -> DraftResponse
  POST /api/explain       ExplainRequest -> ExplainResponse
  GET  /api/health/ai
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.datastructures import UploadFile
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.formparsers import MultiPartException

from quotelens_ai.config import get_settings
from quotelens_ai.drafting.service import draft
from quotelens_ai.errors import AIError, ContractErrorRoute, error_response
from quotelens_ai.explain import explain
from quotelens_ai.extraction.extract import extract
from quotelens_ai.extraction.sources import MAX_FILE_BYTES, SourceRegistry
from quotelens_ai.models import (
    ApiError,
    DraftRequest,
    DraftResponse,
    ExplainRequest,
    ExplainResponse,
    ExtractedBatch,
    ParseReplyRequest,
    ParseReplyResponse,
)
from quotelens_ai.reply_parser import parse_reply

AI_VERSION = "0.1.0"
MAX_FILES = 12
MAX_TEXT_FIELD_BYTES = 1024 * 1024

router = APIRouter(route_class=ContractErrorRoute)

_ERRORS: dict[int | str, dict[str, Any]] = {
    422: {"model": ApiError, "description": "Invalid request"},
    500: {"model": ApiError, "description": "Unexpected error"},
}

_EXTRACT_BODY = {
    "requestBody": {
        "required": True,
        "content": {
            "multipart/form-data": {
                "schema": {
                    "type": "object",
                    "properties": {
                        "files[]": {
                            "type": "array",
                            "items": {"type": "string", "format": "binary"},
                            "description": "Images, PDFs, audio or text (10 MB each). 'files' also works.",
                        },
                        "pasted_text": {
                            "type": "string",
                            "description": "Pasted WhatsApp messages, split by blank lines or sender labels.",
                        },
                        "hint_languages": {"type": "string", "description": "Comma-separated: en,hi,kn"},
                    },
                }
            }
        },
    }
}


@router.get("/api/health/ai")
def health_ai() -> dict[str, Any]:
    s = get_settings()
    return {
        "status": "ok",
        "service": "ai",
        "version": AI_VERSION,
        "mode": s.ai_mode,
        "draft_provider": s.draft_provider,
        "gemini_configured": s.gemini_configured,
        "lyzr_configured": s.lyzr_configured,
    }


@router.post(
    "/api/extract",
    response_model=ExtractedBatch,
    openapi_extra=_EXTRACT_BODY,
    responses={
        **_ERRORS,
        413: {"model": ApiError, "description": "File too large"},
        415: {"model": ApiError, "description": "Unsupported file type"},
        502: {"model": ApiError, "description": "Extraction failed"},
    },
)
async def extract_endpoint(request: Request) -> ExtractedBatch:
    ctype = request.headers.get("content-type", "").lower()
    if not ctype.startswith(("multipart/form-data", "application/x-www-form-urlencoded")):
        raise AIError(415, "unsupported_media_type", "Send the quotes as multipart/form-data.")
    try:
        form = await request.form(max_files=MAX_FILES, max_fields=50, max_part_size=MAX_TEXT_FIELD_BYTES)
    except MultiPartException as exc:
        raise AIError(413 if "exceeded" in str(exc) else 422, "invalid_upload", str(exc)) from None

    registry = SourceRegistry()
    try:
        for value in form.getlist("pasted_text"):
            if isinstance(value, str) and value.strip():
                registry.add_pasted_text(value)
        for item in [*form.getlist("files[]"), *form.getlist("files")]:
            if not isinstance(item, UploadFile):
                continue
            data = await item.read(MAX_FILE_BYTES + 1)
            registry.add_file(item.filename or "upload", item.content_type, data)
        hints: list[str] = []
        for value in form.getlist("hint_languages"):
            if isinstance(value, str):
                hints += [h.strip() for h in value.split(",") if h.strip() in ("en", "hi", "kn")]
    finally:
        await form.close()
    return await run_in_threadpool(extract, registry, hints, get_settings())


@router.post("/api/parse-reply", response_model=ParseReplyResponse, responses=_ERRORS)
def parse_reply_endpoint(req: ParseReplyRequest) -> ParseReplyResponse:
    return parse_reply(req, get_settings())


@router.post("/api/draft", response_model=DraftResponse, responses=_ERRORS)
def draft_endpoint(req: DraftRequest) -> DraftResponse:
    return draft(req, get_settings())


@router.post("/api/explain", response_model=ExplainResponse, responses=_ERRORS)
def explain_endpoint(req: ExplainRequest) -> ExplainResponse:
    return explain(req, get_settings())


def create_dev_app() -> FastAPI:
    """Standalone app for the AI layer: uvicorn quotelens_ai.api:dev_app --port 8002"""
    app = FastAPI(title="QuoteLens AI", version=AI_VERSION)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(StarletteHTTPException)
    async def http_error(_request: Request, exc: StarletteHTTPException) -> JSONResponse:
        return error_response(exc.status_code, "http_error", str(exc.detail))

    app.include_router(router)
    return app


dev_app = create_dev_app()
