"""Tests for Phase 4 document uploads, BM25 RAG retrieval, citations, and image vision."""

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
from app.core.config import get_settings
from app.core.rate_limit import reset_rate_limits
from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.services.ai_provider import ProviderMessage, ProviderModelNotAllowedError, StreamChunk

# Minimal valid 1x1 transparent PNG
PNG_1X1 = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x06\x00\x00\x00\x1f\x15c4\x00\x00\x00\rIDATx\x9cc`\x00\x00\x00"
    b"\x02\x00\x01H\xaf\xa4q\x00\x00\x00\x00IEND\xaeB`\x82"
)


def _minimal_pdf_with_text(text: str) -> bytes:
    """Build a tiny, valid single-page PDF containing selectable text."""
    escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    stream = f"BT /F1 12 Tf 72 720 Td ({escaped}) Tj ET".encode("latin-1")
    objs = [
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
        (
            b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj\n"
        ),
        b"4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
        f"5 0 obj << /Length {len(stream)} >> stream\n".encode("ascii")
        + stream
        + b"\nendstream endobj\n",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objs:
        offsets.append(len(out))
        out.extend(obj)
    xref_pos = len(out)
    out.extend(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode("ascii"))
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    out.extend(
        f"trailer << /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
            "ascii"
        )
    )
    return bytes(out)


def _parse_sse(raw: str) -> list[tuple[str, dict[str, Any]]]:
    events: list[tuple[str, dict[str, Any]]] = []
    for frame in raw.split("\n\n"):
        if not frame.strip():
            continue
        ev = "message"
        data_lines: list[str] = []
        for line in frame.splitlines():
            if line.startswith("event:"):
                ev = line[6:].strip()
            elif line.startswith("data:"):
                data_lines.append(line[5:].strip())
        if data_lines:
            events.append((ev, json.loads("\n".join(data_lines))))
    return events


class StubEmailService:
    is_configured = True

    async def send_verification_email(self, **_kwargs) -> bool:
        return True

    async def send_password_reset_email(self, **_kwargs) -> bool:
        return True


class CaptureMultimodalProvider:
    def __init__(self) -> None:
        self.last_messages: list[ProviderMessage] = []
        self.last_system_instruction: str | None = None

    @property
    def provider_name(self) -> str:
        return "google-gemini"

    @property
    def is_configured(self) -> bool:
        return True

    @property
    def default_model(self) -> str:
        return "gemini-3.5-flash-lite"

    @property
    def allowed_models(self) -> list[str]:
        return ["gemini-3.5-flash-lite", "gemini-3.5-flash"]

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
        self.last_messages = list(messages)
        self.last_system_instruction = system_instruction
        yield StreamChunk(text="Grounded multimodal reply.")
        yield StreamChunk(prompt_tokens=40, completion_tokens=6)


@pytest.fixture()
def rag_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    reset_rate_limits()
    settings = get_settings()
    upload_root = tmp_path / "uploads"
    upload_root.mkdir()
    monkeypatch.setattr(settings, "upload_dir", str(upload_root))

    db_file = tmp_path / "rag_anya.db"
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
    provider = CaptureMultimodalProvider()

    def _override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    monkeypatch.setattr(messages_router, "SessionLocal", TestingSession)
    app.dependency_overrides[get_db] = _override_get_db
    app.dependency_overrides[get_ai_provider] = lambda: provider
    app.dependency_overrides[get_email_service] = lambda: StubEmailService()
    try:
        yield provider, upload_root
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_pdf_upload_validation_and_rag_search(rag_env) -> None:
    _provider, upload_root = rag_env
    with TestClient(app) as client:
        client.post(
            "/api/v1/auth/register",
            json={"email": "doc@anya.test", "display_name": "Doc", "password": "Password123!"},
        )

        # Spoofed PDF rejected
        spoof = client.post(
            "/api/v1/documents",
            files={"file": ("fake.pdf", b"not really a pdf", "application/pdf")},
        )
        assert spoof.status_code == 400
        assert spoof.json()["error"]["code"] == "INVALID_PDF"

        # Disallowed HTML upload rejected
        html_up = client.post(
            "/api/v1/documents",
            files={"file": ("xss.html", b"<script>alert(1)</script>", "text/html")},
        )
        assert html_up.status_code == 400

        # Real PDF upload succeeds and extracts page-numbered chunks
        pdf_bytes = _minimal_pdf_with_text("Project Apollo launch codename is Orion-774.")
        up = client.post(
            "/api/v1/documents",
            files={"file": ("apollo.pdf", pdf_bytes, "application/pdf")},
        )
        assert up.status_code == 201
        doc = up.json()
        assert doc["status"] == "ready"
        assert doc["page_count"] == 1
        assert doc["chunk_count"] >= 1

        # Search finds the codename with page citation
        search = client.post(
            "/api/v1/documents/search",
            json={"query": "Orion-774 codename", "top_k": 3},
        )
        assert search.status_code == 200
        sources = search.json()["sources"]
        assert len(sources) == 1
        assert sources[0]["filename"] == "apollo.pdf"
        assert sources[0]["page_number"] == 1
        assert "Orion-774" in sources[0]["excerpt"]

        # Delete removes file from disk
        assert any(upload_root.rglob("*.pdf"))
        assert client.delete(f"/api/v1/documents/{doc['id']}").status_code == 204
        assert not any(upload_root.rglob("*.pdf"))


def test_rag_plus_image_vision_and_cross_user_isolation(rag_env) -> None:
    provider, _upload_root = rag_env
    with TestClient(app) as alice, TestClient(app) as bob:
        alice.post(
            "/api/v1/auth/register",
            json={"email": "alice@rag.test", "display_name": "Alice", "password": "Password123!"},
        )
        bob.post(
            "/api/v1/auth/register",
            json={"email": "bob@rag.test", "display_name": "Bob", "password": "Password456!"},
        )

        # SVG image rejected (XSS prevention)
        svg = alice.post(
            "/api/v1/attachments/image",
            files={"file": ("bad.svg", b"<svg onload=alert(1)></svg>", "image/svg+xml")},
        )
        assert svg.status_code == 400

        # Valid PNG image upload + serve with nosniff
        img_res = alice.post(
            "/api/v1/attachments/image",
            files={"file": ("pixel.png", PNG_1X1, "image/png")},
        )
        assert img_res.status_code == 201
        img = img_res.json()
        fetched = alice.get(img["url"])
        assert fetched.status_code == 200
        assert fetched.headers.get("x-content-type-options") == "nosniff"
        assert fetched.content == PNG_1X1

        # Markdown doc upload
        doc_res = alice.post(
            "/api/v1/documents",
            files={
                "file": (
                    "notes.md",
                    b"Quarterly revenue target is 4.2 million dollars with 98 percent retention.",
                    "text/markdown",
                )
            },
        )
        assert doc_res.status_code == 201
        doc_id = doc_res.json()["id"]

        # Bob CANNOT view Alice's image, document, search her doc, or attach her IDs
        assert bob.get(img["url"]).status_code == 404
        assert bob.get(f"/api/v1/documents/{doc_id}").status_code == 404
        assert bob.delete(f"/api/v1/documents/{doc_id}").status_code == 404
        assert bob.post("/api/v1/documents/search", json={"query": "revenue"}).json()["sources"] == []
        bob_conv_id = bob.post("/api/v1/conversations", json={"title": "Bob"}).json()["id"]
        assert bob.post(
            f"/api/v1/conversations/{bob_conv_id}/messages/stream",
            json={"content": "Steal", "document_ids": [doc_id]},
        ).status_code == 404
        assert bob.post(
            f"/api/v1/conversations/{bob_conv_id}/messages/stream",
            json={"content": "Steal img", "attachment_ids": [img["id"]]},
        ).status_code == 404

        # Alice streams a multimodal RAG query
        conv_id = alice.post("/api/v1/conversations", json={"title": "Q4 Analysis"}).json()["id"]
        stream = alice.post(
            f"/api/v1/conversations/{conv_id}/messages/stream",
            json={
                "content": "What is the quarterly revenue target and what is in this image?",
                "document_ids": [doc_id],
                "attachment_ids": [img["id"]],
            },
        )
        assert stream.status_code == 200
        events = _parse_sse(stream.text)
        source_events = [d["sources"] for n, d in events if n == "sources"]
        assert len(source_events) == 1
        assert source_events[0][0]["filename"] == "notes.md"

        # Confirm Gemini provider received BOTH grounded RAG excerpts AND image bytes
        assert "4.2 million dollars" in (provider.last_system_instruction or "")
        assert len(provider.last_messages[-1].images) == 1
        assert provider.last_messages[-1].images[0].data == PNG_1X1

        # Confirm citations and image attachment persist on conversation reload
        reloaded = alice.get(f"/api/v1/conversations/{conv_id}").json()
        assert len(reloaded["messages"][0]["attachments"]) == 1
        assert reloaded["messages"][1]["sources"][0]["filename"] == "notes.md"
