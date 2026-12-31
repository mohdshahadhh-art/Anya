"""Per-user image attachment upload, private streaming, and deletion endpoints."""

from __future__ import annotations

from fastapi import APIRouter, File, Response, UploadFile, status
from sqlalchemy import select

from app.api.deps import CurrentUserDep, DBSessionDep
from app.core.config import get_settings
from app.core.exceptions import NotFoundError
from app.models.attachment import MessageAttachment
from app.schemas.message import AttachmentRead
from app.services import storage_service

router = APIRouter(prefix="/attachments", tags=["Attachments & Images"])


@router.post(
    "/image",
    response_model=AttachmentRead,
    status_code=status.HTTP_201_CREATED,
    summary="Upload and stage an image for Gemini multimodal understanding",
)
async def upload_image(
    db: DBSessionDep,
    current_user: CurrentUserDep,
    file: UploadFile = File(...),
) -> AttachmentRead:
    settings = get_settings()
    safe_name = storage_service.sanitize_display_filename(file.filename)
    data = await file.read()
    ext, detected_mime = storage_service.validate_image_upload(data, settings)

    storage_key = storage_service.save_user_file(
        settings,
        owner_id=current_user.user_id,
        category="images",
        ext=ext,
        data=data,
        content_type=detected_mime,
    )

    attachment = MessageAttachment(
        message_id=None,
        user_id=current_user.user_id,
        filename=safe_name,
        mime_type=detected_mime,
        size_bytes=len(data),
        storage_key=storage_key,
    )
    db.add(attachment)
    db.commit()
    db.refresh(attachment)
    return AttachmentRead.model_validate(attachment)


@router.get(
    "/{attachment_id}/content",
    summary="Serve an owner's image attachment securely",
)
def get_attachment_content(
    attachment_id: str,
    db: DBSessionDep,
    current_user: CurrentUserDep,
) -> Response:
    attachment = db.execute(
        select(MessageAttachment).where(
            MessageAttachment.id == attachment_id,
            MessageAttachment.user_id == current_user.user_id,
        )
    ).scalar_one_or_none()
    if attachment is None:
        raise NotFoundError("Attachment not found.")

    data = storage_service.read_user_file(get_settings(), attachment.storage_key)
    return Response(
        content=data,
        media_type=attachment.mime_type,
        headers={
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, max-age=3600",
        },
    )


@router.delete(
    "/{attachment_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete an owned staged image attachment",
)
def delete_attachment(
    attachment_id: str,
    db: DBSessionDep,
    current_user: CurrentUserDep,
) -> Response:
    attachment = db.execute(
        select(MessageAttachment).where(
            MessageAttachment.id == attachment_id,
            MessageAttachment.user_id == current_user.user_id,
        )
    ).scalar_one_or_none()
    if attachment is None:
        raise NotFoundError("Attachment not found.")

    storage_key = attachment.storage_key
    db.delete(attachment)
    db.commit()
    storage_service.delete_user_file(get_settings(), storage_key)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
