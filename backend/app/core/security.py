"""Production authentication primitives: Argon2id hashing, HS256 JWT, opaque tokens."""

from __future__ import annotations

import hashlib
import secrets
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher as Argon2Hasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from app.core.config import Settings
from app.core.exceptions import UnauthorizedError

ACCESS_COOKIE_NAME = "anya_access"
REFRESH_COOKIE_NAME = "anya_refresh"
REFRESH_COOKIE_PATH = "/api/v1/auth"
JWT_ALGORITHM = "HS256"

_hasher = Argon2Hasher()
# Precomputed dummy hash used during login for unknown emails to reduce timing leaks.
_DUMMY_HASH = _hasher.hash("dummy-timing-equalizer-never-matches")


@dataclass(frozen=True, slots=True)
class AuthenticatedPrincipal:
    """Verified identity extracted from a validated JWT access token."""

    user_id: str
    email: str
    role: str


def hash_password(raw_password: str) -> str:
    """Hash a raw password with Argon2id (salted, memory-hard)."""
    return _hasher.hash(raw_password)


def verify_password(raw_password: str, password_hash: str) -> bool:
    """Verify a raw password against an Argon2id hash safely."""
    if not password_hash or password_hash.startswith("!"):
        return False
    try:
        return _hasher.verify(password_hash, raw_password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def verify_password_dummy(raw_password: str) -> None:
    """Burn equivalent Argon2id time when an email does not exist."""
    try:
        _hasher.verify(_DUMMY_HASH, raw_password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        pass


def password_needs_rehash(password_hash: str) -> bool:
    try:
        return _hasher.check_needs_rehash(password_hash)
    except InvalidHashError:
        return True


def generate_opaque_token() -> str:
    """Generate a 256-bit+ CSPRNG opaque token for refresh/verify/reset flows."""
    return secrets.token_urlsafe(48)


def hash_opaque_token(raw_token: str) -> str:
    """Hash an opaque token with SHA-256 before storing in the database."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def create_access_token(principal: AuthenticatedPrincipal, settings: Settings) -> str:
    """Issue a short-lived signed JWT access token."""
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(minutes=settings.access_token_expire_minutes)
    payload = {
        "sub": principal.user_id,
        "email": principal.email,
        "role": principal.role,
        "typ": "access",
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
        "jti": uuid.uuid4().hex,
    }
    return jwt.encode(payload, settings.require_secret_key(), algorithm=JWT_ALGORITHM)


def verify_access_token(token: str, settings: Settings) -> AuthenticatedPrincipal:
    """Validate signature, expiry, and token type; return verified principal."""
    try:
        payload = jwt.decode(
            token,
            settings.require_secret_key(),
            algorithms=[JWT_ALGORITHM],
            options={"require": ["sub", "exp", "iat", "typ"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise UnauthorizedError("Session expired. Please refresh or sign in again.") from exc
    except jwt.InvalidTokenError as exc:
        raise UnauthorizedError("Invalid authentication credential.") from exc

    if payload.get("typ") != "access":
        raise UnauthorizedError("Invalid token type.")

    user_id = payload.get("sub")
    email = payload.get("email")
    role = payload.get("role", "user")
    if not isinstance(user_id, str) or not user_id or not isinstance(email, str):
        raise UnauthorizedError("Malformed authentication token.")

    return AuthenticatedPrincipal(user_id=user_id, email=email, role=str(role))
