"""Tests for Phase 2 persistent CRUD, settings sync, and SSE streaming (authenticated)."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.api.deps import get_ai_provider, get_email_service
from app.api.v1 import messages as messages_router
from app.core.rate_limit import reset_rate_limits
from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.services.ai_provider import (
    ProviderMessage,
    ProviderModelNotAllowedError,
    ProviderNotConfiguredError,
    StreamChunk,
)


def _parse_sse(raw: str) -> list[tuple[str, dict[str, Any]]]:
    events: list[tuple[str, dict[str, Any]]] = []
    for frame in raw.split("\n\n"):
        if not frame.strip():
            continue
        event_name = "message"
        data_lines: list[str] = []
        for line in frame.splitlines():
            if line.startswith("event:"):
                event_name = line[6:].strip()
            elif line.startswith("data:"):
                data_lines.append(line[5:].strip())
        if data_lines:
            events.append((event_name, json.loads("\n".join(data_lines))))
    return events


class StubEmailService:
    is_configured = True

    async def send_verification_email(self, **_kwargs) -> bool:
        return True

    async def send_password_reset_email(self, **_kwargs) -> bool:
        return True


class StubStreamingProvider:
    """Deterministic test double implementing AIProvider for SSE unit tests."""

    def __init__(self, *, configured: bool = True, chunks: list[str] | None = None) -> None:
        self._configured = configured
        self._chunks = chunks or ["Hello ", "from ", "ANYA."]
        self.received_histories: list[list[ProviderMessage]] = []
        self.received_system_instructions: list[str | None] = []

    @property
    def provider_name(self) -> str:
        return "google-gemini"

    @property
    def is_configured(self) -> bool:
        return self._configured

    @property
    def default_model(self) -> str:
        return "gemini-3.5-flash-lite"

    @property
    def allowed_models(self) -> list[str]:
        return ["gemini-3.5-flash-lite", "gemini-3.5-flash"]

    def validate_model(self, model: str | None) -> str:
        selected = model or self.default_model
        if selected not in self.allowed_models:
            raise ProviderModelNotAllowedError(selected)
        return selected

    async def stream_response(
        self,
        messages: list[ProviderMessage],
        *,
        model: str | None = None,
        system_instruction: str | None = None,
    ) -> AsyncIterator[StreamChunk]:
        self.validate_model(model)
        if not self._configured:
            raise ProviderNotConfiguredError()
        self.received_histories.append(list(messages))
        self.received_system_instructions.append(system_instruction)
        for chunk in self._chunks:
            yield StreamChunk(text=chunk)
        yield StreamChunk(prompt_tokens=12, completion_tokens=5)


@pytest.fixture()
def isolated_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    reset_rate_limits()
    db_file = tmp_path / "test_anya.db"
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
    app.dependency_overrides[get_email_service] = lambda: StubEmailService()
    try:
        with TestClient(app) as client:
            reg = client.post(
                "/api/v1/auth/register",
                json={
                    "email": "tester@anya.dev",
                    "display_name": "Tester",
                    "password": "StrongPassword123!",
                },
            )
            assert reg.status_code == 201
            yield client
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_conversation_crud_and_client_user_id_rejected(isolated_client: TestClient) -> None:
    bad = isolated_client.post(
        "/api/v1/conversations",
        json={"title": "Spoof attempt", "user_id": "other-user"},
    )
    assert bad.status_code == 422

    bad_model = isolated_client.post(
        "/api/v1/conversations",
        json={"title": "Bad model", "model_name": "nonexistent-model"},
    )
    assert bad_model.status_code == 400
    assert bad_model.json()["error"]["code"] == "MODEL_NOT_ALLOWED"

    created = isolated_client.post("/api/v1/conversations", json={"title": "Design Review"})
    assert created.status_code == 201
    conv_id = created.json()["id"]

    patched = isolated_client.patch(
        f"/api/v1/conversations/{conv_id}",
        json={"title": "Pinned Design Review", "is_pinned": True},
    )
    assert patched.status_code == 200
    assert patched.json()["is_pinned"] is True
    assert patched.json()["title"] == "Pinned Design Review"

    found = isolated_client.get("/api/v1/conversations", params={"q": "Pinned"})
    assert len(found.json()) == 1
    assert found.json()[0]["id"] == conv_id

    deleted = isolated_client.delete(f"/api/v1/conversations/{conv_id}")
    assert deleted.status_code == 204
    missing = isolated_client.get(f"/api/v1/conversations/{conv_id}")
    assert missing.status_code == 404


def test_settings_persistence_and_system_instruction_passed(isolated_client: TestClient) -> None:
    stub = StubStreamingProvider(configured=True, chunks=["OK"])
    app.dependency_overrides[get_ai_provider] = lambda: stub

    res = isolated_client.patch(
        "/api/v1/settings",
        json={
            "response_style": "concise",
            "font_size": "large",
            "system_instructions": "Always mention FastAPI best practices.",
        },
    )
    assert res.status_code == 200
    assert res.json()["response_style"] == "concise"
    assert res.json()["font_size"] == "large"

    conv_id = isolated_client.post("/api/v1/conversations", json={"title": "New Chat"}).json()["id"]
    stream = isolated_client.post(
        f"/api/v1/conversations/{conv_id}/messages/stream",
        json={"content": "Hi ANYA"},
    )
    assert stream.status_code == 200
    assert "concise" in (stub.received_system_instructions[0] or "").lower()
    assert "Always mention FastAPI best practices." in (stub.received_system_instructions[0] or "")


def test_sse_stream_multi_turn_and_regenerate_and_stop(isolated_client: TestClient) -> None:
    stub = StubStreamingProvider(configured=True, chunks=["Part 1 ", "Part 2."])
    app.dependency_overrides[get_ai_provider] = lambda: stub

    conv_id = isolated_client.post("/api/v1/conversations", json={"title": "New Chat"}).json()["id"]

    r1 = isolated_client.post(
        f"/api/v1/conversations/{conv_id}/messages/stream",
        json={"content": "Explain SSE in one sentence"},
    )
    assert r1.status_code == 200
    events1 = _parse_sse(r1.text)
    assert events1[0][0] == "start"
    assert events1[0][1]["conversation_title"] == "Explain SSE in one sentence"
    assert "".join(d["text"] for n, d in events1 if n == "delta") == "Part 1 Part 2."
    done_msg = [d["message"] for n, d in events1 if n == "done"][0]
    assert done_msg["prompt_tokens"] == 12
    assert done_msg["completion_tokens"] == 5

    r2 = isolated_client.post(
        f"/api/v1/conversations/{conv_id}/messages/stream",
        json={"content": "Give a follow-up example"},
    )
    history_turn2 = stub.received_histories[1]
    assert [m.role for m in history_turn2] == ["user", "assistant", "user"]

    stub._chunks = ["Regenerated ", "answer."]
    regen = isolated_client.post(
        f"/api/v1/conversations/{conv_id}/messages/{done_msg['id']}/regenerate/stream",
        json={},
    )
    assert regen.status_code == 200
    regen_events = _parse_sse(regen.text)
    assert "".join(d["text"] for n, d in regen_events if n == "delta") == "Regenerated answer."
    regen_history = stub.received_histories[2]
    assert len(regen_history) == 1
    assert regen_history[0].content == "Explain SSE in one sentence"

    turn2_done = [d["message"] for n, d in _parse_sse(r2.text) if n == "done"][0]
    stopped_noop = isolated_client.post(
        f"/api/v1/conversations/{conv_id}/messages/{turn2_done['id']}/stop",
        json={"partial_content": "override?"},
    )
    assert stopped_noop.status_code == 200
    assert stopped_noop.json()["status"] == "completed"


def test_unconfigured_gemini_emits_honest_error_event(isolated_client: TestClient) -> None:
    stub = StubStreamingProvider(configured=False)
    app.dependency_overrides[get_ai_provider] = lambda: stub

    conv_id = isolated_client.post("/api/v1/conversations", json={"title": "Key Test"}).json()["id"]
    resp = isolated_client.post(
        f"/api/v1/conversations/{conv_id}/messages/stream",
        json={"content": "Hello"},
    )
    assert resp.status_code == 200
    err_events = [data for name, data in _parse_sse(resp.text) if name == "error"]
    assert len(err_events) == 1
    assert err_events[0]["code"] == "AI_NOT_CONFIGURED"
