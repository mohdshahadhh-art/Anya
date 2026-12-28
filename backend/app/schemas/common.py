"""Shared API envelope and health check schemas."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated, Any, Generic, Literal, TypeVar

from pydantic import BaseModel, Field, PlainSerializer


def _serialize_utc_datetime(dt: datetime) -> str:
    """Always emit RFC 3339 UTC timestamp with explicit offset (fixes naive SQLite reads)."""
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    else:
        dt = dt.astimezone(timezone.utc)
    return dt.isoformat().replace("+00:00", "Z")


UTCDateTime = Annotated[datetime, PlainSerializer(_serialize_utc_datetime, return_type=str)]

T = TypeVar("T")


class ErrorDetail(BaseModel):
    code: str
    message: str
    details: Any = None


class ErrorResponse(BaseModel):
    error: ErrorDetail
    request_id: str | None = None


class PaginatedResponse(BaseModel, Generic[T]):
    items: list[T]
    total: int = Field(ge=0)
    limit: int = Field(ge=1)
    offset: int = Field(ge=0)


class ComponentStatus(BaseModel):
    status: Literal["ok", "degraded", "not_configured", "unavailable"]
    detail: str | None = None


class AICapabilities(BaseModel):
    provider: str
    configured: bool
    default_model: str
    allowed_models: list[str]


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    service: str
    tagline: str
    version: str
    phase: str
    environment: str
    timestamp: datetime
    ai: AICapabilities
    components: dict[str, ComponentStatus]
