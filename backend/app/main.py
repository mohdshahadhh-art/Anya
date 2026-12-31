"""ANYA FastAPI application entrypoint."""

from __future__ import annotations

import logging
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint

from app.api.v1.router import api_v1_router
from app.core.config import get_settings
from app.core.exceptions import register_exception_handlers
from app.core.logging import configure_logging
from app.db.session import init_db

logger = logging.getLogger("anya.app")


class RequestContextMiddleware(BaseHTTPMiddleware):
    """Attach a unique X-Request-ID and baseline security headers to responses."""

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        request_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex
        request.state.request_id = request_id
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        return response


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    configure_logging(settings.log_level)
    logger.info("Starting %s v%s (%s)", settings.app_name, settings.app_version, settings.environment)
    settings.require_secret_key()
    if not settings.ai_configured:
        logger.warning(
            "GEMINI_API_KEY is not configured. Live AI streaming will return AI_NOT_CONFIGURED until set."
        )
    if not settings.email_configured:
        logger.warning(
            "RESEND_API_KEY is not configured. Verification/reset emails will not be delivered."
        )
    init_db()
    logger.info("Database schema verified.")
    yield
    logger.info("Shutting down %s.", settings.app_name)


def create_app() -> FastAPI:
    settings = get_settings()

    application = FastAPI(
        title=f"{settings.app_name} API",
        description=f"{settings.app_tagline} — {settings.phase}",
        version=settings.app_version,
        docs_url="/docs" if settings.debug else None,
        redoc_url="/redoc" if settings.debug else None,
        lifespan=lifespan,
    )

    # Centralized error handlers
    register_exception_handlers(application)

    # Request correlation ID & baseline security headers
    application.add_middleware(RequestContextMiddleware)

    # CORS strictly restricted to configured origins (plus exact Vercel deployment hosts)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_cookie_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
    )

    application.include_router(api_v1_router, prefix=settings.api_v1_prefix)

    @application.get("/", tags=["Root"], include_in_schema=False)
    def root() -> dict[str, str]:
        return {
            "service": settings.app_name,
            "tagline": settings.app_tagline,
            "version": settings.app_version,
            "phase": settings.phase,
            "health": f"{settings.api_v1_prefix}/health",
        }

    return application


app = create_app()
