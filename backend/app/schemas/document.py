"""Document and RAG retrieval schemas."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import UTCDateTime

DocumentStatus = Literal["pending", "processing", "ready", "failed"]


class DocumentSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    filename: str
    mime_type: str
    size_bytes: int
    status: DocumentStatus
    page_count: int | None = None
    chunk_count: int = 0
    error_message: str | None = None
    created_at: UTCDateTime
    updated_at: UTCDateTime


class DocumentSource(BaseModel):
    """Grounded citation metadata returned alongside RAG answers and search."""

    document_id: str
    filename: str
    chunk_index: int
    page_number: int | None = None
    score: float
    excerpt: str


class DocumentSearchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    query: str = Field(min_length=1, max_length=1000)
    document_ids: list[str] | None = Field(default=None, max_length=25)
    top_k: int = Field(default=4, ge=1, le=12)


class DocumentSearchResponse(BaseModel):
    query: str
    sources: list[DocumentSource]
