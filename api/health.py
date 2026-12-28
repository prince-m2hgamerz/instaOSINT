"""GET /api/health — deployment & configuration check."""

from __future__ import annotations

import sys
from http.server import BaseHTTPRequestHandler
from pathlib import Path

API_DIR = Path(__file__).resolve().parent
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from _common import missing_config, send_json, send_options  # noqa: E402


class handler(BaseHTTPRequestHandler):
    def do_OPTIONS(self) -> None:
        send_options(self)

    def do_GET(self) -> None:
        missing = missing_config()
        send_json(
            self,
            200,
            {
                "ok": len(missing) == 0,
                "configured": len(missing) == 0,
                "missing_env": missing,
                "runtime": "python",
                "endpoints": [
                    "/api/health",
                    "/api/home_feed",
                    "/api/report",
                    "/api/profile",
                    "/api/posts",
                    "/api/reels",
                    "/api/reels_feed",
                    "/api/item",
                    "/api/media",
                ],
            },
        )

    def log_message(self, format: str, *args: object) -> None:  # pragma: no cover
        return
