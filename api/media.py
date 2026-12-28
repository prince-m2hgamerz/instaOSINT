"""GET /api/media?url=... — SSRF-safe image proxy for Instagram CDN assets."""

from __future__ import annotations

import ipaddress
import sys
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit

import requests

API_DIR = Path(__file__).resolve().parent
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from _common import parse_query, send_json, send_options  # noqa: E402
from api_client import USER_AGENT  # noqa: E402

ALLOWED_HOST_SUFFIXES = (".cdninstagram.com", ".fbcdn.net", ".instagram.com")
MAX_IMAGE_BYTES = 4 * 1024 * 1024  # stay safely below Vercel's 4.5 MB payload cap


def _is_allowed_media_url(raw_url: str) -> str:
    if not raw_url:
        raise ValueError("Missing url query parameter")
    parsed = urlsplit(raw_url)
    if parsed.scheme != "https":
        raise ValueError("Only https:// media URLs are supported")
    if parsed.username or parsed.password:
        raise ValueError("Credentials in media URL are not allowed")
    if parsed.port not in (None, 443):
        raise ValueError("Non-standard ports are not allowed")
    host = (parsed.hostname or "").lower().rstrip(".")
    if not host:
        raise ValueError("Invalid media URL hostname")
    try:
        ipaddress.ip_address(host)
    except ValueError:
        pass
    else:
        raise ValueError("IP literal URLs are not allowed")
    if not any(host.endswith(suffix) or host == suffix.lstrip(".") for suffix in ALLOWED_HOST_SUFFIXES):
        raise ValueError("Host is not an allowed Instagram CDN domain")
    return raw_url


class handler(BaseHTTPRequestHandler):
    def do_OPTIONS(self) -> None:
        send_options(self)

    def do_GET(self) -> None:
        query = parse_query(self.path)
        try:
            target_url = _is_allowed_media_url(query.get("url", ""))
        except ValueError as exc:
            send_json(self, 400, {"error": str(exc), "code": "INVALID_MEDIA_URL"})
            return

        try:
            resp = requests.get(
                target_url,
                headers={
                    "User-Agent": USER_AGENT,
                    "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
                },
                timeout=15,
                stream=True,
                allow_redirects=False,
            )
        except requests.RequestException as exc:
            send_json(self, 502, {"error": f"Media fetch failed: {exc}", "code": "MEDIA_FETCH_ERROR"})
            return

        try:
            if resp.status_code >= 400:
                send_json(
                    self,
                    502 if resp.status_code >= 500 else resp.status_code,
                    {"error": f"Upstream CDN returned HTTP {resp.status_code}", "code": "MEDIA_UPSTREAM_ERROR"},
                )
                return

            content_type = (resp.headers.get("Content-Type") or "").split(";", 1)[0].strip().lower()
            if not content_type.startswith("image/"):
                send_json(self, 415, {"error": "Upstream response is not an image", "code": "UNSUPPORTED_MEDIA"})
                return

            chunks = []
            total = 0
            for chunk in resp.iter_content(chunk_size=65536):
                if not chunk:
                    continue
                total += len(chunk)
                if total > MAX_IMAGE_BYTES:
                    send_json(self, 413, {"error": "Image exceeds 4 MB proxy limit", "code": "MEDIA_TOO_LARGE"})
                    return
                chunks.append(chunk)
            payload = b"".join(chunks)
        finally:
            resp.close()

        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(payload)

    def log_message(self, format: str, *args: object) -> None:  # pragma: no cover
        return
