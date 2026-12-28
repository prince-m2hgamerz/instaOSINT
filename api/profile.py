"""GET /api/profile?username=... — public profile header & highlights."""

from __future__ import annotations

import sys
from http.server import BaseHTTPRequestHandler
from pathlib import Path

API_DIR = Path(__file__).resolve().parent
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from _common import (  # noqa: E402
    make_client,
    parse_query,
    send_error_json,
    send_json,
    send_options,
    success_cache_header,
)
from api_client import utc_now_iso  # noqa: E402


class handler(BaseHTTPRequestHandler):
    def do_OPTIONS(self) -> None:
        send_options(self)

    def do_GET(self) -> None:
        query = parse_query(self.path)
        username = query.get("username", "")
        try:
            client = make_client()
            profile = client.get_profile(username)
        except Exception as exc:
            send_error_json(self, exc)
            return

        send_json(
            self,
            200,
            {
                "queried_username": profile.get("username") or username,
                "retrieved_at": utc_now_iso(),
                "profile": profile,
            },
            cache_control=success_cache_header(query),
        )

    def log_message(self, format: str, *args: object) -> None:  # pragma: no cover
        return
