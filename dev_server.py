#!/usr/bin/env python3
"""Local development HTTP server for the Vercel Python API routes.

Mounts the exact ``api/*.py`` handlers so ``vite`` (``npm run dev``) or a built
``dist/`` bundle can run locally without requiring the Vercel CLI.
"""

from __future__ import annotations

import mimetypes
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT_DIR = Path(__file__).resolve().parent
DIST_DIR = ROOT_DIR / "dist"
API_DIR = ROOT_DIR / "api"

if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from api import health, home_feed, item, media, posts, profile, reels, reels_feed, report  # noqa: E402

ROUTES = {
    "/api/health": health.handler,
    "/api/home_feed": home_feed.handler,
    "/api/report": report.handler,
    "/api/profile": profile.handler,
    "/api/posts": posts.handler,
    "/api/reels": reels.handler,
    "/api/reels_feed": reels_feed.handler,
    "/api/item": item.handler,
    "/api/media": media.handler,
}


class DevRouter(BaseHTTPRequestHandler):
    def _dispatch_api(self, method: str) -> bool:
        path = urlsplit(self.path).path.rstrip("/") or "/"
        target_cls = ROUTES.get(path)
        if target_cls is None:
            return False
        # Rebind handler class temporarily so BaseHTTPRequestHandler methods execute cleanly.
        self.__class__ = target_cls  # type: ignore[assignment]
        getattr(target_cls, method)(self)
        return True

    def do_OPTIONS(self) -> None:
        if not self._dispatch_api("do_OPTIONS"):
            self.send_error(404)

    def do_GET(self) -> None:
        if self._dispatch_api("do_GET"):
            return

        if DIST_DIR.is_dir():
            req_path = urlsplit(self.path).path.lstrip("/")
            candidate = (DIST_DIR / req_path).resolve()
            if req_path and candidate.is_file() and DIST_DIR.resolve() in candidate.parents:
                mime, _ = mimetypes.guess_type(str(candidate))
                data = candidate.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", mime or "application/octet-stream")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return
            index_file = DIST_DIR / "index.html"
            if index_file.is_file():
                data = index_file.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return

        self.send_error(404, "Route not found. Run 'npm run build' or 'npm run dev'.")


def main() -> None:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    server = ThreadingHTTPServer(("127.0.0.1", port), DevRouter)
    print(f"InstaOSINT local API server listening on http://127.0.0.1:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down.")
        server.server_close()


if __name__ == "__main__":
    main()
