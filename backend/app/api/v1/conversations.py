"""Persistent conversation CRUD routes scoped strictly to the server-derived owner."""

from __future__ import annotations

from fastapi import APIRouter, Query, Response, status

from app.api.deps import AIProviderDep, CurrentUserDep, DBSessionDep
from app.core.exceptions import AppError
from app.schemas.conversation import (
    ConversationCreate,
    ConversationRead,
    ConversationSummary,
    ConversationUpdate,
)
from app.services import chat_service
from app.services.ai_provider import ProviderModelNotAllowedError

router = APIRouter(prefix="/conversations", tags=["Conversations"])


def _validate_model_or_400(provider: AIProviderDep, model_name: str | None) -> str:
    try:
        return provider.validate_model(model_name)
    except ProviderModelNotAllowedError as exc:
        raise AppError(
            exc.message,
            code=exc.code,
            status_code=status.HTTP_400_BAD_REQUEST,
        ) from exc


@router.get("", response_model=list[ConversationSummary], summary="List conversations")
def list_conversations(
    db: DBSessionDep,
    current_user: CurrentUserDep,
    q: str | None = Query(default=None, max_length=200),
    include_archived: bool = Query(default=False),
) -> list[ConversationSummary]:
    rows = chat_service.list_conversations(
        db,
        current_user.user_id,
        query=q,
        include_archived=include_archived,
    )
    return [ConversationSummary.model_validate(row) for row in rows]


@router.post(
    "",
    response_model=ConversationRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create conversation",
)
def create_conversation(
    payload: ConversationCreate,
    db: DBSessionDep,
    current_user: CurrentUserDep,
    provider: AIProviderDep,
) -> ConversationRead:
    selected_model = _validate_model_or_400(provider, payload.model_name)
    conv = chat_service.create_conversation(
        db,
        current_user.user_id,
        payload,
        model_name=selected_model,
    )
    return ConversationRead(
        **ConversationSummary.model_validate(conv).model_dump(),
        messages=[],
    )


@router.get("/{conversation_id}", response_model=ConversationRead, summary="Get conversation")
def get_conversation(
    conversation_id: str,
    db: DBSessionDep,
    current_user: CurrentUserDep,
) -> ConversationRead:
    conv = chat_service.get_conversation(db, current_user.user_id, conversation_id, with_messages=True)
    return ConversationRead.model_validate(conv)


@router.patch("/{conversation_id}", response_model=ConversationSummary, summary="Update conversation")
def update_conversation(
    conversation_id: str,
    payload: ConversationUpdate,
    db: DBSessionDep,
    current_user: CurrentUserDep,
    provider: AIProviderDep,
) -> ConversationSummary:
    validated_model = (
        _validate_model_or_400(provider, payload.model_name)
        if payload.model_name is not None
        else None
    )
    conv = chat_service.update_conversation(
        db,
        current_user.user_id,
        conversation_id,
        payload,
        validated_model=validated_model,
    )
    return ConversationSummary.model_validate(conv)


@router.delete(
    "/{conversation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete conversation",
)
def delete_conversation(
    conversation_id: str,
    db: DBSessionDep,
    current_user: CurrentUserDep,
) -> Response:
    chat_service.delete_conversation(db, current_user.user_id, conversation_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
