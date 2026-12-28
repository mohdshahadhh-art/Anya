"""Authentication, session rotation, and one-time action token service."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.exceptions import AppError, ConflictError, UnauthorizedError
from app.core.security import (
    AuthenticatedPrincipal,
    create_access_token,
    generate_opaque_token,
    hash_opaque_token,
    hash_password,
    password_needs_rehash,
    verify_password,
    verify_password_dummy,
)
from app.db.base import utc_now
from app.models.auth import AuthActionToken, RefreshSession
from app.models.user import User, UserSettings


def _as_utc(dt: datetime) -> datetime:
    """Normalize SQLite naive UTC timestamps to timezone-aware UTC."""
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def to_principal(user: User) -> AuthenticatedPrincipal:
    return AuthenticatedPrincipal(user_id=user.id, email=user.email, role=user.role)


def register_user(
    db: Session,
    *,
    email: str,
    display_name: str,
    password: str,
) -> User:
    existing = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
    if existing is not None:
        raise ConflictError("An account with this email already exists.")

    user = User(
        email=email,
        display_name=display_name,
        hashed_password=hash_password(password),
        role="user",
        is_active=True,
        email_verified=False,
    )
    db.add(user)
    db.flush()
    db.add(UserSettings(user_id=user.id))
    db.commit()
    db.refresh(user)
    return user


def authenticate_user(db: Session, *, email: str, password: str) -> User:
    user = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
    if user is None:
        verify_password_dummy(password)
        raise UnauthorizedError("Invalid email or password.")

    if not user.is_active or not verify_password(password, user.hashed_password):
        raise UnauthorizedError("Invalid email or password.")

    if password_needs_rehash(user.hashed_password):
        user.hashed_password = hash_password(password)
        db.commit()
        db.refresh(user)

    return user


def issue_session_tokens(
    db: Session,
    *,
    user: User,
    settings: Settings,
    user_agent: str | None = None,
) -> tuple[str, str]:
    """Create a short-lived JWT access token + persistent hashed refresh session."""
    access_token = create_access_token(to_principal(user), settings)
    raw_refresh = generate_opaque_token()
    session = RefreshSession(
        user_id=user.id,
        token_hash=hash_opaque_token(raw_refresh),
        user_agent=(user_agent or "")[:300] or None,
        expires_at=utc_now() + timedelta(days=settings.refresh_token_expire_days),
    )
    db.add(session)
    db.commit()
    return access_token, raw_refresh


def rotate_refresh_session(
    db: Session,
    *,
    raw_refresh_token: str,
    settings: Settings,
    user_agent: str | None = None,
) -> tuple[User, str, str]:
    """Rotate refresh token atomically; revoke all user sessions on reuse theft attempt."""
    token_hash = hash_opaque_token(raw_refresh_token)
    session = db.execute(
        select(RefreshSession).where(RefreshSession.token_hash == token_hash)
    ).scalar_one_or_none()

    if session is None:
        raise UnauthorizedError("Invalid or expired session.")

    if session.revoked_at is not None:
        # Possible refresh token theft/replay: revoke all active sessions for this account.
        revoke_all_user_sessions(db, user_id=session.user_id)
        raise UnauthorizedError("Session has been revoked. Please sign in again.")

    if _as_utc(session.expires_at) <= utc_now():
        session.revoked_at = utc_now()
        db.commit()
        raise UnauthorizedError("Session expired. Please sign in again.")

    user = db.execute(select(User).where(User.id == session.user_id)).scalar_one_or_none()
    if user is None or not user.is_active:
        session.revoked_at = utc_now()
        db.commit()
        raise UnauthorizedError("Account unavailable.")

    session.revoked_at = utc_now()
    access_token = create_access_token(to_principal(user), settings)
    new_raw_refresh = generate_opaque_token()
    new_session = RefreshSession(
        user_id=user.id,
        token_hash=hash_opaque_token(new_raw_refresh),
        user_agent=(user_agent or "")[:300] or None,
        expires_at=utc_now() + timedelta(days=settings.refresh_token_expire_days),
    )
    db.add(new_session)
    db.commit()
    return user, access_token, new_raw_refresh


def revoke_refresh_session(db: Session, *, raw_refresh_token: str | None) -> None:
    if not raw_refresh_token:
        return
    token_hash = hash_opaque_token(raw_refresh_token)
    session = db.execute(
        select(RefreshSession).where(RefreshSession.token_hash == token_hash)
    ).scalar_one_or_none()
    if session is not None and session.revoked_at is None:
        session.revoked_at = utc_now()
        db.commit()


def revoke_all_user_sessions(db: Session, *, user_id: str) -> None:
    db.execute(
        update(RefreshSession)
        .where(RefreshSession.user_id == user_id, RefreshSession.revoked_at.is_(None))
        .values(revoked_at=utc_now())
    )
    db.commit()


def issue_action_token(
    db: Session,
    *,
    user_id: str,
    purpose: str,
    expire_hours: int,
) -> str:
    """Invalidate prior unused tokens for `purpose`, then store a fresh SHA-256 hash."""
    db.execute(
        update(AuthActionToken)
        .where(
            AuthActionToken.user_id == user_id,
            AuthActionToken.purpose == purpose,
            AuthActionToken.used_at.is_(None),
        )
        .values(used_at=utc_now())
    )
    raw_token = generate_opaque_token()
    db.add(
        AuthActionToken(
            user_id=user_id,
            purpose=purpose,
            token_hash=hash_opaque_token(raw_token),
            expires_at=utc_now() + timedelta(hours=expire_hours),
        )
    )
    db.commit()
    return raw_token


def consume_action_token(db: Session, *, raw_token: str, purpose: str) -> User:
    token_hash = hash_opaque_token(raw_token)
    record = db.execute(
        select(AuthActionToken).where(
            AuthActionToken.token_hash == token_hash,
            AuthActionToken.purpose == purpose,
        )
    ).scalar_one_or_none()

    if record is None or record.used_at is not None or _as_utc(record.expires_at) <= utc_now():
        raise AppError(
            "This link is invalid or has expired.",
            code="INVALID_TOKEN",
            status_code=400,
        )

    user = db.execute(select(User).where(User.id == record.user_id)).scalar_one_or_none()
    if user is None or not user.is_active:
        raise AppError(
            "This account is unavailable.",
            code="INVALID_TOKEN",
            status_code=400,
        )

    record.used_at = utc_now()
    db.commit()
    return user


def mark_email_verified(db: Session, *, user: User) -> User:
    user.email_verified = True
    user.email_verified_at = utc_now()
    db.commit()
    db.refresh(user)
    return user


def update_password_and_revoke_sessions(db: Session, *, user: User, new_password: str) -> None:
    user.hashed_password = hash_password(new_password)
    db.execute(
        update(RefreshSession)
        .where(RefreshSession.user_id == user.id, RefreshSession.revoked_at.is_(None))
        .values(revoked_at=utc_now())
    )
    db.commit()


def update_display_name(db: Session, *, user: User, display_name: str) -> User:
    user.display_name = display_name
    user.updated_at = utc_now()
    db.commit()
    db.refresh(user)
    return user
