"""Owner-scoped conversation, message, attachment, citation, and settings service."""

from __future__ import annotations

import json
from datetime import timedelta

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import get_settings
from app.core.exceptions import NotFoundError
from app.db.base import utc_now
from app.models.attachment import MessageAttachment
from app.models.conversation import Conversation
from app.models.document import Document
from app.models.message import Message
from app.models.user import UserSettings
from app.schemas.conversation import ConversationCreate, ConversationUpdate
from app.schemas.document import DocumentSource
from app.schemas.user import UserSettingsUpdate
from app.services import storage_service
from app.services.ai_provider import ProviderImage, ProviderMessage


def derive_title_from_prompt(prompt: str) -> str:
    cleaned = " ".join(prompt.strip().split())
    if not cleaned:
        return "New Chat"
    return f"{cleaned[:56].rstrip()}…" if len(cleaned) > 56 else cleaned


def get_or_create_settings(db: Session, owner_id: str) -> UserSettings:
    record = db.execute(
        select(UserSettings).where(UserSettings.user_id == owner_id)
    ).scalar_one_or_none()
    if record is None:
        record = UserSettings(user_id=owner_id)
        db.add(record)
        db.commit()
        db.refresh(record)
    return record


def update_settings(db: Session, owner_id: str, payload: UserSettingsUpdate) -> UserSettings:
    record = get_or_create_settings(db, owner_id)
    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        setattr(record, field, value)
    record.updated_at = utc_now()
    db.commit()
    db.refresh(record)
    return record


def list_conversations(
    db: Session,
    owner_id: str,
    *,
    query: str | None = None,
    include_archived: bool = False,
) -> list[Conversation]:
    stmt = select(Conversation).where(Conversation.user_id == owner_id)
    if not include_archived:
        stmt = stmt.where(Conversation.is_archived.is_(False))
    if query and query.strip():
        pattern = f"%{query.strip()}%"
        matching_message_conv_ids = select(Message.conversation_id).where(
            Message.user_id == owner_id,
            Message.content.ilike(pattern),
        )
        stmt = stmt.where(
            or_(
                Conversation.title.ilike(pattern),
                Conversation.id.in_(matching_message_conv_ids),
            )
        )
    stmt = stmt.order_by(Conversation.is_pinned.desc(), Conversation.updated_at.desc())
    return list(db.execute(stmt).scalars().all())


def create_conversation(
    db: Session,
    owner_id: str,
    payload: ConversationCreate,
    *,
    model_name: str,
) -> Conversation:
    conv = Conversation(
        user_id=owner_id,
        title=payload.title.strip() or "New Chat",
        model_name=model_name,
    )
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return conv


def get_conversation(
    db: Session,
    owner_id: str,
    conversation_id: str,
    *,
    with_messages: bool = True,
) -> Conversation:
    stmt = select(Conversation).where(
        Conversation.id == conversation_id,
        Conversation.user_id == owner_id,
    )
    if with_messages:
        stmt = stmt.options(
            selectinload(Conversation.messages).selectinload(Message.attachments)
        )
    conv = db.execute(stmt).scalar_one_or_none()
    if conv is None:
        raise NotFoundError("Conversation not found.")
    return conv


def update_conversation(
    db: Session,
    owner_id: str,
    conversation_id: str,
    payload: ConversationUpdate,
    *,
    validated_model: str | None = None,
) -> Conversation:
    conv = get_conversation(db, owner_id, conversation_id, with_messages=False)
    updates = payload.model_dump(exclude_unset=True)
    if "title" in updates and updates["title"] is not None:
        conv.title = updates["title"].strip() or conv.title
    if "is_pinned" in updates and updates["is_pinned"] is not None:
        conv.is_pinned = updates["is_pinned"]
    if "is_archived" in updates and updates["is_archived"] is not None:
        conv.is_archived = updates["is_archived"]
    if validated_model is not None:
        conv.model_name = validated_model
    conv.updated_at = utc_now()
    db.commit()
    db.refresh(conv)
    return conv


def delete_conversation(db: Session, owner_id: str, conversation_id: str) -> None:
    conv = get_conversation(db, owner_id, conversation_id, with_messages=True)
    attachment_keys = [
        att.storage_key for msg in conv.messages for att in msg.attachments if att.storage_key
    ]
    db.delete(conv)
    db.commit()
    settings = get_settings()
    for key in attachment_keys:
        storage_service.delete_user_file(settings, key)


def verify_owned_document_ids(db: Session, owner_id: str, document_ids: list[str]) -> list[str]:
    unique_ids = list(dict.fromkeys(document_ids))
    if not unique_ids:
        return []
    owned = list(
        db.execute(
            select(Document.id).where(
                Document.id.in_(unique_ids),
                Document.user_id == owner_id,
            )
        ).scalars().all()
    )
    if len(owned) != len(unique_ids):
        raise NotFoundError("One or more requested documents were not found.")
    return unique_ids


def load_images_for_message(db: Session, owner_id: str, message_id: str) -> list[ProviderImage]:
    settings = get_settings()
    attachments = db.execute(
        select(MessageAttachment).where(
            MessageAttachment.message_id == message_id,
            MessageAttachment.user_id == owner_id,
        )
    ).scalars().all()
    images: list[ProviderImage] = []
    for att in attachments:
        if att.mime_type.startswith("image/"):
            data = storage_service.read_user_file(settings, att.storage_key)
            images.append(ProviderImage(data=data, mime_type=att.mime_type))
    return images


def build_context_messages(
    db: Session,
    owner_id: str,
    conversation_id: str,
    *,
    exclude_message_id: str | None = None,
    limit: int = 24,
) -> list[ProviderMessage]:
    """Fetch bounded chronological history strictly owned by `owner_id` (images on latest turn)."""
    stmt = (
        select(Message)
        .options(selectinload(Message.attachments))
        .where(
            Message.conversation_id == conversation_id,
            Message.user_id == owner_id,
            Message.role.in_(("user", "assistant")),
            Message.status.in_(("completed", "stopped")),
        )
    )
    if exclude_message_id:
        stmt = stmt.where(Message.id != exclude_message_id)
    stmt = stmt.order_by(Message.created_at.desc(), Message.id.desc()).limit(limit)
    rows = list(db.execute(stmt).scalars().all())
    rows.reverse()

    settings = get_settings()
    result: list[ProviderMessage] = []
    for idx, row in enumerate(rows):
        is_latest_user = idx == len(rows) - 1 and row.role == "user"
        images: list[ProviderImage] = []
        if is_latest_user and row.attachments:
            for att in row.attachments:
                if att.mime_type.startswith("image/"):
                    data = storage_service.read_user_file(settings, att.storage_key)
                    images.append(ProviderImage(data=data, mime_type=att.mime_type))
        if (row.content and row.content.strip()) or images:
            result.append(
                ProviderMessage(role=row.role, content=row.content, images=images)  # type: ignore[arg-type]
            )
    return result


def create_user_and_assistant_turn(
    db: Session,
    owner_id: str,
    conversation_id: str,
    *,
    user_content: str,
    model_name: str,
    attachment_ids: list[str] | None = None,
    sources: list[DocumentSource] | None = None,
    intent_label: str | None = None,
) -> tuple[Conversation, Message, Message]:
    conv = get_conversation(db, owner_id, conversation_id, with_messages=False)

    staged_attachments: list[MessageAttachment] = []
    if attachment_ids:
        unique_att_ids = list(dict.fromkeys(attachment_ids))
        staged_attachments = list(
            db.execute(
                select(MessageAttachment).where(
                    MessageAttachment.id.in_(unique_att_ids),
                    MessageAttachment.user_id == owner_id,
                    MessageAttachment.message_id.is_(None),
                )
            ).scalars().all()
        )
        if len(staged_attachments) != len(unique_att_ids):
            raise NotFoundError("One or more uploaded attachments were not found.")

    existing_count = len(
        db.execute(
            select(Message.id).where(
                Message.conversation_id == conversation_id,
                Message.user_id == owner_id,
            ).limit(1)
        ).scalars().all()
    )

    now = utc_now()
    user_msg = Message(
        conversation_id=conv.id,
        user_id=owner_id,
        role="user",
        content=user_content.strip(),
        status="completed",
        model_name=None,
        intent_label=intent_label,
        created_at=now,
    )
    assistant_msg = Message(
        conversation_id=conv.id,
        user_id=owner_id,
        role="assistant",
        content="",
        status="streaming",
        model_name=model_name,
        sources_json=json.dumps([s.model_dump() for s in sources]) if sources else None,
        created_at=now + timedelta(milliseconds=1),
    )

    if existing_count == 0 and conv.title == "New Chat":
        conv.title = derive_title_from_prompt(user_content)
    conv.model_name = model_name
    conv.updated_at = utc_now()

    db.add(user_msg)
    db.flush()
    for att in staged_attachments:
        att.message_id = user_msg.id
    db.add(assistant_msg)
    db.commit()

    user_msg_loaded = db.execute(
        select(Message)
        .options(selectinload(Message.attachments))
        .where(Message.id == user_msg.id)
    ).scalar_one()
    db.refresh(conv)
    db.refresh(assistant_msg)
    return conv, user_msg_loaded, assistant_msg


def reset_assistant_for_regenerate(
    db: Session,
    owner_id: str,
    conversation_id: str,
    message_id: str,
    *,
    model_name: str,
) -> tuple[Conversation, Message, list[ProviderMessage]]:
    conv = get_conversation(db, owner_id, conversation_id, with_messages=False)
    target = db.execute(
        select(Message).where(
            Message.id == message_id,
            Message.conversation_id == conversation_id,
            Message.user_id == owner_id,
            Message.role == "assistant",
        )
    ).scalar_one_or_none()
    if target is None:
        raise NotFoundError("Assistant message not found.")

    all_rows = list(
        db.execute(
            select(Message)
            .options(selectinload(Message.attachments))
            .where(
                Message.conversation_id == conversation_id,
                Message.user_id == owner_id,
                Message.role.in_(("user", "assistant")),
            )
            .order_by(Message.created_at.asc(), Message.id.asc())
        ).scalars().all()
    )

    prior_rows: list[Message] = []
    for row in all_rows:
        if row.id == target.id:
            break
        if row.status in ("completed", "stopped"):
            prior_rows.append(row)

    settings = get_settings()
    history: list[ProviderMessage] = []
    for idx, row in enumerate(prior_rows):
        is_latest_user = idx == len(prior_rows) - 1 and row.role == "user"
        images: list[ProviderImage] = []
        if is_latest_user and row.attachments:
            for att in row.attachments:
                if att.mime_type.startswith("image/"):
                    data = storage_service.read_user_file(settings, att.storage_key)
                    images.append(ProviderImage(data=data, mime_type=att.mime_type))
        if (row.content and row.content.strip()) or images:
            history.append(
                ProviderMessage(role=row.role, content=row.content, images=images)  # type: ignore[arg-type]
            )

    target.content = ""
    target.status = "streaming"
    target.model_name = model_name
    target.prompt_tokens = None
    target.completion_tokens = None
    conv.model_name = model_name
    conv.updated_at = utc_now()
    db.commit()
    db.refresh(conv)
    db.refresh(target)
    return conv, target, history


def finalize_assistant_message(
    db: Session,
    owner_id: str,
    message_id: str,
    *,
    content: str,
    status: str,
    prompt_tokens: int | None = None,
    completion_tokens: int | None = None,
    preserve_stopped: bool = True,
) -> Message | None:
    msg = db.execute(
        select(Message)
        .options(selectinload(Message.attachments))
        .where(
            Message.id == message_id,
            Message.user_id == owner_id,
        )
    ).scalar_one_or_none()
    if msg is None:
        return None

    if preserve_stopped and msg.status == "stopped" and status == "completed":
        return msg

    msg.content = content
    msg.status = status
    if prompt_tokens is not None:
        msg.prompt_tokens = prompt_tokens
    if completion_tokens is not None:
        msg.completion_tokens = completion_tokens

    conv = db.execute(
        select(Conversation).where(
            Conversation.id == msg.conversation_id,
            Conversation.user_id == owner_id,
        )
    ).scalar_one_or_none()
    if conv is not None:
        conv.updated_at = utc_now()

    db.commit()
    db.refresh(msg)
    return msg


def mark_message_stopped(
    db: Session,
    owner_id: str,
    conversation_id: str,
    message_id: str,
    *,
    partial_content: str | None = None,
) -> Message:
    msg = db.execute(
        select(Message)
        .options(selectinload(Message.attachments))
        .where(
            Message.id == message_id,
            Message.conversation_id == conversation_id,
            Message.user_id == owner_id,
            Message.role == "assistant",
        )
    ).scalar_one_or_none()
    if msg is None:
        raise NotFoundError("Assistant message not found.")

    if msg.status == "streaming":
        msg.status = "stopped"
        if partial_content is not None and len(partial_content) >= len(msg.content):
            msg.content = partial_content
        db.commit()
        db.refresh(msg)
    return msg
