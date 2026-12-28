"""GET /api/home_feed — public Instagram Home Feed (Stories, Posts/Reels, Suggestions)."""

from __future__ import annotations

import sys
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from typing import Any, Dict, List

API_DIR = Path(__file__).resolve().parent
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from _common import (  # noqa: E402
    parse_query,
    send_error_json,
    send_json,
    send_options,
)
from api_client import (  # noqa: E402
    ConfigError,
    InstagramClient,
    normalize_username,
    utc_now_iso,
)

DEFAULT_HOME_HANDLES = ["instagram", "nasa", "natgeo", "google", "spacex", "redbull"]


def _fetch_account_slice(handle: str) -> Dict[str, Any] | None:
    try:
        client = InstagramClient(timeout=15.0, min_delay=0.15, max_retries=1)
        return client.get_full_profile(handle, max_posts=4, max_reels=2)
    except ConfigError:
        raise
    except Exception:
        return None


def build_home_feed(handles: List[str]) -> Dict[str, Any]:
    with ThreadPoolExecutor(max_workers=min(6, max(1, len(handles)))) as pool:
        results = list(pool.map(_fetch_account_slice, handles))

    stories: List[Dict[str, Any]] = []
    suggestions: List[Dict[str, Any]] = []
    feed: List[Dict[str, Any]] = []
    seen_codes: set[str] = set()

    for report in results:
        if not report:
            continue
        profile = report.get("profile") or {}
        username = profile.get("username")
        if not username:
            continue

        owner = {
            "id": profile.get("id") or "",
            "username": username,
            "full_name": profile.get("full_name"),
            "profile_pic_url": profile.get("profile_pic_url"),
            "is_verified": bool(profile.get("is_verified")),
        }

        stories.append(
            {
                **owner,
                "has_story": bool((profile.get("latest_reel_media_unix") or 0) > 0 or (profile.get("highlights") or [])),
                "highlights_count": len(profile.get("highlights") or []),
            }
        )
        suggestions.append(
            {
                **owner,
                "follower_count": profile.get("follower_count"),
            }
        )

        for post in report.get("posts") or []:
            code = post.get("shortcode")
            if not code or code in seen_codes:
                continue
            seen_codes.add(code)
            feed.append({"kind": "post", "owner": owner, **post})

        for reel in report.get("reels") or []:
            code = reel.get("shortcode")
            if not code or code in seen_codes:
                continue
            seen_codes.add(code)
            feed.append({"kind": "reel", "owner": owner, **reel})

    feed.sort(key=lambda item: item.get("estimated_taken_at") or "", reverse=True)

    return {
        "retrieved_at": utc_now_iso(),
        "stories": stories,
        "feed": feed,
        "suggestions": suggestions,
    }


class handler(BaseHTTPRequestHandler):
    def do_OPTIONS(self) -> None:
        send_options(self)

    def do_GET(self) -> None:
        query = parse_query(self.path)
        raw_handles = query.get("usernames", "")
        handles: List[str] = []
        if raw_handles:
            for part in raw_handles.split(","):
                part = part.strip()
                if not part:
                    continue
                try:
                    norm = normalize_username(part)
                except ValueError:
                    continue
                if norm not in handles:
                    handles.append(norm)
                if len(handles) >= 6:
                    break

        if not handles:
            handles = list(DEFAULT_HOME_HANDLES)

        try:
            payload = build_home_feed(handles)
        except Exception as exc:
            send_error_json(self, exc)
            return

        cache = (
            "no-store"
            if query.get("fresh") in ("1", "true", "yes")
            else "public, max-age=0, s-maxage=120, stale-while-revalidate=300"
        )
        send_json(self, 200, payload, cache_control=cache)

    def log_message(self, format: str, *args: object) -> None:  # pragma: no cover
        return
