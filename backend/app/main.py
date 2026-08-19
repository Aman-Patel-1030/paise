"""FastAPI application wiring.

Routes live in app/api, business rules in app/services, SQL in
app/repositories. This file only assembles them and owns cross-cutting
concerns: CORS, error shape, lifespan.
"""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware

from app.api import rewards, transactions
from app.config import get_settings
from app.db import close_pool, get_pool
from app.services.errors import DomainError

logger = logging.getLogger("paise")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Open the pool at boot so the first request does not pay connection setup.
    get_pool()
    yield
    close_pool()


def create_app() -> FastAPI:
    settings = get_settings()

    app = FastAPI(
        title="Paise API",
        version="1.0.0",
        description=(
            "Transactions, spend analytics and reward coins.\n\n"
            "Filtering, sorting and pagination are all server-side: the client "
            "never receives the full 10,000-row dataset."
        ),
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(DomainError)
    async def domain_error_handler(_: Request, exc: DomainError) -> JSONResponse:
        """One envelope for every business-rule rejection, so the UI branches
        on a stable `code` rather than pattern-matching on prose."""
        return JSONResponse(
            status_code=exc.status_code,
            content={"code": exc.code, "message": exc.message, "detail": exc.detail},
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
        return JSONResponse(
            status_code=422,
            content={
                "code": "validation_error",
                "message": "Some of those values were not valid.",
                "detail": {"errors": exc.errors()},
            },
        )

    app.include_router(transactions.router)
    app.include_router(rewards.router)

    @app.get("/health", tags=["meta"], summary="Liveness and database check")
    def health() -> dict:
        try:
            with get_pool().connection() as conn, conn.cursor() as cur:
                cur.execute("SELECT 1 AS ok")
                cur.fetchone()
            return {"status": "ok", "database": "up"}
        except Exception as exc:  # pragma: no cover - only on a broken deploy
            logger.exception("health check failed")
            return {"status": "degraded", "database": "down", "error": str(exc)}

    return app


app = create_app()
