"""GET /api/item?shortcode=...&kind=post|reel — playable video & carousel detail."""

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


class handler(BaseHTTPRequestHandler):
    def do_OPTIONS(self) -> None:
        send_options(self)

    def do_GET(self) -> None:
        query = parse_query(self.path)
        shortcode = query.get("shortcode", "")
        kind = query.get("kind") or None
        try:
            client = make_client()
            detail = client.get_media_detail(shortcode, kind=kind)
        except Exception as exc:
            send_error_json(self, exc)
            return

        cache = "no-store" if query.get("fresh") in ("1", "true", "yes") else "public, max-age=0, s-maxage=120, stale-while-revalidate=300"
        send_json(self, 200, detail, cache_control=cache if cache else success_cache_header(query))

    def log_message(self, format: str, *args: object) -> None:  # pragma: no cover
        return
