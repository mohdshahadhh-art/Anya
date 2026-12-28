"""Shared FastAPI dependencies with strict authentication enforcement."""

from __future__ import annotations

from functools import lru_cache
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import ForbiddenError, UnauthorizedError
from app.core.security import (
    ACCESS_COOKIE_NAME,
    AuthenticatedPrincipal,
    verify_access_token,
)
from app.db.session import get_db
from app.models.user import User
from app.services.ai_provider import AIProvider
from app.services.email_service import EmailService, ResendEmailService
from app.services.gemini_provider import GeminiProvider

DBSessionDep = Annotated[Session, Depends(get_db)]
_UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


def _verify_cookie_csrf_origin(request: Request) -> None:
    """Reject cross-site state-changing requests authenticating via cookies."""
    if request.method not in _UNSAFE_METHODS:
        return
    origin = request.headers.get("Origin")
    if not origin:
        return
    settings = get_settings()
    normalized = origin.strip().rstrip("/")
    allowed = {o.rstrip("/") for o in settings.cors_origins}
    allowed.add(settings.frontend_url.rstrip("/"))
    if normalized not in allowed:
        raise ForbiddenError("Cross-origin request rejected.")


def get_current_user(request: Request, db: DBSessionDep) -> AuthenticatedPrincipal:
    """Strictly verify access credential (HttpOnly cookie or Bearer header).

    Security invariants:
    - Never trust client-provided `user_id` fields, headers, or query params.
    - No unauthenticated local-dev bypass exists.
    - Confirm the backing user row still exists and is active.
    """
    settings = get_settings()
    token: str | None = None
    from_cookie = False

    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.lower().startswith("bearer "):
        token = auth_header[7:].strip()
    elif cookie_token := request.cookies.get(ACCESS_COOKIE_NAME):
        token = cookie_token.strip()
        from_cookie = True

    if not token:
        raise UnauthorizedError("Authentication required. Please sign in.")

    if from_cookie:
        _verify_cookie_csrf_origin(request)

    principal = verify_access_token(token, settings)

    # Confirm account is still active in DB
    user = db.execute(select(User).where(User.id == principal.user_id)).scalar_one_or_none()
    if user is None or not user.is_active:
        raise UnauthorizedError("Account is unavailable or disabled.")

    return AuthenticatedPrincipal(user_id=user.id, email=user.email, role=user.role)


CurrentUserDep = Annotated[AuthenticatedPrincipal, Depends(get_current_user)]


def require_admin_user(current_user: CurrentUserDep) -> AuthenticatedPrincipal:
    """Strictly enforce admin role server-side (never trust client UI checks)."""
    if current_user.role != "admin":
        raise ForbiddenError("Administrator privileges required.")
    return current_user


AdminUserDep = Annotated[AuthenticatedPrincipal, Depends(require_admin_user)]


@lru_cache(maxsize=1)
def _build_default_ai_provider() -> GeminiProvider:
    return GeminiProvider(get_settings())


def get_ai_provider() -> AIProvider:
    """Dependency returning the configured AI provider (overridable in tests)."""
    return _build_default_ai_provider()


AIProviderDep = Annotated[AIProvider, Depends(get_ai_provider)]


@lru_cache(maxsize=1)
def _build_default_email_service() -> ResendEmailService:
    return ResendEmailService(get_settings())


def get_email_service() -> EmailService:
    """Dependency returning the transactional email service (overridable in tests)."""
    return _build_default_email_service()


EmailServiceDep = Annotated[EmailService, Depends(get_email_service)]
