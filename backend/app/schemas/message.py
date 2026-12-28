"""Message and attachment schemas — never accept client-provided `user_id`."""

from __future__ import annotations

import json
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, computed_field

from app.schemas.common import UTCDateTime
from app.schemas.document import DocumentSource

MessageRole = Literal["user", "assistant", "system"]
MessageStatus = Literal["pending", "streaming", "completed", "stopped", "error"]


class AttachmentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    filename: str
    mime_type: str
    size_bytes: int
    created_at: UTCDateTime

    @computed_field  # type: ignore[prop-decorator]
    @property
    def url(self) -> str:
        return f"/api/v1/attachments/{self.id}/content"


class MessageCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content: str = Field(min_length=1, max_length=32000)
    model_name: str | None = Field(default=None, max_length=100)
    attachment_ids: list[str] = Field(default_factory=list, max_length=5)
    document_ids: list[str] = Field(default_factory=list, max_length=15)
    use_documents: bool = False


class RegenerateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    model_name: str | None = Field(default=None, max_length=100)


class StopGenerationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    partial_content: str | None = Field(default=None, max_length=64000)


class MessageRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    conversation_id: str
    role: MessageRole
    content: str
    status: MessageStatus
    model_name: str | None = None
    intent_label: str | None = None
    prompt_tokens: int | None = None
    completion_tokens: int | None = None
    sources_json: str | None = Field(default=None, exclude=True)
    created_at: UTCDateTime
    attachments: list[AttachmentRead] = Field(default_factory=list)

    @computed_field  # type: ignore[prop-decorator]
    @property
    def sources(self) -> list[DocumentSource]:
        if not self.sources_json:
            return []
        try:
            raw: Any = json.loads(self.sources_json)
            if isinstance(raw, list):
                return [DocumentSource.model_validate(item) for item in raw]
        except Exception:
            return []
        return []
