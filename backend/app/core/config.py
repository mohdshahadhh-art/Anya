"""Application settings loaded from environment variables."""

from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
PROJECT_ROOT = BACKEND_DIR.parent

DEFAULT_ALLOWED_GEMINI_MODELS: tuple[str, ...] = (
    "gemini-3.5-flash-lite",
    "gemini-3.5-flash",
)


class Settings(BaseSettings):
    """Typed runtime configuration. Secrets are never hardcoded."""

    model_config = SettingsConfigDict(
        env_file=(PROJECT_ROOT / ".env", BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # Application metadata
    app_name: str = "ANYA"
    app_tagline: str = "Your Intelligent AI Companion."
    app_version: str = "0.5.0"
    phase: str = "Phase 5 — Voice, Intent & Admin"
    environment: Literal["development", "staging", "production"] = "development"
    debug: bool = True
    api_v1_prefix: str = "/api/v1"
    log_level: str = "INFO"
    frontend_url: str = "http://127.0.0.1:5173"

    # Network & CORS (explicitly restricted to dev origins by default)
    cors_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ]
    )

    # Database
    database_url: str = "sqlite:///./data/anya.db"

    # Phase 3: Authentication & sessions (never hardcoded, never logged)
    secret_key: str | None = Field(default=None, repr=False)
    access_token_expire_minutes: int = Field(default=15, ge=1, le=120)
    refresh_token_expire_days: int = Field(default=14, ge=1, le=90)
    email_verify_expire_hours: int = Field(default=24, ge=1, le=168)
    password_reset_expire_hours: int = Field(default=1, ge=1, le=24)

    # Email provider (Resend API — server-side secret only)
    resend_api_key: str | None = Field(default=None, repr=False)
    resend_from_email: str = "ANYA <onboarding@resend.dev>"

    # Vercel Blob private storage token (auto-injected when connected on Vercel)
    blob_read_write_token: str | None = Field(default=None, repr=False)

    # Phase 4: Secure uploads & RAG configuration
    upload_dir: str = "./data/uploads"
    max_document_bytes: int = 15 * 1024 * 1024  # 15 MB
    max_image_bytes: int = 10 * 1024 * 1024     # 10 MB
    max_pdf_pages: int = 150
    max_chunks_per_document: int = 500
    rag_chunk_size: int = 900
    rag_chunk_overlap: int = 150
    rag_top_k: int = 4

    # Phase 2: Google Gemini integration (server-side secret only)
    gemini_api_key: str | None = Field(default=None, repr=False)
    gemini_default_model: str = "gemini-3.5-flash-lite"
    gemini_allowed_models: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: list(DEFAULT_ALLOWED_GEMINI_MODELS)
    )
    max_context_messages: int = Field(default=24, ge=2, le=100)

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: object) -> list[str]:
        if isinstance(value, str):
            raw = value.strip()
            if not raw:
                return []
            if raw.startswith("["):
                import json

                parsed = json.loads(raw)
                if not isinstance(parsed, list):
                    raise ValueError("CORS_ORIGINS JSON value must be a list of origins.")
                return [str(origin).strip().rstrip("/") for origin in parsed if str(origin).strip()]
            return [origin.strip().rstrip("/") for origin in raw.split(",") if origin.strip()]
        if isinstance(value, list):
            return [str(origin).strip().rstrip("/") for origin in value if str(origin).strip()]
        raise ValueError("CORS_ORIGINS must be a comma-separated string or JSON list.")

    @field_validator("gemini_allowed_models", mode="before")
    @classmethod
    def parse_allowed_models(cls, value: object) -> list[str]:
        if isinstance(value, str):
            return [item.strip() for item in value.split(",") if item.strip()]
        if isinstance(value, list):
            return [str(item).strip() for item in value if str(item).strip()]
        return list(DEFAULT_ALLOWED_GEMINI_MODELS)

    @field_validator("cors_origins")
    @classmethod
    def reject_wildcard_origin(cls, origins: list[str]) -> list[str]:
        if "*" in origins:
            raise ValueError("Wildcard '*' is not allowed in CORS_ORIGINS.")
        return origins

    @field_validator("log_level")
    @classmethod
    def normalize_log_level(cls, value: str) -> str:
        allowed = {"DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"}
        normalized = value.upper().strip()
        if normalized not in allowed:
            raise ValueError(f"LOG_LEVEL must be one of {sorted(allowed)}.")
        return normalized

    @property
    def is_vercel(self) -> bool:
        return os.getenv("VERCEL") == "1"

    @property
    def resolved_database_url(self) -> str:
        """Resolve SQLite paths locally and normalize PostgreSQL URLs to psycopg3."""
        url = self.database_url.strip()
        if url.startswith("postgres://"):
            return "postgresql+psycopg://" + url[len("postgres://") :]
        if url.startswith("postgresql://"):
            return "postgresql+psycopg://" + url[len("postgresql://") :]
        if url.startswith("postgresql+psycopg2://"):
            return "postgresql+psycopg://" + url[len("postgresql+psycopg2://") :]

        prefix = "sqlite:///"
        if url.startswith(prefix) and url != "sqlite:///:memory:":
            raw_path = url[len(prefix) :]
            if raw_path and not Path(raw_path).is_absolute():
                if self.is_vercel:
                    return f"sqlite:////tmp/{Path(raw_path).name}"
                resolved = (BACKEND_DIR / raw_path).resolve()
                return f"sqlite:///{resolved.as_posix()}"
        return url

    @property
    def resolved_upload_dir(self) -> Path:
        raw = Path(self.upload_dir)
        if self.is_vercel and not raw.is_absolute():
            resolved = Path("/tmp/anya-uploads")
        else:
            resolved = raw.resolve() if raw.is_absolute() else (BACKEND_DIR / raw).resolve()
        if not self.blob_configured:
            resolved.mkdir(parents=True, exist_ok=True)
        return resolved

    @property
    def is_sqlite(self) -> bool:
        return self.resolved_database_url.startswith("sqlite:")

    @property
    def blob_configured(self) -> bool:
        return bool(self.blob_read_write_token and self.blob_read_write_token.strip())

    @property
    def cookie_secure(self) -> bool:
        """Require HTTPS-only cookies outside local development."""
        return self.environment != "development" or self.is_vercel

    @property
    def allowed_cookie_origins(self) -> list[str]:
        """Exact allowlist for CORS and cookie CSRF origin checks (never wildcard)."""
        origins = {o.rstrip("/") for o in self.cors_origins if o.strip()}
        if self.frontend_url.strip():
            origins.add(self.frontend_url.strip().rstrip("/"))
        for env_key in ("VERCEL_URL", "VERCEL_PROJECT_PRODUCTION_URL", "VERCEL_BRANCH_URL"):
            host = (os.getenv(env_key) or "").strip()
            if host:
                normalized = host if host.startswith("http") else f"https://{host}"
                origins.add(normalized.rstrip("/"))
        return sorted(origins)

    @property
    def ai_configured(self) -> bool:
        return bool(self.gemini_api_key and self.gemini_api_key.strip())

    @property
    def email_configured(self) -> bool:
        return bool(self.resend_api_key and self.resend_api_key.strip())

    def require_secret_key(self) -> str:
        """Return validated signing key or fail closed (never use a hardcoded fallback)."""
        key = (self.secret_key or "").strip()
        if len(key) < 32:
            raise RuntimeError(
                "SECRET_KEY must be set in environment/.env and be at least 32 characters long."
            )
        return key


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached settings instance."""
    return Settings()
