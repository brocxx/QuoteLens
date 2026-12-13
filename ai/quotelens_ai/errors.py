"""Contract-shaped errors (`ApiError`) and a route class that guarantees that shape.

The integration shim (`server/main.py`) only calls `include_router`, so app-level exception
handlers from this package would not be installed there. `ContractErrorRoute` converts errors
inside each route instead, so every endpoint answers with `{"error": {...}}` in any host app.
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Coroutine
from typing import Any

from fastapi import Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute

from quotelens_ai.models import ApiError, ApiErrorDetail

logger = logging.getLogger("quotelens_ai")


class AIError(Exception):
    """An error that maps to a contract `ApiError` response."""

    def __init__(self, status_code: int, code: str, message: str, details: Any | None = None) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.details = details


def error_response(status_code: int, code: str, message: str, details: Any | None = None) -> JSONResponse:
    body = ApiError(error=ApiErrorDetail(code=code, message=message, details=details))
    return JSONResponse(status_code=status_code, content=body.model_dump(mode="json"))


def _safe_validation_details(exc: RequestValidationError) -> list[dict[str, Any]]:
    """Location, type and message only. Never echo the submitted input back."""
    out: list[dict[str, Any]] = []
    for err in exc.errors():
        out.append(
            {"loc": [str(p) for p in err.get("loc", ())], "type": err.get("type"), "msg": err.get("msg")}
        )
    return out


class ContractErrorRoute(APIRoute):
    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        original = super().get_route_handler()

        async def handler(request: Request) -> Response:
            try:
                return await original(request)
            except AIError as exc:
                return error_response(exc.status_code, exc.code, exc.message, exc.details)
            except RequestValidationError as exc:
                return error_response(
                    422,
                    "invalid_request",
                    "The request does not match the contract.",
                    _safe_validation_details(exc),
                )
            except Exception:
                logger.exception("Unhandled error in %s", request.url.path)
                return error_response(500, "internal_error", "Unexpected error in the AI layer.")

        return handler
