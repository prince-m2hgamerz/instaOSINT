"""GET /api/reels?username=...&after=...&limit=12 — paginated reels with counts."""

from __future__ import annotations

import sys
from http.server import BaseHTTPRequestHandler
from pathlib import Path

API_DIR = Path(__file__).resolve().parent
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from _common import (  # noqa: E402
    clamp_int,
    make_client,
    parse_query,
    send_error_json,
    send_json,
    send_options,
    success_cache_header,
)


class handler(BaseHTTPRequestHandler):
    def do_OPTIONS(self) -> None:
        send_options(self)

    def do_GET(self) -> None:
        query = parse_query(self.path)
        username = query.get("username", "")
        after = query.get("after") or None
        try:
            limit = clamp_int(query.get("limit"), default=12, minimum=1, maximum=36)
            client = make_client()
            payload = client.get_reels_page(username, after=after, limit=limit)
        except Exception as exc:
            send_error_json(self, exc)
            return

        send_json(self, 200, payload, cache_control=success_cache_header(query))

    def log_message(self, format: str, *args: object) -> None:  # pragma: no cover
        return
