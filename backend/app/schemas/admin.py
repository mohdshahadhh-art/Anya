"""Schemas for ML intent classification and role-protected Admin analytics."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import UTCDateTime
from app.schemas.user import UserRole


class IntentClassifyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: str = Field(min_length=1, max_length=4000)


class IntentClassifyResponse(BaseModel):
    intent: str
    confidence: float
    probabilities: dict[str, float]


class AdminTotals(BaseModel):
    users: int
    active_users: int
    verified_users: int
    conversations: int
    messages: int
    documents: int
    document_chunks: int
    attachments: int
    total_prompt_tokens: int
    total_completion_tokens: int


class NamedCount(BaseModel):
    label: str
    count: int


class DailyActivityPoint(BaseModel):
    date: str
    user_messages: int
    assistant_messages: int


class AdminOverviewResponse(BaseModel):
    totals: AdminTotals
    intent_distribution: list[NamedCount]
    model_usage: list[NamedCount]
    daily_activity: list[DailyActivityPoint]


class AdminUserSummary(BaseModel):
    id: str
    email: str
    display_name: str
    role: UserRole
    is_active: bool
    email_verified: bool
    created_at: UTCDateTime
    conversation_count: int
    message_count: int
    document_count: int


class AdminUserUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "admin"] | None = None
    is_active: bool | None = None
