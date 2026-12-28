"""Voice transcription endpoint powered by Google Gemini audio understanding."""

from __future__ import annotations

from fastapi import APIRouter, File, UploadFile
from pydantic import BaseModel

from app.api.deps import AIProviderDep, CurrentUserDep
from app.core.exceptions import AppError
from app.services.ai_provider import AIProviderError

router = APIRouter(prefix="/voice", tags=["Voice"])

MAX_AUDIO_BYTES = 10 * 1024 * 1024  # 10 MB
ALLOWED_AUDIO_MIMES = {
    "audio/webm",
    "audio/ogg",
    "audio/wav",
    "audio/x-wav",
    "audio/wave",
    "audio/mp4",
    "audio/m4a",
    "audio/x-m4a",
    "audio/mpeg",
    "audio/mp3",
    "audio/flac",
    "audio/aac",
}


class TranscribeResponse(BaseModel):
    text: str


@router.post(
    "/transcribe",
    response_model=TranscribeResponse,
    summary="Transcribe recorded microphone audio via Google Gemini",
)
async def transcribe_voice(
    _current_user: CurrentUserDep,
    provider: AIProviderDep,
    file: UploadFile = File(...),
) -> TranscribeResponse:
    raw_mime = (file.content_type or "audio/webm").split(";")[0].strip().lower()
    if raw_mime not in ALLOWED_AUDIO_MIMES:
        # Normalize common browser container label `video/webm` when mic-only recorder sends it
        if raw_mime == "video/webm":
            raw_mime = "audio/webm"
        else:
            raise AppError(
                f"Unsupported audio format ({raw_mime}).",
                code="UNSUPPORTED_AUDIO_TYPE",
                status_code=400,
            )

    data = await file.read()
    if not data:
        raise AppError("Recorded audio clip is empty.", code="EMPTY_AUDIO", status_code=400)
    if len(data) > MAX_AUDIO_BYTES:
        raise AppError("Audio clip exceeds the 10 MB limit.", code="FILE_TOO_LARGE", status_code=413)

    # Transcribed strictly in memory; raw voice audio is not stored on disk.
    try:
        text = await provider.transcribe_audio(data=data, mime_type=raw_mime)
    except AIProviderError as exc:
        raise AppError(exc.message, code=exc.code, status_code=503) from exc

    return TranscribeResponse(text=text)
