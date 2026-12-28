"""Health check endpoint reporting service, database, Gemini, auth, and email status."""

from __future__ import annotations

import logging
from datetime import datetime, timezone

from fastapi import APIRouter

from app.api.deps import AIProviderDep, EmailServiceDep
from app.core.config import get_settings
from app.db.session import check_db_connection
from app.schemas.common import AICapabilities, ComponentStatus, HealthResponse

router = APIRouter(tags=["Health"])
logger = logging.getLogger("anya.health")


@router.get("/health", response_model=HealthResponse, summary="Service health check")
def health_check(provider: AIProviderDep, email_service: EmailServiceDep) -> HealthResponse:
    settings = get_settings()

    try:
        check_db_connection()
        db_status = ComponentStatus(
            status="ok",
            detail="SQLite connected" if settings.is_sqlite else "Database connected",
        )
        overall_status = "ok"
    except Exception:
        logger.exception("Database health check failed")
        db_status = ComponentStatus(status="unavailable", detail="Database connection failed")
        overall_status = "degraded"

    if provider.is_configured:
        ai_status = ComponentStatus(
            status="ok",
            detail=f"Google Gemini configured ({provider.default_model})",
        )
    else:
        ai_status = ComponentStatus(
            status="not_configured",
            detail="Add GEMINI_API_KEY to .env and restart backend to enable live AI responses",
        )

    if settings.secret_key and len(settings.secret_key.strip()) >= 32:
        auth_status = ComponentStatus(
            status="ok",
            detail="Argon2id + HttpOnly JWT & rotated refresh sessions active",
        )
    else:
        auth_status = ComponentStatus(
            status="unavailable",
            detail="SECRET_KEY missing or shorter than 32 characters",
        )
        overall_status = "degraded"

    email_status = (
        ComponentStatus(status="ok", detail="Resend API configured")
        if email_service.is_configured
        else ComponentStatus(status="not_configured", detail="Add RESEND_API_KEY for email verification/reset")
    )

    return HealthResponse(
        status=overall_status,
        service=settings.app_name,
        tagline=settings.app_tagline,
        version=settings.app_version,
        phase=settings.phase,
        environment=settings.environment,
        timestamp=datetime.now(timezone.utc),
        ai=AICapabilities(
            provider=provider.provider_name,
            configured=provider.is_configured,
            default_model=provider.default_model,
            allowed_models=provider.allowed_models,
        ),
        components={
            "api": ComponentStatus(status="ok", detail="FastAPI operational"),
            "database": db_status,
            "ai_provider": ai_status,
            "authentication": auth_status,
            "email_provider": email_status,
        },
    )
