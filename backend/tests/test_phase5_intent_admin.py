"""Tests for Phase 5 ML intent classification and role-protected Admin analytics."""

from __future__ import annotations

from collections.abc import AsyncIterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import sessionmaker

from app.api.deps import get_ai_provider, get_email_service
from app.api.v1 import messages as messages_router
from app.core.rate_limit import reset_rate_limits
from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.models.user import User
from app.services.ai_provider import ProviderMessage, ProviderModelNotAllowedError, StreamChunk
from app.services.gemini_provider import _clean_transcript
from app.services.intent_service import classify_intent


class StubEmailService:
    is_configured = True

    async def send_verification_email(self, **_kwargs) -> bool:
        return True

    async def send_password_reset_email(self, **_kwargs) -> bool:
        return True


class StubProvider:
    provider_name = "google-gemini"
    is_configured = True
    default_model = "gemini-3.5-flash-lite"
    allowed_models = ["gemini-3.5-flash-lite", "gemini-3.5-flash"]

    def validate_model(self, model: str | None) -> str:
        candidate = model or self.default_model
        if candidate not in self.allowed_models:
            raise ProviderModelNotAllowedError(candidate)
        return candidate

    async def stream_response(
        self,
        messages: list[ProviderMessage],
        *,
        model: str | None = None,
        system_instruction: str | None = None,
    ) -> AsyncIterator[StreamChunk]:
        yield StreamChunk(text="Intent test reply.")
        yield StreamChunk(prompt_tokens=20, completion_tokens=4)

    async def transcribe_audio(
        self,
        *,
        data: bytes,
        mime_type: str,
        model: str | None = None,
    ) -> str:
        return "Hello from voice test"


@pytest.fixture()
def admin_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    reset_rate_limits()
    db_file = tmp_path / "phase5_anya.db"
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

    def _override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    monkeypatch.setattr(messages_router, "SessionLocal", TestingSession)
    app.dependency_overrides[get_db] = _override_get_db
    app.dependency_overrides[get_ai_provider] = lambda: StubProvider()
    app.dependency_overrides[get_email_service] = lambda: StubEmailService()
    try:
        yield TestingSession
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_ml_intent_classifier_categories_and_context_boosts() -> None:
    assert classify_intent("Debug this Python FastAPI error stack trace").intent == "code_help"
    assert classify_intent("Explain how OAuth2 refresh token rotation works").intent == "explanation"
    assert classify_intent("Draft a concise email update for my client").intent == "writing_editing"
    assert classify_intent("Design a scalable backend architecture roadmap").intent == "planning_architecture"
    assert classify_intent("Hello ANYA, good morning!").intent == "greeting_chitchat"

    # Attachment context boosts
    assert classify_intent("Tell me about this", has_images=True).intent == "image_analysis"
    assert classify_intent("What does this say?", has_documents=True).intent == "document_qa"

    pred = classify_intent("Write a SQL query joining two tables")
    assert 0.0 < pred.confidence <= 1.0
    assert abs(sum(pred.probabilities.values()) - 1.0) < 0.02


def test_admin_rbac_analytics_and_self_lockout_protection(admin_env) -> None:
    TestingSession = admin_env
    with TestClient(app) as admin, TestClient(app) as member:
        # Unauthenticated blocked
        assert admin.get("/api/v1/admin/overview").status_code == 401

        # Self-promotion via registration payload rejected (extra='forbid')
        spoof = member.post(
            "/api/v1/auth/register",
            json={
                "email": "spoof@anya.test",
                "display_name": "Spoof",
                "password": "Password123!",
                "role": "admin",
            },
        )
        assert spoof.status_code == 422

        # Register normal user + admin user (promoted strictly via DB)
        assert member.post(
            "/api/v1/auth/register",
            json={"email": "member@anya.test", "display_name": "Member", "password": "Password123!"},
        ).status_code == 201
        admin_reg = admin.post(
            "/api/v1/auth/register",
            json={"email": "admin@anya.test", "display_name": "Admin", "password": "Password456!"},
        )
        assert admin_reg.status_code == 201
        admin_id = admin_reg.json()["user"]["id"]

        with TestingSession() as db:
            row = db.execute(select(User).where(User.id == admin_id)).scalar_one()
            row.role = "admin"
            db.commit()

        # Normal user strictly receives 403 on all admin routes
        assert member.get("/api/v1/admin/overview").status_code == 403
        assert member.get("/api/v1/admin/users").status_code == 403

        # Member classifies prompt and sends a message -> intent_label persisted in DB
        cls_res = member.post("/api/v1/intents/classify", json={"text": "Write a Python pytest fixture"})
        assert cls_res.status_code == 200
        assert cls_res.json()["intent"] == "code_help"

        conv_id = member.post("/api/v1/conversations", json={"title": "Code Chat"}).json()["id"]
        stream = member.post(
            f"/api/v1/conversations/{conv_id}/messages/stream",
            json={"content": "Debug this TypeScript async react error"},
        )
        assert stream.status_code == 200
        detail = member.get(f"/api/v1/conversations/{conv_id}").json()
        assert detail["messages"][0]["intent_label"] == "code_help"

        # Admin reads real analytics
        ov = admin.get("/api/v1/admin/overview")
        assert ov.status_code == 200
        data = ov.json()
        assert data["totals"]["users"] == 2
        assert data["totals"]["conversations"] == 1
        assert data["totals"]["messages"] == 2
        assert data["totals"]["total_prompt_tokens"] == 20
        assert data["totals"]["total_completion_tokens"] == 4
        assert len(data["daily_activity"]) == 14
        assert data["intent_distribution"][0]["label"] == "code_help"
        assert data["model_usage"][0]["label"] == "gemini-3.5-flash-lite"

        # Self-lockout prevented
        assert admin.patch(f"/api/v1/admin/users/{admin_id}", json={"is_active": False}).status_code == 400
        assert admin.patch(f"/api/v1/admin/users/{admin_id}", json={"role": "user"}).status_code == 400

        # Disabling member immediately revokes their access
        users_list = admin.get("/api/v1/admin/users").json()
        member_row = next(u for u in users_list if u["email"] == "member@anya.test")
        assert member_row["conversation_count"] == 1
        assert member_row["message_count"] == 2

        disable = admin.patch(f"/api/v1/admin/users/{member_row['id']}", json={"is_active": False})
        assert disable.status_code == 200
        assert disable.json()["is_active"] is False
        assert member.get("/api/v1/conversations").status_code == 401


def test_voice_transcribe_endpoint(admin_env) -> None:
    with TestClient(app) as client:
        assert client.post(
            "/api/v1/voice/transcribe",
            files={"file": ("voice.webm", b"\x1aE\xdf\xa3test", "audio/webm")},
        ).status_code == 401

        client.post(
            "/api/v1/auth/register",
            json={"email": "voice@anya.test", "display_name": "Voice", "password": "Password123!"},
        )
        bad = client.post(
            "/api/v1/voice/transcribe",
            files={"file": ("bad.txt", b"hello", "text/plain")},
        )
        assert bad.status_code == 400

        ok = client.post(
            "/api/v1/voice/transcribe",
            files={"file": ("voice.webm", b"\x1aE\xdf\xa3audio-bytes", "audio/webm")},
        )
        assert ok.status_code == 200
        assert ok.json()["text"] == "Hello from voice test"

    assert _clean_transcript("<noise>") == ""
    assert _clean_transcript("[silence]") == ""
    assert _clean_transcript("Hello <noise> world") == "Hello world"
