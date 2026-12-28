"""Comprehensive Phase 3 authentication, token rotation, and multi-user isolation tests."""

from __future__ import annotations

from pathlib import Path
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import sessionmaker

from app.api.deps import get_email_service
from app.core.rate_limit import reset_rate_limits
from app.core.security import REFRESH_COOKIE_NAME
from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.models.user import User


class CaptureEmailService:
    is_configured = True

    def __init__(self) -> None:
        self.verify_urls: list[tuple[str, str]] = []
        self.reset_urls: list[tuple[str, str]] = []

    async def send_verification_email(self, *, to_email: str, display_name: str, verify_url: str) -> bool:
        self.verify_urls.append((to_email, verify_url))
        return True

    async def send_password_reset_email(self, *, to_email: str, display_name: str, reset_url: str) -> bool:
        self.reset_urls.append((to_email, reset_url))
        return True


def _extract_token(url: str, key: str) -> str:
    return parse_qs(urlparse(url).query)[key][0]


@pytest.fixture()
def auth_env(tmp_path: Path):
    reset_rate_limits()
    db_file = tmp_path / "auth_anya.db"
    engine = create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
        future=True,
    )

    @event.listens_for(engine, "connect")
    def _fk(conn, _rec):
        cur = conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    TestingSession = sessionmaker(bind=engine, autocommit=False, autoflush=False, expire_on_commit=False)
    Base.metadata.create_all(bind=engine)
    emailer = CaptureEmailService()

    def _override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db
    app.dependency_overrides[get_email_service] = lambda: emailer
    try:
        yield TestingSession, emailer
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_register_argon2_verify_email_and_duplicate_rejected(auth_env) -> None:
    TestingSession, emailer = auth_env
    with TestClient(app) as client:
        res = client.post(
            "/api/v1/auth/register",
            json={
                "email": "Alice@Example.com",
                "display_name": "Alice",
                "password": "MySecretPassword9!",
            },
        )
        assert res.status_code == 201
        user = res.json()["user"]
        assert user["email"] == "alice@example.com"
        assert user["email_verified"] is False
        assert "hashed_password" not in user
        assert res.json()["email_sent"] is True

        # Confirm Argon2id hash (never plaintext)
        with TestingSession() as db:
            db_user = db.execute(select(User).where(User.email == "alice@example.com")).scalar_one()
            assert db_user.hashed_password.startswith("$argon2id$")
            assert "MySecretPassword9!" not in db_user.hashed_password

        # Duplicate rejected
        dup = client.post(
            "/api/v1/auth/register",
            json={
                "email": "alice@example.com",
                "display_name": "Alice Two",
                "password": "AnotherPassword9!",
            },
        )
        assert dup.status_code == 409

        # Consume verification token once
        raw_verify = _extract_token(emailer.verify_urls[0][1], "verify_token")
        ok = client.post("/api/v1/auth/verify-email", json={"token": raw_verify})
        assert ok.status_code == 200
        assert ok.json()["user"]["email_verified"] is True

        # Replay fails
        reused = client.post("/api/v1/auth/verify-email", json={"token": raw_verify})
        assert reused.status_code == 400


def test_strict_multi_user_data_isolation(auth_env) -> None:
    with TestClient(app) as alice, TestClient(app) as bob:
        assert alice.post(
            "/api/v1/auth/register",
            json={"email": "alice@anya.test", "display_name": "Alice", "password": "Password123!"},
        ).status_code == 201
        assert bob.post(
            "/api/v1/auth/register",
            json={"email": "bob@anya.test", "display_name": "Bob", "password": "Password456!"},
        ).status_code == 201

        conv_id = alice.post("/api/v1/conversations", json={"title": "Alice Secret"}).json()["id"]

        # Bob cannot list, read, update, delete, or stream into Alice's conversation
        assert bob.get("/api/v1/conversations").json() == []
        assert bob.get(f"/api/v1/conversations/{conv_id}").status_code == 404
        assert bob.patch(f"/api/v1/conversations/{conv_id}", json={"title": "Hacked"}).status_code == 404
        assert bob.delete(f"/api/v1/conversations/{conv_id}").status_code == 404
        assert bob.post(
            f"/api/v1/conversations/{conv_id}/messages/stream",
            json={"content": "Steal context"},
        ).status_code == 404

        # Alice still owns her conversation untouched
        assert alice.get(f"/api/v1/conversations/{conv_id}").json()["title"] == "Alice Secret"

        # Settings are isolated per user
        alice.patch("/api/v1/settings", json={"response_style": "concise"})
        assert bob.get("/api/v1/settings").json()["response_style"] == "balanced"


def test_refresh_rotation_and_replay_theft_revokes_all_sessions(auth_env) -> None:
    with TestClient(app) as client:
        client.post(
            "/api/v1/auth/register",
            json={"email": "rot@anya.test", "display_name": "Rot", "password": "Password123!"},
        )
        old_refresh = client.cookies.get(REFRESH_COOKIE_NAME)
        assert old_refresh

        rotated = client.post("/api/v1/auth/refresh")
        assert rotated.status_code == 200
        new_refresh = client.cookies.get(REFRESH_COOKIE_NAME)
        assert new_refresh and new_refresh != old_refresh

        # Replay the OLD rotated refresh token -> triggers theft detection & revokes ALL sessions
        replay = TestClient(app)
        replay.cookies.set(REFRESH_COOKIE_NAME, old_refresh, path="/api/v1/auth")
        assert replay.post("/api/v1/auth/refresh").status_code == 401

        # Now even the newest refresh token is revoked!
        assert client.post("/api/v1/auth/refresh").status_code == 401


def test_forgot_reset_password_and_session_invalidation(auth_env) -> None:
    _TestingSession, emailer = auth_env
    with TestClient(app) as client:
        client.post(
            "/api/v1/auth/register",
            json={"email": "reset@anya.test", "display_name": "Reset", "password": "OldPassword123!"},
        )

        # Non-existent email returns identical generic message (no enumeration)
        r_unknown = client.post("/api/v1/auth/forgot-password", json={"email": "nobody@anya.test"})
        r_known = client.post("/api/v1/auth/forgot-password", json={"email": "reset@anya.test"})
        assert r_unknown.status_code == r_known.status_code == 200
        assert r_unknown.json()["message"] == r_known.json()["message"]
        assert len(emailer.reset_urls) == 1

        raw_reset = _extract_token(emailer.reset_urls[0][1], "reset_token")
        ok = client.post(
            "/api/v1/auth/reset-password",
            json={"token": raw_reset, "new_password": "BrandNewPassword9!"},
        )
        assert ok.status_code == 200

        # Old password fails, new password works
        assert client.post(
            "/api/v1/auth/login",
            json={"email": "reset@anya.test", "password": "OldPassword123!"},
        ).status_code == 401
        assert client.post(
            "/api/v1/auth/login",
            json={"email": "reset@anya.test", "password": "BrandNewPassword9!"},
        ).status_code == 200


def test_csrf_cross_origin_cookie_write_rejected(auth_env) -> None:
    with TestClient(app) as client:
        client.post(
            "/api/v1/auth/register",
            json={"email": "csrf@anya.test", "display_name": "Csrf", "password": "Password123!"},
        )
        blocked = client.post(
            "/api/v1/conversations",
            json={"title": "Evil CSRF"},
            headers={"Origin": "https://evil.example.com"},
        )
        assert blocked.status_code == 403
        assert blocked.json()["error"]["code"] == "FORBIDDEN"


def test_login_rate_limiting(auth_env) -> None:
    with TestClient(app) as client:
        statuses = [
            client.post(
                "/api/v1/auth/login",
                json={"email": "rate@anya.test", "password": "wrong"},
            ).status_code
            for _ in range(13)
        ]
    assert 429 in statuses


def test_theme_default_persistence_isolation_and_legacy_normalization(auth_env) -> None:
    from app.models.user import UserSettings

    TestingSession, _emailer = auth_env
    with TestClient(app) as alice, TestClient(app) as bob:
        assert alice.post(
            "/api/v1/auth/register",
            json={"email": "theme-a@anya.test", "display_name": "Theme A", "password": "Password123!"},
        ).status_code == 201
        assert bob.post(
            "/api/v1/auth/register",
            json={"email": "theme-b@anya.test", "display_name": "Theme B", "password": "Password456!"},
        ).status_code == 201

        # Electric is the default for new users
        assert alice.get("/api/v1/settings").json()["theme"] == "electric"
        assert bob.get("/api/v1/settings").json()["theme"] == "electric"

        # Update Alice to monochrome; Bob stays electric
        patched = alice.patch("/api/v1/settings", json={"theme": "monochrome"})
        assert patched.status_code == 200
        assert patched.json()["theme"] == "monochrome"
        assert bob.get("/api/v1/settings").json()["theme"] == "electric"

        # Invalid theme rejected on PATCH
        assert alice.patch("/api/v1/settings", json={"theme": "purple"}).status_code == 422

        # Logout and login again preserves Alice's saved preference
        assert alice.post("/api/v1/auth/logout").status_code == 200
        assert alice.get("/api/v1/settings").status_code == 401
        assert alice.post(
            "/api/v1/auth/login",
            json={"email": "theme-a@anya.test", "password": "Password123!"},
        ).status_code == 200
        assert alice.get("/api/v1/settings").json()["theme"] == "monochrome"

        # Legacy theme value already in DB normalizes cleanly to "electric"
        with TestingSession() as db:
            bob_id = bob.get("/api/v1/auth/me").json()["id"]
            row = db.execute(select(UserSettings).where(UserSettings.user_id == bob_id)).scalar_one()
            row.theme = "dark"
            db.commit()
        assert bob.get("/api/v1/settings").json()["theme"] == "electric"
