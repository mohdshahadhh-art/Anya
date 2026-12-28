"""User and settings schemas (never expose hashed_password; never trust client user_id)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.common import UTCDateTime

ThemeMode = Literal["electric", "monochrome"]
ResponseStyle = Literal["concise", "balanced", "detailed"]
FontSize = Literal["small", "medium", "large"]
UserRole = Literal["user", "admin"]


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    display_name: str
    role: UserRole
    is_active: bool
    email_verified: bool
    created_at: UTCDateTime


class UserSettingsRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    theme: ThemeMode
    response_style: ResponseStyle
    font_size: FontSize
    send_on_enter: bool
    show_timestamps: bool
    voice_enabled: bool
    system_instructions: str | None = None
    updated_at: UTCDateTime

    @field_validator("theme", mode="before")
    @classmethod
    def normalize_legacy_theme(cls, value: object) -> str:
        return "monochrome" if value == "monochrome" else "electric"


class UserSettingsUpdate(BaseModel):
    """Update payload intentionally excludes `user_id` — identity comes from auth."""

    model_config = ConfigDict(extra="forbid")

    theme: ThemeMode | None = None
    response_style: ResponseStyle | None = None
    font_size: FontSize | None = None
    send_on_enter: bool | None = None
    show_timestamps: bool | None = None
    voice_enabled: bool | None = None
    system_instructions: str | None = Field(default=None, max_length=4000)


__all__ = [
    "UserRead",
    "UserSettingsRead",
    "UserSettingsUpdate",
    "ThemeMode",
    "ResponseStyle",
    "FontSize",
    "UserRole",
]
