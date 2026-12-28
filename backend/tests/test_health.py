"""Smoke tests for backend health, CORS, error envelope, and auth enforcement."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.db.base import Base
from app.main import app


def test_health_endpoint_ok() -> None:
    with TestClient(app) as client:
        response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.headers.get("X-Request-ID")
    data = response.json()
    assert data["status"] == "ok"
    assert data["service"] == "ANYA"
    assert data["ai"]["provider"] == "google-gemini"
    assert "gemini-3.5-flash-lite" in data["ai"]["allowed_models"]
    assert data["components"]["database"]["status"] == "ok"
    assert data["components"]["authentication"]["status"] == "ok"
    assert data["components"]["email_provider"]["status"] in ("ok", "not_configured")


def test_cors_allows_dev_origin_and_blocks_unknown() -> None:
    with TestClient(app) as client:
        allowed = client.options(
            "/api/v1/health",
            headers={
                "Origin": "http://localhost:5173",
                "Access-Control-Request-Method": "GET",
            },
        )
        blocked = client.options(
            "/api/v1/health",
            headers={
                "Origin": "https://evil.example.com",
                "Access-Control-Request-Method": "GET",
            },
        )

    assert allowed.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert blocked.headers.get("access-control-allow-origin") is None


def test_centralized_404_error_envelope() -> None:
    with TestClient(app) as client:
        response = client.get("/api/v1/does-not-exist")

    assert response.status_code == 404
    body = response.json()
    assert body["error"]["code"] == "NOT_FOUND"
    assert body["request_id"]


def test_protected_routes_require_authentication() -> None:
    with TestClient(app) as client:
        for path in ("/api/v1/auth/me", "/api/v1/conversations", "/api/v1/settings"):
            response = client.get(path)
            assert response.status_code == 401
            assert response.json()["error"]["code"] == "UNAUTHORIZED"


def test_orm_models_registered() -> None:
    expected = {
        "users",
        "user_settings",
        "refresh_sessions",
        "auth_action_tokens",
        "conversations",
        "messages",
        "documents",
        "document_chunks",
        "message_attachments",
    }
    assert expected.issubset(set(Base.metadata.tables.keys()))
