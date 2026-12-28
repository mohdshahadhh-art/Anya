"""Role-protected Admin analytics and user management endpoints."""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter
from sqlalchemy import func, select

from app.api.deps import AdminUserDep, DBSessionDep
from app.core.exceptions import AppError, NotFoundError
from app.models.attachment import MessageAttachment
from app.models.conversation import Conversation
from app.models.document import Document, DocumentChunk
from app.models.message import Message
from app.models.user import User
from app.schemas.admin import (
    AdminOverviewResponse,
    AdminTotals,
    AdminUserSummary,
    AdminUserUpdateRequest,
    DailyActivityPoint,
    NamedCount,
)
from app.services import auth_service

router = APIRouter(prefix="/admin", tags=["Admin"])


@router.get("/overview", response_model=AdminOverviewResponse, summary="Live system analytics")
def admin_overview(db: DBSessionDep, _admin: AdminUserDep) -> AdminOverviewResponse:
    users_count = db.scalar(select(func.count(User.id))) or 0
    active_users = db.scalar(select(func.count(User.id)).where(User.is_active.is_(True))) or 0
    verified_users = db.scalar(select(func.count(User.id)).where(User.email_verified.is_(True))) or 0
    conversations_count = db.scalar(select(func.count(Conversation.id))) or 0
    messages_count = db.scalar(select(func.count(Message.id))) or 0
    documents_count = db.scalar(select(func.count(Document.id))) or 0
    chunks_count = db.scalar(select(func.count(DocumentChunk.id))) or 0
    attachments_count = db.scalar(select(func.count(MessageAttachment.id))) or 0
    total_prompt_tokens = db.scalar(select(func.coalesce(func.sum(Message.prompt_tokens), 0))) or 0
    total_completion_tokens = db.scalar(select(func.coalesce(func.sum(Message.completion_tokens), 0))) or 0

    intent_rows = db.execute(
        select(Message.intent_label, func.count(Message.id))
        .where(Message.intent_label.is_not(None))
        .group_by(Message.intent_label)
        .order_by(func.count(Message.id).desc())
    ).all()
    intent_distribution = [NamedCount(label=str(lbl), count=int(cnt)) for lbl, cnt in intent_rows]

    model_rows = db.execute(
        select(Message.model_name, func.count(Message.id))
        .where(Message.role == "assistant", Message.model_name.is_not(None))
        .group_by(Message.model_name)
        .order_by(func.count(Message.id).desc())
    ).all()
    model_usage = [NamedCount(label=str(name), count=int(cnt)) for name, cnt in model_rows]

    # 14-day activity histogram (UTC dates)
    today = datetime.now(timezone.utc).date()
    start_date = today - timedelta(days=13)
    start_dt = datetime(start_date.year, start_date.month, start_date.day, tzinfo=timezone.utc)

    recent_msgs = db.execute(
        select(Message.created_at, Message.role).where(Message.created_at >= start_dt)
    ).all()

    buckets: dict[str, dict[str, int]] = defaultdict(lambda: {"user": 0, "assistant": 0})
    for created_at, role in recent_msgs:
        dt = created_at if created_at.tzinfo else created_at.replace(tzinfo=timezone.utc)
        key = dt.astimezone(timezone.utc).date().isoformat()
        if role == "user":
            buckets[key]["user"] += 1
        elif role == "assistant":
            buckets[key]["assistant"] += 1

    daily_activity: list[DailyActivityPoint] = []
    for offset in range(14):
        day_key = (start_date + timedelta(days=offset)).isoformat()
        daily_activity.append(
            DailyActivityPoint(
                date=day_key,
                user_messages=buckets[day_key]["user"],
                assistant_messages=buckets[day_key]["assistant"],
            )
        )

    return AdminOverviewResponse(
        totals=AdminTotals(
            users=int(users_count),
            active_users=int(active_users),
            verified_users=int(verified_users),
            conversations=int(conversations_count),
            messages=int(messages_count),
            documents=int(documents_count),
            document_chunks=int(chunks_count),
            attachments=int(attachments_count),
            total_prompt_tokens=int(total_prompt_tokens),
            total_completion_tokens=int(total_completion_tokens),
        ),
        intent_distribution=intent_distribution,
        model_usage=model_usage,
        daily_activity=daily_activity,
    )


@router.get("/users", response_model=list[AdminUserSummary], summary="List users with activity counts")
def admin_list_users(db: DBSessionDep, _admin: AdminUserDep) -> list[AdminUserSummary]:
    users = db.execute(select(User).order_by(User.created_at.desc())).scalars().all()

    conv_counts = dict(
        db.execute(
            select(Conversation.user_id, func.count(Conversation.id)).group_by(Conversation.user_id)
        ).all()
    )
    msg_counts = dict(
        db.execute(
            select(Message.user_id, func.count(Message.id)).group_by(Message.user_id)
        ).all()
    )
    doc_counts = dict(
        db.execute(
            select(Document.user_id, func.count(Document.id)).group_by(Document.user_id)
        ).all()
    )

    return [
        AdminUserSummary(
            id=u.id,
            email=u.email,
            display_name=u.display_name,
            role=u.role,  # type: ignore[arg-type]
            is_active=u.is_active,
            email_verified=u.email_verified,
            created_at=u.created_at,
            conversation_count=int(conv_counts.get(u.id, 0)),
            message_count=int(msg_counts.get(u.id, 0)),
            document_count=int(doc_counts.get(u.id, 0)),
        )
        for u in users
    ]


@router.patch(
    "/users/{user_id}",
    response_model=AdminUserSummary,
    summary="Update user role or active status",
)
def admin_update_user(
    user_id: str,
    payload: AdminUserUpdateRequest,
    db: DBSessionDep,
    admin: AdminUserDep,
) -> AdminUserSummary:
    user = db.execute(select(User).where(User.id == user_id)).scalar_one_or_none()
    if user is None:
        raise NotFoundError("User not found.")

    if user.id == admin.user_id:
        if payload.is_active is False:
            raise AppError(
                "You cannot deactivate your own admin account.",
                code="SELF_LOCKOUT_PREVENTED",
                status_code=400,
            )
        if payload.role == "user":
            raise AppError(
                "You cannot remove admin privileges from your own account.",
                code="SELF_LOCKOUT_PREVENTED",
                status_code=400,
            )

    if payload.role is not None:
        user.role = payload.role
    if payload.is_active is not None:
        user.is_active = payload.is_active
        if not payload.is_active:
            auth_service.revoke_all_user_sessions(db, user_id=user.id)

    db.commit()
    db.refresh(user)

    conv_count = db.scalar(select(func.count(Conversation.id)).where(Conversation.user_id == user.id)) or 0
    msg_count = db.scalar(select(func.count(Message.id)).where(Message.user_id == user.id)) or 0
    doc_count = db.scalar(select(func.count(Document.id)).where(Document.user_id == user.id)) or 0

    return AdminUserSummary(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        role=user.role,  # type: ignore[arg-type]
        is_active=user.is_active,
        email_verified=user.email_verified,
        created_at=user.created_at,
        conversation_count=int(conv_count),
        message_count=int(msg_count),
        document_count=int(doc_count),
    )
