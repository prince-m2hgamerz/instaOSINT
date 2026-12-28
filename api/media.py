"""GET /api/media?url=... — SSRF-safe image & ranged video proxy for Instagram CDN."""

from __future__ import annotations

import ipaddress
import re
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
MAX_PROXY_BYTES = 3_500_000  # stay safely below Vercel's 4.5 MB payload cap
RANGE_RE = re.compile(r"^bytes=(\d+)-(\d*)$")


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


def _bounded_range_header(raw_range: str | None) -> str | None:
    if not raw_range:
        return None
    match = RANGE_RE.match(raw_range.strip())
    if not match:
        return None
    start = int(match.group(1))
    end = int(match.group(2)) if match.group(2) else start + MAX_PROXY_BYTES - 1
    if end < start:
        return None
    if end - start + 1 > MAX_PROXY_BYTES:
        end = start + MAX_PROXY_BYTES - 1
    return f"bytes={start}-{end}"


def _safe_get_media(target_url: str, headers: dict[str, str]) -> tuple[requests.Response, str]:
    """Fetch an allowlisted CDN URL while validating every redirect target."""
    current_url = target_url
    resp: requests.Response | None = None
    for _ in range(4):
        resp = requests.get(
            current_url,
            headers=headers,
            timeout=20,
            stream=True,
            allow_redirects=False,
        )
        if resp.status_code in (301, 302, 303, 307, 308):
            location = resp.headers.get("Location") or ""
            resp.close()
            if not location:
                raise requests.RequestException("Empty redirect from CDN")
            current_url = _is_allowed_media_url(location)
            continue
        return resp, current_url
    if resp is not None:
        resp.close()
    raise requests.RequestException("Too many redirects from CDN")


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

        req_headers = {
            "User-Agent": USER_AGENT,
            "Accept": "*/*",
        }
        client_range = _bounded_range_header(self.headers.get("Range"))
        if client_range:
            req_headers["Range"] = client_range

        try:
            resp, resolved_url = _safe_get_media(target_url, req_headers)
        except ValueError as exc:
            send_json(self, 400, {"error": f"Disallowed CDN redirect: {exc}", "code": "INVALID_MEDIA_URL"})
            return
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
            is_image = content_type.startswith("image/")
            is_video = content_type.startswith("video/")
            if not (is_image or is_video):
                send_json(self, 415, {"error": "Upstream response is not supported media", "code": "UNSUPPORTED_MEDIA"})
                return

            # If a large video was requested without a Range header, retry with a bounded Range.
            if is_video and not client_range:
                content_length = int(resp.headers.get("Content-Length") or 0)
                if content_length > MAX_PROXY_BYTES:
                    resp.close()
                    req_headers["Range"] = f"bytes=0-{MAX_PROXY_BYTES - 1}"
                    resp, _ = _safe_get_media(resolved_url, req_headers)

            chunks = []
            total = 0
            for chunk in resp.iter_content(chunk_size=65536):
                if not chunk:
                    continue
                total += len(chunk)
                if total > MAX_PROXY_BYTES:
                    send_json(self, 413, {"error": "Media chunk exceeds proxy limit", "code": "MEDIA_TOO_LARGE"})
                    return
                chunks.append(chunk)
            payload = b"".join(chunks)
            status_out = 206 if resp.status_code == 206 else 200
            content_range = resp.headers.get("Content-Range")
        finally:
            resp.close()

        self.send_response(status_out)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Accept-Ranges", "bytes")
        if content_range and status_out == 206:
            self.send_header("Content-Range", content_range)
        self.send_header("Cache-Control", "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(payload)

    def log_message(self, format: str, *args: object) -> None:  # pragma: no cover
        return
