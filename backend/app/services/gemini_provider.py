"""Google Gemini API adapter using the official `google-genai` SDK."""

from __future__ import annotations

import logging
import re
from collections.abc import AsyncIterator

from app.core.config import Settings
from app.services.ai_provider import (
    AIProviderError,
    ProviderMessage,
    ProviderModelNotAllowedError,
    ProviderNotConfiguredError,
    StreamChunk,
)

logger = logging.getLogger("anya.gemini")

BASE_SYSTEM_INSTRUCTION = (
    "You are ANYA, an intelligent, calm, and helpful AI companion. "
    "Respond clearly using clean Markdown when helpful, include language tags on fenced code blocks, "
    "and be honest when you are unsure."
)

STYLE_INSTRUCTIONS: dict[str, str] = {
    "concise": "Prefer concise, direct answers without unnecessary filler.",
    "balanced": "Balance clarity, practicality, and appropriate depth.",
    "detailed": "Provide thorough, well-structured explanations with clear reasoning and examples.",
}


def build_system_instruction(
    *,
    response_style: str = "balanced",
    custom_instructions: str | None = None,
) -> str:
    parts = [BASE_SYSTEM_INSTRUCTION]
    style_hint = STYLE_INSTRUCTIONS.get(response_style)
    if style_hint:
        parts.append(style_hint)
    if custom_instructions and custom_instructions.strip():
        parts.append(f"User preferences:\n{custom_instructions.strip()}")
    return "\n\n".join(parts)


_NON_SPEECH_TAG_RE = re.compile(
    r"^\s*(?:<|\[|\()?\s*(?:noise|background\s+noise|static|silence|inaudible|no\s+speech|music|applause|cough|sigh|laughter|blank_audio)\s*(?:>|\]|\))?\s*$",
    re.IGNORECASE,
)


def _clean_transcript(raw_text: str) -> str:
    cleaned = raw_text.strip()
    if not cleaned or _NON_SPEECH_TAG_RE.match(cleaned):
        return ""
    # Strip leading/trailing inline non-speech markers if mixed with real words
    cleaned = re.sub(
        r"\s*(?:<|\[)(?:noise|background\s+noise|static|silence|inaudible|music)(?:>|\])\s*",
        " ",
        cleaned,
        flags=re.IGNORECASE,
    )
    return " ".join(cleaned.split()).strip()


class GeminiProvider:
    """Async streaming adapter for Google Gemini via `google-genai`."""

    def __init__(self, settings: Settings) -> None:
        self._api_key = (settings.gemini_api_key or "").strip()
        self._default_model = settings.gemini_default_model
        self._allowed_models = list(settings.gemini_allowed_models)
        if self._default_model not in self._allowed_models:
            self._allowed_models.insert(0, self._default_model)
        self._client = None

    @property
    def provider_name(self) -> str:
        return "google-gemini"

    @property
    def is_configured(self) -> bool:
        return bool(self._api_key)

    @property
    def default_model(self) -> str:
        return self._default_model

    @property
    def allowed_models(self) -> list[str]:
        return list(self._allowed_models)

    def validate_model(self, model: str | None) -> str:
        candidate = (model or self._default_model).strip()
        if candidate not in self._allowed_models:
            raise ProviderModelNotAllowedError(candidate)
        return candidate

    def _get_client(self):
        if not self.is_configured:
            raise ProviderNotConfiguredError()
        if self._client is None:
            from google import genai

            self._client = genai.Client(api_key=self._api_key)
        return self._client

    def _format_error(self, exc: Exception) -> str:
        """Convert SDK errors into safe client messages without leaking keys/internals."""
        raw = str(exc)
        if self._api_key and self._api_key in raw:
            raw = raw.replace(self._api_key, "[REDACTED]")
        lowered = raw.lower()
        if "api_key" in lowered or "api key" in lowered or "unauthenticated" in lowered or "401" in lowered:
            return "Gemini authentication failed. Verify that GEMINI_API_KEY is valid in your server .env file."
        if "quota" in lowered or "rate" in lowered or "429" in lowered or "resource_exhausted" in lowered:
            return "Gemini rate limit or quota reached. Please wait a moment and try again."
        if "not found" in lowered or "404" in lowered:
            return "The selected Gemini model is unavailable for this API key."
        return "Failed to generate a response from Google Gemini. Check backend logs for details."

    async def stream_response(
        self,
        messages: list[ProviderMessage],
        *,
        model: str | None = None,
        system_instruction: str | None = None,
    ) -> AsyncIterator[StreamChunk]:
        selected_model = self.validate_model(model)
        client = self._get_client()

        from google.genai import types

        contents: list[types.Content] = []
        for msg in messages:
            if msg.role == "system":
                continue
            parts: list[types.Part] = []
            for image in msg.images:
                parts.append(types.Part.from_bytes(data=image.data, mime_type=image.mime_type))
            if msg.content and msg.content.strip():
                parts.append(types.Part.from_text(text=msg.content))
            if not parts:
                continue
            gemini_role = "model" if msg.role == "assistant" else "user"
            contents.append(types.Content(role=gemini_role, parts=parts))

        if not contents:
            raise AIProviderError("Cannot send an empty conversation to Gemini.", code="EMPTY_PROMPT")

        config = types.GenerateContentConfig(
            system_instruction=system_instruction or BASE_SYSTEM_INSTRUCTION,
            temperature=0.7,
        )

        try:
            response_stream = await client.aio.models.generate_content_stream(
                model=selected_model,
                contents=contents,
                config=config,
            )
            async for chunk in response_stream:
                text = getattr(chunk, "text", None) or ""
                usage = getattr(chunk, "usage_metadata", None)
                prompt_tokens = getattr(usage, "prompt_token_count", None) if usage else None
                completion_tokens = getattr(usage, "candidates_token_count", None) if usage else None
                if text or prompt_tokens is not None or completion_tokens is not None:
                    yield StreamChunk(
                        text=text,
                        prompt_tokens=prompt_tokens,
                        completion_tokens=completion_tokens,
                    )
        except AIProviderError:
            raise
        except Exception as exc:
            logger.exception("Gemini streaming request failed (model=%s)", selected_model)
            raise AIProviderError(self._format_error(exc), code="GEMINI_REQUEST_FAILED") from exc

    async def transcribe_audio(
        self,
        *,
        data: bytes,
        mime_type: str,
        model: str | None = None,
    ) -> str:
        """Transcribe short recorded audio bytes using Gemini multimodal input."""
        selected_model = self.validate_model(model)
        client = self._get_client()

        from google.genai import types

        try:
            response = await client.aio.models.generate_content(
                model=selected_model,
                contents=[
                    types.Part.from_bytes(data=data, mime_type=mime_type),
                    types.Part.from_text(
                        text=(
                            "Transcribe ONLY the clear spoken human words in this audio. "
                            "Return plain transcript text with no quotes, timestamps, or commentary. "
                            "Do NOT output tags like <noise>, [silence], [inaudible], or [music] — "
                            "if there is only silence or background noise, return an empty string."
                        )
                    ),
                ],
                config=types.GenerateContentConfig(temperature=0.0),
            )
            return _clean_transcript(getattr(response, "text", None) or "")
        except AIProviderError:
            raise
        except Exception as exc:
            logger.exception("Gemini audio transcription failed (model=%s)", selected_model)
            raise AIProviderError(self._format_error(exc), code="GEMINI_TRANSCRIBE_FAILED") from exc
