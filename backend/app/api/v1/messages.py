"""SSE streaming message endpoints with per-user RAG citations and multimodal vision."""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import AsyncIterator
from typing import Any

from fastapi import APIRouter, Request, status
from fastapi.responses import StreamingResponse

from app.api.deps import AIProviderDep, CurrentUserDep, DBSessionDep
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.db.session import SessionLocal
from app.schemas.document import DocumentSource
from app.schemas.message import (
    MessageCreate,
    MessageRead,
    RegenerateRequest,
    StopGenerationRequest,
)
from app.services import chat_service, rag_service
from app.services.intent_service import classify_intent
from app.services.ai_provider import (
    AIProvider,
    AIProviderError,
    ProviderMessage,
    ProviderModelNotAllowedError,
)
from app.services.gemini_provider import build_system_instruction

router = APIRouter(prefix="/conversations/{conversation_id}/messages", tags=["Messages"])
logger = logging.getLogger("anya.messages")

SSE_HEADERS = {
    "Cache-Control": "no-cache",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",
}


def _sse_event(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def _validate_model_or_400(provider: AIProvider, model_name: str | None) -> str:
    try:
        return provider.validate_model(model_name)
    except ProviderModelNotAllowedError as exc:
        raise AppError(
            exc.message,
            code=exc.code,
            status_code=status.HTTP_400_BAD_REQUEST,
        ) from exc


async def _stream_assistant_turn(
    *,
    request: Request,
    provider: AIProvider,
    owner_id: str,
    conversation_id: str,
    conversation_title: str,
    user_message_payload: dict[str, Any] | None,
    assistant_message_id: str,
    model_name: str,
    context_messages: list[ProviderMessage],
    system_instruction: str,
    sources: list[DocumentSource] | None = None,
) -> AsyncIterator[str]:
    accumulated: list[str] = []
    prompt_tokens: int | None = None
    completion_tokens: int | None = None

    yield _sse_event(
        "start",
        {
            "conversation_id": conversation_id,
            "conversation_title": conversation_title,
            "user_message": user_message_payload,
            "assistant_message_id": assistant_message_id,
            "model_name": model_name,
        },
    )

    if sources:
        yield _sse_event(
            "sources",
            {"sources": [s.model_dump() for s in sources]},
        )

    try:
        async for chunk in provider.stream_response(
            context_messages,
            model=model_name,
            system_instruction=system_instruction,
        ):
            if await request.is_disconnected():
                logger.info("Client disconnected mid-stream (msg=%s)", assistant_message_id)
                with SessionLocal() as db:
                    chat_service.finalize_assistant_message(
                        db,
                        owner_id,
                        assistant_message_id,
                        content="".join(accumulated),
                        status="stopped",
                        prompt_tokens=prompt_tokens,
                        completion_tokens=completion_tokens,
                    )
                return

            if chunk.prompt_tokens is not None:
                prompt_tokens = chunk.prompt_tokens
            if chunk.completion_tokens is not None:
                completion_tokens = chunk.completion_tokens

            if chunk.text:
                accumulated.append(chunk.text)
                yield _sse_event("delta", {"text": chunk.text})

        full_text = "".join(accumulated)
        with SessionLocal() as db:
            finalized = chat_service.finalize_assistant_message(
                db,
                owner_id,
                assistant_message_id,
                content=full_text,
                status="completed",
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
                preserve_stopped=True,
            )
            serialized = (
                MessageRead.model_validate(finalized).model_dump(mode="json")
                if finalized is not None
                else None
            )
        yield _sse_event("done", {"message": serialized})

    except asyncio.CancelledError:
        with SessionLocal() as db:
            chat_service.finalize_assistant_message(
                db,
                owner_id,
                assistant_message_id,
                content="".join(accumulated),
                status="stopped",
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
            )
        raise

    except AIProviderError as exc:
        partial = "".join(accumulated)
        error_text = partial if partial else exc.message
        with SessionLocal() as db:
            finalized = chat_service.finalize_assistant_message(
                db,
                owner_id,
                assistant_message_id,
                content=error_text,
                status="error",
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
                preserve_stopped=True,
            )
            serialized = (
                MessageRead.model_validate(finalized).model_dump(mode="json")
                if finalized is not None
                else None
            )
        yield _sse_event(
            "error",
            {
                "code": exc.code,
                "message": exc.message,
                "assistant_message": serialized,
            },
        )

    except Exception:
        logger.exception("Unexpected error during message stream (msg=%s)", assistant_message_id)
        fallback = "An unexpected error occurred while streaming the response."
        with SessionLocal() as db:
            finalized = chat_service.finalize_assistant_message(
                db,
                owner_id,
                assistant_message_id,
                content="".join(accumulated) or fallback,
                status="error",
                preserve_stopped=True,
            )
            serialized = (
                MessageRead.model_validate(finalized).model_dump(mode="json")
                if finalized is not None
                else None
            )
        yield _sse_event(
            "error",
            {
                "code": "STREAM_ERROR",
                "message": fallback,
                "assistant_message": serialized,
            },
        )


@router.post("/stream", summary="Send message with optional RAG docs/images and stream reply")
async def stream_message(
    conversation_id: str,
    payload: MessageCreate,
    request: Request,
    db: DBSessionDep,
    current_user: CurrentUserDep,
    provider: AIProviderDep,
) -> StreamingResponse:
    settings = get_settings()
    selected_model = _validate_model_or_400(provider, payload.model_name)
    user_settings = chat_service.get_or_create_settings(db, current_user.user_id)

    verified_doc_ids = chat_service.verify_owned_document_ids(
        db,
        current_user.user_id,
        payload.document_ids,
    )

    retrieved_sources: list[DocumentSource] = []
    rag_context = ""
    if verified_doc_ids or payload.use_documents:
        retrieved_sources = rag_service.retrieve_relevant_chunks(
            db,
            owner_id=current_user.user_id,
            query=payload.content,
            document_ids=verified_doc_ids or None,
            top_k=settings.rag_top_k,
        )
        if retrieved_sources:
            rag_context = rag_service.build_rag_prompt_context(
                db,
                owner_id=current_user.user_id,
                sources=retrieved_sources,
            )

    prediction = classify_intent(
        payload.content,
        has_documents=bool(verified_doc_ids or retrieved_sources),
        has_images=bool(payload.attachment_ids),
    )

    conv, user_msg, assistant_msg = chat_service.create_user_and_assistant_turn(
        db,
        current_user.user_id,
        conversation_id,
        user_content=payload.content,
        model_name=selected_model,
        attachment_ids=payload.attachment_ids,
        sources=retrieved_sources,
        intent_label=prediction.intent,
    )
    context_messages = chat_service.build_context_messages(
        db,
        current_user.user_id,
        conversation_id,
        exclude_message_id=assistant_msg.id,
        limit=settings.max_context_messages,
    )

    base_instruction = build_system_instruction(
        response_style=user_settings.response_style,
        custom_instructions=user_settings.system_instructions,
    )
    system_instruction = (
        f"{base_instruction}\n\n{rag_context}" if rag_context else base_instruction
    )
    user_message_payload = MessageRead.model_validate(user_msg).model_dump(mode="json")

    return StreamingResponse(
        _stream_assistant_turn(
            request=request,
            provider=provider,
            owner_id=current_user.user_id,
            conversation_id=conv.id,
            conversation_title=conv.title,
            user_message_payload=user_message_payload,
            assistant_message_id=assistant_msg.id,
            model_name=selected_model,
            context_messages=context_messages,
            system_instruction=system_instruction,
            sources=retrieved_sources,
        ),
        media_type="text/event-stream",
        headers=SSE_HEADERS,
    )


@router.post(
    "/{message_id}/regenerate/stream",
    summary="Regenerate an assistant message via SSE",
)
async def regenerate_message_stream(
    conversation_id: str,
    message_id: str,
    request: Request,
    db: DBSessionDep,
    current_user: CurrentUserDep,
    provider: AIProviderDep,
    payload: RegenerateRequest | None = None,
) -> StreamingResponse:
    settings = get_settings()
    selected_model = _validate_model_or_400(provider, payload.model_name if payload else None)
    user_settings = chat_service.get_or_create_settings(db, current_user.user_id)

    conv, target_msg, history = chat_service.reset_assistant_for_regenerate(
        db,
        current_user.user_id,
        conversation_id,
        message_id,
        model_name=selected_model,
    )
    bounded_history = history[-settings.max_context_messages :]

    # Preserve previously linked RAG citations on regenerate
    existing_sources: list[DocumentSource] = []
    rag_context = ""
    if target_msg.sources_json:
        try:
            raw_sources = json.loads(target_msg.sources_json)
            if isinstance(raw_sources, list):
                existing_sources = [DocumentSource.model_validate(s) for s in raw_sources]
                rag_context = rag_service.build_rag_prompt_context(
                    db,
                    owner_id=current_user.user_id,
                    sources=existing_sources,
                )
        except Exception:
            existing_sources = []

    base_instruction = build_system_instruction(
        response_style=user_settings.response_style,
        custom_instructions=user_settings.system_instructions,
    )
    system_instruction = (
        f"{base_instruction}\n\n{rag_context}" if rag_context else base_instruction
    )

    return StreamingResponse(
        _stream_assistant_turn(
            request=request,
            provider=provider,
            owner_id=current_user.user_id,
            conversation_id=conv.id,
            conversation_title=conv.title,
            user_message_payload=None,
            assistant_message_id=target_msg.id,
            model_name=selected_model,
            context_messages=bounded_history,
            system_instruction=system_instruction,
            sources=existing_sources,
        ),
        media_type="text/event-stream",
        headers=SSE_HEADERS,
    )


@router.post(
    "/{message_id}/stop",
    response_model=MessageRead,
    summary="Mark an active streaming assistant message as stopped",
)
def stop_generation(
    conversation_id: str,
    message_id: str,
    db: DBSessionDep,
    current_user: CurrentUserDep,
    payload: StopGenerationRequest | None = None,
) -> MessageRead:
    msg = chat_service.mark_message_stopped(
        db,
        current_user.user_id,
        conversation_id,
        message_id,
        partial_content=payload.partial_content if payload else None,
    )
    return MessageRead.model_validate(msg)
