"""AI provider interface and error hierarchy for live multimodal LLM adapters."""

from __future__ import annotations

from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from typing import Literal, Protocol


class AIProviderError(Exception):
    """Base error raised by AI provider adapters."""

    def __init__(self, message: str, *, code: str = "AI_PROVIDER_ERROR") -> None:
        super().__init__(message)
        self.message = message
        self.code = code


class ProviderNotConfiguredError(AIProviderError):
    def __init__(
        self,
        message: str = (
            "Google Gemini API key is not configured. Add GEMINI_API_KEY to your "
            "server .env file and restart the backend to enable live AI responses."
        ),
    ) -> None:
        super().__init__(message, code="AI_NOT_CONFIGURED")


class ProviderModelNotAllowedError(AIProviderError):
    def __init__(self, model: str) -> None:
        super().__init__(
            f"Model '{model}' is not permitted by server configuration.",
            code="MODEL_NOT_ALLOWED",
        )


@dataclass(frozen=True, slots=True)
class ProviderImage:
    data: bytes
    mime_type: str


@dataclass(frozen=True, slots=True)
class ProviderMessage:
    role: Literal["user", "assistant", "system"]
    content: str
    images: list[ProviderImage] = field(default_factory=list)


@dataclass(frozen=True, slots=True)
class StreamChunk:
    text: str = ""
    prompt_tokens: int | None = None
    completion_tokens: int | None = None


class AIProvider(Protocol):
    """Contract implemented by GeminiProvider (and test fakes in pytest)."""

    @property
    def provider_name(self) -> str: ...

    @property
    def is_configured(self) -> bool: ...

    @property
    def default_model(self) -> str: ...

    @property
    def allowed_models(self) -> list[str]: ...

    def validate_model(self, model: str | None) -> str: ...

    async def stream_response(
        self,
        messages: list[ProviderMessage],
        *,
        model: str | None = None,
        system_instruction: str | None = None,
    ) -> AsyncIterator[StreamChunk]: ...

    async def transcribe_audio(
        self,
        *,
        data: bytes,
        mime_type: str,
        model: str | None = None,
    ) -> str: ...
