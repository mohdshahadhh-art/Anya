"""Conversation schemas — never accept client-provided `user_id`."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import UTCDateTime
from app.schemas.message import MessageRead


class ConversationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(default="New Chat", min_length=1, max_length=200)
    model_name: str | None = Field(default=None, max_length=100)


class ConversationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=1, max_length=200)
    model_name: str | None = Field(default=None, max_length=100)
    is_pinned: bool | None = None
    is_archived: bool | None = None


class ConversationSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    model_name: str | None = None
    is_pinned: bool
    is_archived: bool
    created_at: UTCDateTime
    updated_at: UTCDateTime


class ConversationRead(ConversationSummary):
    messages: list[MessageRead] = Field(default_factory=list)
