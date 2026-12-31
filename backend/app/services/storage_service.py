"""Secure per-user file storage with magic-byte sniffing and path-traversal guards."""

from __future__ import annotations

import asyncio
import logging
import re
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Callable, TypeVar

from app.core.config import Settings
from app.core.exceptions import AppError

logger = logging.getLogger("anya.storage")
_T = TypeVar("_T")

_SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._ -]+")

ALLOWED_DOCUMENT_EXTENSIONS: dict[str, str] = {
    ".pdf": "application/pdf",
    ".txt": "text/plain",
    ".md": "text/markdown",
    ".csv": "text/csv",
    ".json": "application/json",
}

ALLOWED_IMAGE_EXTENSIONS: dict[str, str] = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
}


def sanitize_display_filename(raw_name: str | None) -> str:
    """Strip directory components and dangerous characters for safe DB display."""
    base = Path((raw_name or "file").replace("\\", "/")).name
    cleaned = _SAFE_FILENAME_RE.sub("_", base).strip(" .")
    if not cleaned:
        return "file"
    return cleaned[:200]


def sniff_image_mime(data: bytes) -> str | None:
    """Detect real image type from magic bytes (never trust client Content-Type)."""
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith((b"GIF87a", b"GIF89a")):
        return "image/gif"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def validate_document_upload(filename: str, data: bytes, settings: Settings) -> tuple[str, str]:
    """Validate document extension, size, and PDF magic header."""
    if not data:
        raise AppError("Uploaded file is empty.", code="EMPTY_FILE", status_code=400)
    if len(data) > settings.max_document_bytes:
        limit_mb = settings.max_document_bytes // (1024 * 1024)
        raise AppError(
            f"Document exceeds maximum allowed size ({limit_mb} MB).",
            code="FILE_TOO_LARGE",
            status_code=413,
        )

    ext = Path(filename).suffix.lower()
    mime_type = ALLOWED_DOCUMENT_EXTENSIONS.get(ext)
    if mime_type is None:
        raise AppError(
            "Unsupported document format. Allowed: PDF, TXT, MD, CSV, JSON.",
            code="UNSUPPORTED_FILE_TYPE",
            status_code=400,
        )

    if ext == ".pdf" and not data.lstrip().startswith(b"%PDF-"):
        raise AppError(
            "File does not appear to be a valid PDF document.",
            code="INVALID_PDF",
            status_code=400,
        )

    return ext, mime_type


def validate_image_upload(data: bytes, settings: Settings) -> tuple[str, str]:
    """Validate image size and real binary signature (rejects SVG/HTML/spoofed files)."""
    if not data:
        raise AppError("Uploaded image is empty.", code="EMPTY_FILE", status_code=400)
    if len(data) > settings.max_image_bytes:
        limit_mb = settings.max_image_bytes // (1024 * 1024)
        raise AppError(
            f"Image exceeds maximum allowed size ({limit_mb} MB).",
            code="FILE_TOO_LARGE",
            status_code=413,
        )

    detected_mime = sniff_image_mime(data)
    if detected_mime is None:
        raise AppError(
            "Unsupported or invalid image. Allowed: PNG, JPEG, WEBP, GIF.",
            code="UNSUPPORTED_IMAGE_TYPE",
            status_code=400,
        )

    ext_map = {
        "image/png": ".png",
        "image/jpeg": ".jpg",
        "image/webp": ".webp",
        "image/gif": ".gif",
    }
    return ext_map[detected_mime], detected_mime


def _resolve_safe_path(settings: Settings, storage_key: str) -> Path:
    root = settings.resolved_upload_dir
    target = (root / storage_key).resolve()
    if not target.is_relative_to(root):
        raise AppError("Invalid storage key.", code="INVALID_STORAGE_KEY", status_code=400)
    return target


def _run_blob_sync(fn: Callable[[], _T]) -> _T:
    """Run sync Vercel Blob SDK calls safely even if called from inside an event loop."""
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return fn()
    with ThreadPoolExecutor(max_workers=1) as pool:
        return pool.submit(fn).result()


def _validate_storage_key(storage_key: str) -> str:
    cleaned = storage_key.replace("\\", "/").lstrip("/")
    if not cleaned or ".." in cleaned.split("/"):
        raise AppError("Invalid storage key.", code="INVALID_STORAGE_KEY", status_code=400)
    return cleaned


def save_user_file(
    settings: Settings,
    *,
    owner_id: str,
    category: str,
    ext: str,
    data: bytes,
    content_type: str | None = None,
) -> str:
    """Persist bytes strictly under `<owner_id>/<category>/<uuid><ext>` (Blob or local disk)."""
    safe_owner = re.sub(r"[^A-Za-z0-9-]+", "", owner_id)
    safe_category = "images" if category == "images" else "documents"
    storage_key = f"{safe_owner}/{safe_category}/{uuid.uuid4().hex}{ext}"

    if settings.blob_configured:
        from vercel.blob import sync as blob

        def _put() -> str:
            uploaded = blob.put_blob(
                storage_key,
                data,
                access="private",
                content_type=content_type,
                add_random_suffix=False,
                allow_overwrite=True,
            )
            return uploaded.pathname or storage_key

        return _run_blob_sync(_put)

    path = _resolve_safe_path(settings, storage_key)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return storage_key


def read_user_file(settings: Settings, storage_key: str) -> bytes:
    safe_key = _validate_storage_key(storage_key)

    if settings.blob_configured:
        from vercel.blob import sync as blob

        def _get() -> bytes:
            result = blob.get_blob(safe_key, access="private")
            return result.body

        try:
            return _run_blob_sync(_get)
        except Exception as exc:
            logger.warning("Failed to read private blob (key=%s): %s", safe_key, exc)
            raise AppError("Stored file is no longer available.", code="FILE_MISSING", status_code=404) from exc

    path = _resolve_safe_path(settings, safe_key)
    if not path.is_file():
        raise AppError("Stored file is no longer available.", code="FILE_MISSING", status_code=404)
    return path.read_bytes()


def delete_user_file(settings: Settings, storage_key: str) -> None:
    safe_key = _validate_storage_key(storage_key)

    if settings.blob_configured:
        from vercel.blob import sync as blob

        try:
            _run_blob_sync(lambda: blob.delete_blob(safe_key))
        except Exception:
            logger.warning("Failed to delete private blob (key=%s)", safe_key)
        return

    try:
        path = _resolve_safe_path(settings, safe_key)
        if path.is_file():
            path.unlink()
    except Exception:
        logger.warning("Failed to delete stored file (key=%s)", safe_key)
