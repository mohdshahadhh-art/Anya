"""Lightweight sliding-window in-memory rate limiter for auth endpoints.

NOTE: For multi-worker or multi-instance production deployments, replace the
in-memory bucket store with Redis.
"""

from __future__ import annotations

import threading
import time
from collections import defaultdict, deque

from fastapi import Request, status

from app.core.exceptions import AppError

_lock = threading.Lock()
_buckets: dict[str, deque[float]] = defaultdict(deque)


def check_rate_limit(
    key: str,
    *,
    max_requests: int = 12,
    window_seconds: int = 60,
) -> None:
    now = time.monotonic()
    cutoff = now - window_seconds

    with _lock:
        bucket = _buckets[key]
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= max_requests:
            raise AppError(
                "Too many requests. Please wait a moment and try again.",
                code="RATE_LIMITED",
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            )
        bucket.append(now)


def reset_rate_limits() -> None:
    """Test helper clearing in-memory buckets."""
    with _lock:
        _buckets.clear()


def client_rate_key(request: Request, action: str) -> str:
    client_host = request.client.host if request.client else "unknown"
    return f"{action}:{client_host}"
