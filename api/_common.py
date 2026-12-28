"""Shared helpers for Vercel Python serverless handlers."""

from __future__ import annotations

import json
import sys
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from typing import Any, Dict, Optional
from urllib.parse import parse_qs, urlsplit

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from api_client import (  # noqa: E402
    APIError,
    ConfigError,
    InstagramClient,
    PAGE_SIZE,
    RateLimitedError,
    SessionRefreshError,
    UserNotFoundError,
    missing_config,
)


def parse_query(path: str) -> Dict[str, str]:
    """Return first value for each query parameter in ``path``."""
    parsed = urlsplit(path)
    raw = parse_qs(parsed.query, keep_blank_values=False)
    return {key: values[0] for key, values in raw.items() if values}


def clamp_int(
    raw: Optional[str],
    *,
    default: int = PAGE_SIZE,
    minimum: int = 0,
    maximum: int = 36,
) -> int:
    if raw is None or raw == "":
        return default
    try:
        value = int(raw)
    except ValueError as exc:
        raise ValueError(f"Expected an integer parameter, got {raw!r}") from exc
    return max(minimum, min(maximum, value))


def make_client() -> InstagramClient:
    """Create a serverless-tuned InstagramClient (fast enough for Vercel)."""
    return InstagramClient(timeout=20.0, min_delay=0.35, max_retries=2)


def _cors_headers(handler: BaseHTTPRequestHandler) -> None:
    handler.send_header("Access-Control-Allow-Origin", "*")
    handler.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
    handler.send_header("Access-Control-Allow-Headers", "Content-Type")


def send_options(handler: BaseHTTPRequestHandler) -> None:
    handler.send_response(204)
    _cors_headers(handler)
    handler.end_headers()


def send_json(
    handler: BaseHTTPRequestHandler,
    status: int,
    payload: Any,
    *,
    cache_control: str = "no-store",
) -> None:
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("Cache-Control", cache_control)
    handler.send_header("X-Content-Type-Options", "nosniff")
    _cors_headers(handler)
    handler.end_headers()
    handler.wfile.write(body)


def success_cache_header(query: Dict[str, str]) -> str:
    if query.get("fresh") in ("1", "true", "yes"):
        return "no-store"
    return "public, max-age=0, s-maxage=45, stale-while-revalidate=90"


def send_error_json(handler: BaseHTTPRequestHandler, exc: Exception) -> None:
    if isinstance(exc, ValueError):
        send_json(handler, 400, {"error": str(exc), "code": "INVALID_INPUT"})
        return
    if isinstance(exc, UserNotFoundError):
        send_json(handler, 404, {"error": str(exc), "code": "USER_NOT_FOUND"})
        return
    if isinstance(exc, RateLimitedError):
        send_json(handler, 429, {"error": str(exc), "code": "RATE_LIMITED"})
        return
    if isinstance(exc, ConfigError):
        send_json(
            handler,
            503,
            {
                "error": str(exc),
                "code": "CONFIG_ERROR",
                "missing_env": missing_config(),
            },
        )
        return
    if isinstance(exc, SessionRefreshError):
        send_json(handler, 502, {"error": str(exc), "code": "SESSION_REFRESH_FAILED"})
        return
    if isinstance(exc, APIError):
        send_json(handler, 502, {"error": str(exc), "code": "UPSTREAM_ERROR"})
        return
    send_json(handler, 500, {"error": f"Unexpected server error: {exc}", "code": "INTERNAL_ERROR"})
