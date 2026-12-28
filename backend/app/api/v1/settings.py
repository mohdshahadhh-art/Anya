"""Persistent user settings routes scoped strictly to the server-derived owner."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.deps import CurrentUserDep, DBSessionDep
from app.schemas.user import UserSettingsRead, UserSettingsUpdate
from app.services import chat_service

router = APIRouter(prefix="/settings", tags=["Settings"])


@router.get("", response_model=UserSettingsRead, summary="Get workspace settings")
def get_user_settings(
    db: DBSessionDep,
    current_user: CurrentUserDep,
) -> UserSettingsRead:
    record = chat_service.get_or_create_settings(db, current_user.user_id)
    return UserSettingsRead.model_validate(record)


@router.patch("", response_model=UserSettingsRead, summary="Update workspace settings")
def update_user_settings(
    payload: UserSettingsUpdate,
    db: DBSessionDep,
    current_user: CurrentUserDep,
) -> UserSettingsRead:
    record = chat_service.update_settings(db, current_user.user_id, payload)
    return UserSettingsRead.model_validate(record)
