"""Per-user document upload, listing, RAG search, and deletion endpoints."""

from __future__ import annotations

import logging

from fastapi import APIRouter, File, Response, UploadFile, status
from sqlalchemy import select

from app.api.deps import CurrentUserDep, DBSessionDep
from app.core.config import get_settings
from app.core.exceptions import AppError, NotFoundError
from app.models.document import Document, DocumentChunk
from app.schemas.document import (
    DocumentSearchRequest,
    DocumentSearchResponse,
    DocumentSummary,
)
from app.services import rag_service, storage_service

router = APIRouter(prefix="/documents", tags=["Documents & RAG"])
logger = logging.getLogger("anya.documents")


@router.post(
    "",
    response_model=DocumentSummary,
    status_code=status.HTTP_201_CREATED,
    summary="Upload and index a document for per-user RAG",
)
async def upload_document(
    db: DBSessionDep,
    current_user: CurrentUserDep,
    file: UploadFile = File(...),
) -> DocumentSummary:
    settings = get_settings()
    safe_name = storage_service.sanitize_display_filename(file.filename)
    data = await file.read()
    ext, mime_type = storage_service.validate_document_upload(safe_name, data, settings)

    storage_key = storage_service.save_user_file(
        settings,
        owner_id=current_user.user_id,
        category="documents",
        ext=ext,
        data=data,
        content_type=mime_type,
    )

    doc = Document(
        user_id=current_user.user_id,
        filename=safe_name,
        mime_type=mime_type,
        size_bytes=len(data),
        storage_key=storage_key,
        status="processing",
    )
    db.add(doc)
    db.flush()

    try:
        pages, page_count = rag_service.extract_document_pages(
            ext=ext,
            data=data,
            settings=settings,
        )
        chunks = rag_service.chunk_pages(
            pages,
            chunk_size=settings.rag_chunk_size,
            overlap=settings.rag_chunk_overlap,
            max_chunks=settings.max_chunks_per_document,
        )
        if not chunks:
            doc.status = "failed"
            doc.page_count = page_count
            doc.chunk_count = 0
            doc.error_message = "No selectable text found in this document."
        else:
            for item in chunks:
                db.add(
                    DocumentChunk(
                        document_id=doc.id,
                        user_id=current_user.user_id,
                        chunk_index=item.chunk_index,
                        content=item.content,
                        page_number=item.page_number,
                        token_count=item.token_count,
                    )
                )
            doc.status = "ready"
            doc.page_count = page_count
            doc.chunk_count = len(chunks)
            doc.error_message = None

        db.commit()
        db.refresh(doc)
        return DocumentSummary.model_validate(doc)
    except AppError:
        db.rollback()
        storage_service.delete_user_file(settings, storage_key)
        raise
    except Exception as exc:
        db.rollback()
        storage_service.delete_user_file(settings, storage_key)
        logger.exception("Document ingestion failed (user=%s, file=%s)", current_user.user_id, safe_name)
        raise AppError(
            "Failed to process the uploaded document.",
            code="DOCUMENT_INGESTION_ERROR",
            status_code=500,
        ) from exc


@router.get("", response_model=list[DocumentSummary], summary="List user's uploaded documents")
def list_documents(db: DBSessionDep, current_user: CurrentUserDep) -> list[DocumentSummary]:
    rows = db.execute(
        select(Document)
        .where(Document.user_id == current_user.user_id)
        .order_by(Document.created_at.desc())
    ).scalars().all()
    return [DocumentSummary.model_validate(row) for row in rows]


@router.get("/{document_id}", response_model=DocumentSummary, summary="Get document metadata")
def get_document(
    document_id: str,
    db: DBSessionDep,
    current_user: CurrentUserDep,
) -> DocumentSummary:
    doc = db.execute(
        select(Document).where(
            Document.id == document_id,
            Document.user_id == current_user.user_id,
        )
    ).scalar_one_or_none()
    if doc is None:
        raise NotFoundError("Document not found.")
    return DocumentSummary.model_validate(doc)


@router.delete(
    "/{document_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete uploaded document and all chunks",
)
def delete_document(
    document_id: str,
    db: DBSessionDep,
    current_user: CurrentUserDep,
) -> Response:
    doc = db.execute(
        select(Document).where(
            Document.id == document_id,
            Document.user_id == current_user.user_id,
        )
    ).scalar_one_or_none()
    if doc is None:
        raise NotFoundError("Document not found.")

    storage_key = doc.storage_key
    db.delete(doc)
    db.commit()
    storage_service.delete_user_file(get_settings(), storage_key)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/search",
    response_model=DocumentSearchResponse,
    summary="Retrieve relevant chunks from user's documents (RAG preview)",
)
def search_documents(
    payload: DocumentSearchRequest,
    db: DBSessionDep,
    current_user: CurrentUserDep,
) -> DocumentSearchResponse:
    if payload.document_ids:
        owned_count = len(
            db.execute(
                select(Document.id).where(
                    Document.id.in_(payload.document_ids),
                    Document.user_id == current_user.user_id,
                )
            ).scalars().all()
        )
        if owned_count != len(set(payload.document_ids)):
            raise NotFoundError("One or more requested documents were not found.")

    sources = rag_service.retrieve_relevant_chunks(
        db,
        owner_id=current_user.user_id,
        query=payload.query,
        document_ids=payload.document_ids,
        top_k=payload.top_k,
    )
    return DocumentSearchResponse(query=payload.query, sources=sources)
