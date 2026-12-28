#!/usr/bin/env python3
"""Instagram public-profile OSINT client (anonymous, no login required).

The client reproduces the GraphQL requests that instagram.com's web profile
pages send for logged-out visitors:

  * ``PolarisLoggedOutDesktopWWWProfileRootContentQuery``
        profile header: id, username, full name, bio, bio links, follower and
        following counts, verification/private flags, highlights, pronouns,
        Threads badge, linked Facebook info.
  * ``PolarisLoggedOutDesktopWWWProfilePostsTabContentQuery``
        recent feed posts (shortcode, caption, image, media type, author),
        paginated.
  * ``PolarisLoggedOutDesktopWWWProfileReelsTabContentQuery``
        recent reels with like / comment / play counts, paginated.

No account, cookie or token has to be supplied: the first page fetch bootstraps
an anonymous session (``csrftoken`` cookie + ``lsd`` token), the profile page
``og:description`` supplies the total post count, and the client transparently
refreshes the session whenever Instagram rejects it.

Configuration (web app id and persisted-query doc ids) is read from the
``.env`` file that sits next to this script.  See ``README.md``.
"""

from __future__ import annotations

import argparse
import datetime as _dt
import html as _html
import json
import os
import random
import re
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlsplit

import requests

# --------------------------------------------------------------------------- #
# Constants
# --------------------------------------------------------------------------- #

BASE_URL = "https://www.instagram.com"
GRAPHQL_URL = f"{BASE_URL}/api/graphql"
ENV_PATH = Path(__file__).resolve().with_name(".env")

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36"
)

# friendly name sent as fb_api_req_friendly_name for each persisted query
GRAPHQL_QUERIES = {
    "profile": "PolarisLoggedOutDesktopWWWProfileRootContentQuery",
    "posts": "PolarisLoggedOutDesktopWWWProfilePostsTabContentQuery",
    "reels": "PolarisLoggedOutDesktopWWWProfileReelsTabContentQuery",
}
# .env variable holding the doc_id for each query
DOC_ID_ENV_NAMES = {
    "profile": "INSTAGRAM_PROFILE_DOC_ID",
    "posts": "INSTAGRAM_POSTS_DOC_ID",
    "reels": "INSTAGRAM_REELS_DOC_ID",
}

USERNAME_RE = re.compile(r"^[A-Za-z0-9._]{1,30}$")
SHORTCODE_RE = re.compile(r"^[A-Za-z0-9_-]{4,64}$")
LSD_SCRIPT_RE = re.compile(r'<script id="__eqmc"[^>]*>(\{.*?\})</script>', re.DOTALL)
LSD_FALLBACK_RE = re.compile(r'"lsd"\s*:\s*"([A-Za-z0-9_-]+)"')
JSON_SCRIPT_RE = re.compile(r'<script[^>]*type="application/json"[^>]*>(.*?)</script>', re.DOTALL)

MEDIA_TYPE_NAMES = {1: "image", 2: "video", 8: "carousel"}
# Instagram media ids (pk) embed a millisecond timestamp in their top bits.
IG_ID_EPOCH_MS = 1314220021721
PAGE_SIZE = 12  # page size used by instagram.com's own web client
MAX_PAGES_SAFETY = 500


# --------------------------------------------------------------------------- #
# .env loading (no third-party dependency)
# --------------------------------------------------------------------------- #


def _read_env_file(path: Path) -> Dict[str, str]:
    """Parse a simple ``NAME=value`` .env file (missing file -> empty dict)."""
    values: Dict[str, str] = {}
    try:
        text = path.read_text(encoding="utf-8-sig")
    except OSError:
        return values
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        name, value = line.split("=", 1)
        name = name.strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        if name:
            values[name] = value
    return values


_ENV_FILE_VALUES = _read_env_file(ENV_PATH)


def get_config(name: str, default: str = "") -> str:
    """Return a config value.

    A name set in ``.env`` always wins; a process environment variable only
    fills in a name that the ``.env`` file does not set.
    """
    if name in _ENV_FILE_VALUES:
        return _ENV_FILE_VALUES[name] or default
    return os.environ.get(name, default)


def missing_config() -> List[str]:
    """Return any required configuration variable names that are unset."""
    required = ("INSTAGRAM_WEB_APP_ID", *DOC_ID_ENV_NAMES.values())
    return [name for name in required if not get_config(name)]


# --------------------------------------------------------------------------- #
# Errors
# --------------------------------------------------------------------------- #


class InstagramError(Exception):
    """Base class for every error raised by this module."""


class ConfigError(InstagramError):
    """A required value is missing from .env / the environment."""


class UserNotFoundError(InstagramError):
    """The requested username does not resolve to an Instagram profile."""


class SessionRefreshError(InstagramError):
    """The anonymous session (lsd token / cookies) could not be refreshed."""


class RateLimitedError(InstagramError):
    """Instagram answered with HTTP 429 (or an equivalent rate-limit signal)."""


class APIError(InstagramError):
    """Unexpected HTTP / GraphQL response from Instagram."""

    def __init__(self, message: str, errors: Optional[List[Any]] = None) -> None:
        super().__init__(message)
        self.errors = errors or []


# --------------------------------------------------------------------------- #
# Small parsing / formatting helpers
# --------------------------------------------------------------------------- #


def normalize_username(value: str) -> str:
    """Validate a username, ``@handle`` or profile URL and return it lower-cased."""
    text = (value or "").strip()
    if not text:
        raise ValueError("A username is required")
    if "instagram.com/" in text or text.lower().startswith("instagram.com/"):
        path = urlsplit(text if "://" in text else "https://" + text).path
        parts = [p for p in path.split("/") if p]
        if not parts or parts[0].lower() in ("accounts", "explore", "reel", "reels", "p", "stories", "tv"):
            raise ValueError(f"Could not find a profile username in URL: {value!r}")
        text = parts[0]
    text = text.strip().lstrip("@").strip()
    if not USERNAME_RE.match(text):
        raise ValueError(
            f"Invalid Instagram username {value!r}: use 1-30 letters, digits, periods or underscores"
        )
    return text.lower()


def normalize_shortcode(value: str) -> str:
    """Validate a post/reel shortcode or Instagram media URL and return the shortcode."""
    text = (value or "").strip()
    if not text:
        raise ValueError("A media shortcode is required")
    if "instagram.com/" in text or text.lower().startswith("instagram.com/"):
        path = urlsplit(text if "://" in text else "https://" + text).path
        parts = [p for p in path.split("/") if p]
        for idx, part in enumerate(parts):
            if part.lower() in ("p", "reel", "reels", "tv") and idx + 1 < len(parts):
                text = parts[idx + 1]
                break
    text = text.strip().strip("/")
    if not SHORTCODE_RE.match(text):
        raise ValueError(f"Invalid Instagram shortcode {value!r}")
    return text


def utc_now_iso() -> str:
    return _dt.datetime.now(_dt.timezone.utc).replace(microsecond=0).isoformat()


def iso_from_unix(timestamp: Any) -> Optional[str]:
    try:
        seconds = int(timestamp)
    except (TypeError, ValueError):
        return None
    if seconds <= 0:
        return None
    return _dt.datetime.fromtimestamp(seconds, _dt.timezone.utc).replace(microsecond=0).isoformat()


def estimate_taken_at(pk: Any) -> Optional[str]:
    """Estimate a media creation time (UTC ISO-8601) from its numeric id.

    Instagram media ids (``pk``) store a millisecond timestamp above the low
    23 bits.  This matches the date shown on Instagram to within a day
    (Instagram displays dates in a local timezone).
    """
    try:
        pk_int = int(pk)
    except (TypeError, ValueError):
        return None
    if pk_int <= 0:
        return None
    millis = (pk_int >> 23) + IG_ID_EPOCH_MS
    return _dt.datetime.fromtimestamp(millis / 1000.0, _dt.timezone.utc).replace(microsecond=0).isoformat()


def _parse_json_payload(text: str) -> Optional[Dict[str, Any]]:
    """Parse a GraphQL response body (tolerating a ``for (;;);`` prefix)."""
    text = (text or "").strip()
    if text.startswith("for (;;);"):
        text = text[len("for (;;);"):].lstrip()
    try:
        obj = json.loads(text)
    except (ValueError, TypeError):
        return None
    return obj if isinstance(obj, dict) else None


def _format_errors(errors: Any) -> List[str]:
    out: List[str] = []
    for err in errors or []:
        if not isinstance(err, dict):
            continue
        path = ".".join(str(p) for p in (err.get("path") or []))
        message = err.get("message") or err.get("summary") or json.dumps(err)
        out.append(f"{path}: {message}" if path else str(message))
    return out


def parse_og_meta(html_text: str) -> Dict[str, str]:
    """Extract the og:* meta tags of a profile page."""
    meta: Dict[str, str] = {}
    for prop in ("og:title", "og:description", "og:image", "og:url"):
        match = re.search(r'<meta\s+property="%s"\s+content="([^"]*)"' % re.escape(prop), html_text)
        if not match:
            match = re.search(r'<meta\s+content="([^"]*)"\s+property="%s"' % re.escape(prop), html_text)
        if match:
            meta[prop] = _html.unescape(match.group(1))
    return meta


def parse_post_count(description: Optional[str]) -> Tuple[Optional[int], Optional[str]]:
    """Pull the post count out of ``og:description``.

    Example: ``"104M Followers, 96 Following, 5,070 Posts - See Instagram ..."``
    -> ``(5070, "5,070 Posts")``.  Large counts may be abbreviated by Instagram.
    """
    if not description:
        return None, None
    head = description.split(" - ", 1)[0]
    match = re.search(r"([0-9][0-9.,]*\s*[KMB]?)\s+Posts?\b", head, re.IGNORECASE)
    if not match:
        return None, None
    raw = re.sub(r"\s+", "", match.group(1))
    suffix = raw[-1].upper() if raw[-1].upper() in ("K", "M", "B") else ""
    number = raw[:-1] if suffix else raw
    try:
        value = float(number.replace(",", ""))
    except ValueError:
        return None, match.group(0)
    multiplier = {"": 1, "K": 1_000, "M": 1_000_000, "B": 1_000_000_000}[suffix]
    return int(round(value * multiplier)), match.group(0)


def _extract_lsd(html_text: str) -> str:
    """Read the anonymous ``lsd`` token from a page's ``__eqmc`` JSON script."""
    match = LSD_SCRIPT_RE.search(html_text or "")
    if match:
        try:
            token = json.loads(match.group(1)).get("l") or ""
        except (ValueError, TypeError, AttributeError):
            token = ""
        if isinstance(token, str) and token:
            return token
    fallback = LSD_FALLBACK_RE.search(html_text or "")
    return fallback.group(1) if fallback else ""


def _media_type_name(media_type: Any) -> str:
    try:
        return MEDIA_TYPE_NAMES.get(int(media_type), "unknown")
    except (TypeError, ValueError):
        return "unknown"


def _author(user: Any) -> Optional[Dict[str, Any]]:
    if not isinstance(user, dict):
        return None
    return {"id": user.get("id"), "username": user.get("username")}


def _is_collaboration(author: Optional[Dict[str, Any]], profile_username: str) -> bool:
    if not author or not author.get("username"):
        return False
    return str(author["username"]).lower() != profile_username.lower()


def _normalize_profile(raw: Dict[str, Any], og: Dict[str, str]) -> Dict[str, Any]:
    username = raw.get("username") or ""
    post_count, post_count_text = parse_post_count(og.get("og:description"))

    highlights: List[Dict[str, Any]] = []
    highlight_conn = raw.get("lox_highlights_connection") or {}
    for edge in highlight_conn.get("edges") or []:
        node = (edge or {}).get("node") or {}
        if not node:
            continue
        highlights.append(
            {
                "id": node.get("id"),
                "title": node.get("title"),
                "cover_url": node.get("cover_media_cropped_thumbnail_url"),
                "owner_username": node.get("owner_username"),
            }
        )

    bio_links: List[Dict[str, Any]] = []
    for link in raw.get("bio_links") or []:
        if not isinstance(link, dict):
            continue
        bio_links.append(
            {
                "url": link.get("url"),
                "title": link.get("title") or None,
                "link_type": link.get("link_type"),
                "is_pinned": bool(link.get("is_pinned")),
                "link_id": link.get("link_id"),
            }
        )

    latest_reel = raw.get("latest_reel_media")
    return {
        "id": str(raw.get("pk") or raw.get("id") or ""),
        "username": username,
        "full_name": raw.get("full_name"),
        "biography": raw.get("biography"),
        "profile_url": f"{BASE_URL}/{username}/" if username else None,
        "profile_pic_url": raw.get("profile_pic_url"),
        "follower_count": raw.get("follower_count"),
        "following_count": raw.get("following_count"),
        "post_count": post_count,
        "post_count_text": post_count_text,
        "is_private": bool(raw.get("is_private")),
        "is_verified": bool(raw.get("is_verified")),
        "is_memorialized": bool(raw.get("is_memorialized")),
        "is_unpublished": bool(raw.get("is_unpublished")),
        "has_any_clips": bool(raw.get("has_any_clips")),
        "is_coppa_enforced": raw.get("is_coppa_enforced"),
        "latest_reel_media_unix": latest_reel,
        "latest_reel_media_iso": iso_from_unix(latest_reel),
        "bio_links": bio_links,
        "linked_facebook": raw.get("linked_fb_info"),
        "threads": {
            "badge_label": raw.get("text_post_app_badge_label"),
            "show_badge": bool(raw.get("show_text_post_app_badge")),
        },
        "pronouns": raw.get("pronouns") or [],
        "account_badges": raw.get("account_badges") or [],
        "highlights": highlights,
        "highlights_has_next_page": bool((highlight_conn.get("page_info") or {}).get("has_next_page")),
        "og_title": og.get("og:title"),
        "og_description": og.get("og:description"),
    }


def _normalize_post(node: Dict[str, Any], profile_username: str) -> Dict[str, Any]:
    pk = str(node.get("pk") or "")
    code = node.get("code")
    caption = node.get("caption")
    caption_text = caption.get("text") if isinstance(caption, dict) else (caption if isinstance(caption, str) else None)
    author = _author(node.get("user"))
    media_type = node.get("media_type")
    return {
        "id": pk,
        "shortcode": code,
        "url": f"{BASE_URL}/p/{code}/" if code else None,
        "type": node.get("__typename"),
        "media_type": media_type,
        "media_type_name": _media_type_name(media_type),
        "product_type": node.get("product_type"),
        "caption": caption_text,
        "accessibility_caption": node.get("accessibility_caption"),
        "image_url": node.get("display_uri"),
        "carousel_media_count": node.get("carousel_media_count"),
        "author": author,
        "is_collaboration": _is_collaboration(author, profile_username),
        "estimated_taken_at": estimate_taken_at(pk),
    }


def _normalize_reel(node: Dict[str, Any], profile_username: str) -> Dict[str, Any]:
    pk = str(node.get("pk") or "")
    code = node.get("code")
    author = _author(node.get("user"))
    pinned_ids = node.get("clips_tab_pinned_user_ids") or []
    return {
        "id": pk,
        "shortcode": code,
        "url": f"{BASE_URL}/reel/{code}/" if code else None,
        "type": node.get("__typename"),
        "product_type": node.get("product_type"),
        "image_url": node.get("display_uri"),
        "like_count": node.get("like_count"),
        "comment_count": node.get("comment_count"),
        "play_count": node.get("play_count"),
        "like_and_view_counts_disabled": bool(node.get("like_and_view_counts_disabled")),
        "is_pinned": bool(pinned_ids),
        "author": author,
        "is_collaboration": _is_collaboration(author, profile_username),
        "estimated_taken_at": estimate_taken_at(pk),
    }


def _page_summary(page_info: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "has_next_page": bool(page_info.get("has_next_page")),
        "end_cursor": page_info.get("end_cursor"),
    }


def _best_image_url(node: Dict[str, Any]) -> Optional[str]:
    candidates = ((node.get("image_versions2") or {}).get("candidates")) or []
    for cand in candidates:
        if isinstance(cand, dict) and cand.get("url"):
            return cand["url"]
    return node.get("display_uri")


def _extract_video_versions(node: Dict[str, Any]) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for item in node.get("video_versions") or []:
        if not isinstance(item, dict) or not item.get("url"):
            continue
        out.append(
            {
                "url": item["url"],
                "type": item.get("type"),
                "width": item.get("width"),
                "height": item.get("height"),
            }
        )
    return out


def _find_media_dict(obj: Any, shortcode: str) -> Optional[Dict[str, Any]]:
    if isinstance(obj, dict):
        if obj.get("code") == shortcode and (
            "video_versions" in obj or "carousel_media" in obj or "image_versions2" in obj
        ):
            return obj
        for value in obj.values():
            found = _find_media_dict(value, shortcode)
            if found is not None:
                return found
    elif isinstance(obj, list):
        for value in obj:
            found = _find_media_dict(value, shortcode)
            if found is not None:
                return found
    return None


def _extract_media_from_html(html_text: str, shortcode: str) -> Optional[Dict[str, Any]]:
    for match in JSON_SCRIPT_RE.finditer(html_text or ""):
        raw_json = match.group(1)
        if shortcode not in raw_json:
            continue
        if (
            "video_versions" not in raw_json
            and "carousel_media" not in raw_json
            and "image_versions2" not in raw_json
        ):
            continue
        try:
            parsed = json.loads(raw_json)
        except (ValueError, TypeError):
            continue
        found = _find_media_dict(parsed, shortcode)
        if found is not None:
            return found
    return None


def _find_key_recursive(obj: Any, key: str) -> Any:
    if isinstance(obj, dict):
        if key in obj:
            return obj[key]
        for value in obj.values():
            found = _find_key_recursive(value, key)
            if found is not None:
                return found
    elif isinstance(obj, list):
        for value in obj:
            found = _find_key_recursive(value, key)
            if found is not None:
                return found
    return None


def _extract_explore_reels_from_html(html_text: str) -> Dict[str, Any]:
    sections_raw: Optional[List[Any]] = None
    for match in JSON_SCRIPT_RE.finditer(html_text or ""):
        raw_json = match.group(1)
        if "popular_search_home_sections" not in raw_json:
            continue
        try:
            parsed = json.loads(raw_json)
        except (ValueError, TypeError):
            continue
        found = _find_key_recursive(parsed, "popular_search_home_sections")
        if isinstance(found, list):
            sections_raw = found
            break

    sections: List[Dict[str, str]] = []
    items: List[Dict[str, Any]] = []
    seen_codes: set[str] = set()

    for sec in sections_raw or []:
        if not isinstance(sec, dict):
            continue
        sec_id = str(sec.get("section") or "")
        sec_title = str(sec.get("display_title") or sec_id or "Trending")
        edges = ((sec.get("entries_connection") or {}).get("edges")) or []
        sec_count = 0

        for edge in edges:
            node = (edge or {}).get("node") or {}
            kw = node.get("keyword") or {}
            media = kw.get("featured_reel_media") or {}
            code = media.get("code")
            video_versions = _extract_video_versions(media)
            if not code or not video_versions or code in seen_codes:
                continue
            seen_codes.add(code)
            sec_count += 1
            items.append(
                {
                    "id": str(media.get("id") or media.get("pk") or code),
                    "shortcode": code,
                    "url": f"{BASE_URL}/reel/{code}/",
                    "image_url": kw.get("thumbnail_url"),
                    "video_url": video_versions[0]["url"],
                    "video_versions": video_versions,
                    "topic": kw.get("display_name") or kw.get("keyword_text"),
                    "keyword": kw.get("keyword_text"),
                    "media_count": kw.get("media_count"),
                    "section": sec_id,
                    "section_title": sec_title,
                    "rank": node.get("rank"),
                }
            )

        if sec_count > 0:
            sections.append({"id": sec_id, "title": sec_title})

    return {
        "retrieved_at": utc_now_iso(),
        "sections": sections,
        "items": items,
        "total": len(items),
    }


def _normalize_media_detail(raw: Dict[str, Any], canonical_url: str) -> Dict[str, Any]:
    pk = str(raw.get("pk") or "")
    code = raw.get("code")
    caption = raw.get("caption")
    caption_text = (
        caption.get("text")
        if isinstance(caption, dict)
        else (caption if isinstance(caption, str) else None)
    )
    video_versions = _extract_video_versions(raw)
    carousel_slides: List[Dict[str, Any]] = []
    for slide in raw.get("carousel_media") or []:
        if not isinstance(slide, dict):
            continue
        slide_videos = _extract_video_versions(slide)
        slide_media_type = slide.get("media_type")
        carousel_slides.append(
            {
                "id": str(slide.get("pk") or slide.get("id") or ""),
                "media_type": slide_media_type,
                "media_type_name": _media_type_name(slide_media_type),
                "image_url": _best_image_url(slide),
                "video_url": slide_videos[0]["url"] if slide_videos else None,
                "video_versions": slide_videos,
                "width": slide.get("original_width"),
                "height": slide.get("original_height"),
                "accessibility_caption": slide.get("accessibility_caption"),
            }
        )

    taken_at = raw.get("taken_at")
    location = raw.get("location")
    location_info = (
        {"id": location.get("pk"), "name": location.get("name")}
        if isinstance(location, dict) and location.get("name")
        else None
    )
    clips_meta = raw.get("clips_metadata") if isinstance(raw.get("clips_metadata"), dict) else {}
    music_info = clips_meta.get("music_info") if isinstance(clips_meta.get("music_info"), dict) else None
    orig_sound = clips_meta.get("original_sound_info") if isinstance(clips_meta.get("original_sound_info"), dict) else None
    audio_info = None
    if music_info and isinstance(music_info.get("music_asset_info"), dict):
        asset = music_info["music_asset_info"]
        consumption = music_info.get("music_consumption_info") or {}
        audio_info = {
            "title": asset.get("title"),
            "artist": asset.get("display_artist"),
            "is_original": False,
            "is_trending": bool(consumption.get("is_trending_in_clips")),
        }
    elif orig_sound:
        ig_artist = orig_sound.get("ig_artist") if isinstance(orig_sound.get("ig_artist"), dict) else {}
        audio_info = {
            "title": orig_sound.get("original_audio_title") or "Original audio",
            "artist": ig_artist.get("username"),
            "is_original": True,
            "is_trending": False,
        }

    raw_user = raw.get("user") if isinstance(raw.get("user"), dict) else None
    author_info = (
        {
            "id": str(raw_user.get("pk") or raw_user.get("id") or ""),
            "username": raw_user.get("username"),
            "full_name": raw_user.get("full_name"),
            "profile_pic_url": raw_user.get("profile_pic_url") or raw_user.get("profile_image_uri"),
            "is_verified": bool(raw_user.get("is_verified")),
        }
        if raw_user and raw_user.get("username")
        else None
    )

    media_type = raw.get("media_type")
    return {
        "id": pk,
        "shortcode": code,
        "url": canonical_url,
        "media_type": media_type,
        "media_type_name": _media_type_name(media_type),
        "product_type": raw.get("product_type"),
        "author": author_info,
        "image_url": _best_image_url(raw),
        "video_url": video_versions[0]["url"] if video_versions else None,
        "video_versions": video_versions,
        "has_audio": raw.get("has_audio"),
        "audio": audio_info,
        "width": raw.get("original_width"),
        "height": raw.get("original_height"),
        "caption": caption_text,
        "accessibility_caption": raw.get("accessibility_caption"),
        "like_count": raw.get("like_count"),
        "comment_count": raw.get("comment_count"),
        "like_and_view_counts_disabled": bool(raw.get("like_and_view_counts_disabled")),
        "taken_at_unix": taken_at,
        "taken_at_iso": iso_from_unix(taken_at) or estimate_taken_at(pk),
        "location": location_info,
        "carousel_media": carousel_slides,
    }


# --------------------------------------------------------------------------- #
# Client
# --------------------------------------------------------------------------- #


class InstagramClient:
    """Anonymous (logged-out) Instagram web client for public profile data.

    Parameters
    ----------
    app_id, doc_ids:
        Optional overrides for the values loaded from ``.env``.
    timeout:
        Per-request timeout in seconds.
    min_delay:
        Minimum pause between consecutive HTTP requests (politeness / rate
        limiting).  Applies to retries and pagination as well.
    max_retries:
        How many times a failed request is retried (including one automatic
        anonymous-session refresh when Instagram rejects the lsd/csrf token).
    session:
        Optional pre-built ``requests.Session``.
    """

    def __init__(
        self,
        *,
        app_id: Optional[str] = None,
        doc_ids: Optional[Dict[str, str]] = None,
        timeout: float = 30.0,
        min_delay: float = 0.75,
        max_retries: int = 3,
        session: Optional[requests.Session] = None,
    ) -> None:
        self.app_id = app_id if app_id is not None else get_config("INSTAGRAM_WEB_APP_ID")
        self.doc_ids: Dict[str, str] = {
            kind: get_config(env_name) for kind, env_name in DOC_ID_ENV_NAMES.items()
        }
        if doc_ids:
            self.doc_ids.update({k: v for k, v in doc_ids.items() if v})

        missing = []
        if not self.app_id:
            missing.append("INSTAGRAM_WEB_APP_ID")
        missing.extend(env_name for kind, env_name in DOC_ID_ENV_NAMES.items() if not self.doc_ids.get(kind))
        if missing:
            raise ConfigError(
                "Missing configuration value(s): "
                + ", ".join(missing)
                + f". Add them to {ENV_PATH} (see .env.example)."
            )

        self.timeout = float(timeout)
        self.min_delay = max(0.0, float(min_delay))
        self.max_retries = max(0, int(max_retries))
        self.session = session or requests.Session()
        self.session.headers.update(self._document_headers())

        self._lsd: str = ""
        self._last_request_ts: float = 0.0

    # ------------------------------------------------------------------ #
    # Session handling / automatic re-authentication
    # ------------------------------------------------------------------ #

    @staticmethod
    def _document_headers() -> Dict[str, str]:
        """Headers a browser sends when navigating to an instagram.com page."""
        return {
            "user-agent": USER_AGENT,
            "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
            "accept-language": "en-US,en;q=0.9",
            "sec-ch-ua": '"Google Chrome";v="159", "Not/A)Brand";v="8", "Chromium";v="159"',
            "sec-ch-ua-mobile": "?0",
            "sec-ch-ua-platform": '"Windows"',
            "sec-fetch-dest": "document",
            "sec-fetch-mode": "navigate",
            "sec-fetch-site": "none",
            "upgrade-insecure-requests": "1",
        }

    def _cookie(self, name: str) -> str:
        """Return a cookie value from the jar (avoids CookieConflictError)."""
        for cookie in self.session.cookies:
            if cookie.name == name and cookie.value:
                return cookie.value
        return ""

    def _absorb_html(self, html_text: str) -> None:
        token = _extract_lsd(html_text)
        if token:
            self._lsd = token

    def _throttle(self) -> None:
        if self.min_delay <= 0:
            return
        wait = self.min_delay - (time.time() - self._last_request_ts)
        if wait > 0:
            time.sleep(wait)

    def _backoff_seconds(self, attempt: int, retry_after: Optional[str] = None) -> float:
        if retry_after:
            try:
                return min(60.0, max(0.0, float(retry_after)))
            except (TypeError, ValueError):
                pass
        base = max(2.0, self.min_delay * 2)
        return min(60.0, base * (2 ** attempt) + random.uniform(0.0, 0.75))

    def _refresh_session(self) -> None:
        """Fetch the homepage to renew the anonymous cookies + ``lsd`` token."""
        self._throttle()
        try:
            resp = self.session.get(f"{BASE_URL}/", headers=self._document_headers(), timeout=self.timeout)
        finally:
            self._last_request_ts = time.time()
        if resp.status_code == 429:
            raise RateLimitedError("Instagram rate-limited the session refresh (HTTP 429)")
        if resp.status_code >= 400:
            raise SessionRefreshError(f"Homepage request failed with HTTP {resp.status_code}")
        self._absorb_html(resp.content.decode("utf-8", errors="replace"))
        if not self._lsd or not self._cookie("csrftoken"):
            raise SessionRefreshError("Could not obtain an anonymous session (lsd token / csrftoken) from instagram.com")

    def _ensure_session(self) -> None:
        if not self._lsd or not self._cookie("csrftoken"):
            self._refresh_session()

    # ------------------------------------------------------------------ #
    # Low-level HTTP
    # ------------------------------------------------------------------ #

    def get_profile_page_meta(self, username: str) -> Dict[str, str]:
        """GET ``instagram.com/<username>/`` (HTML) and return its og:* meta tags.

        Side effects: renews the anonymous cookies and the ``lsd`` token from
        the page, so every profile lookup starts from a fresh session.
        """
        username = normalize_username(username)
        url = f"{BASE_URL}/{username}/"
        attempts = self.max_retries + 1
        last_error: Optional[InstagramError] = None

        for attempt in range(attempts):
            self._throttle()
            try:
                resp = self.session.get(url, headers=self._document_headers(), timeout=self.timeout)
            except requests.RequestException as exc:
                self._last_request_ts = time.time()
                last_error = APIError(f"Network error while fetching the profile page: {exc}")
                if attempt + 1 < attempts:
                    time.sleep(self._backoff_seconds(attempt))
                continue
            self._last_request_ts = time.time()
            status = resp.status_code

            if status == 429:
                last_error = RateLimitedError(
                    "Instagram rate-limited the profile page request (HTTP 429); "
                    "wait a few minutes or increase --min-delay."
                )
                if attempt + 1 < attempts:
                    time.sleep(self._backoff_seconds(attempt, resp.headers.get("Retry-After")))
                continue
            if status == 404:
                raise UserNotFoundError(f"No Instagram profile found for '{username}'")
            if status >= 500:
                last_error = APIError(f"Instagram server error on the profile page (HTTP {status})")
                if attempt + 1 < attempts:
                    time.sleep(self._backoff_seconds(attempt))
                continue
            if status >= 400:
                raise APIError(f"Profile page request failed (HTTP {status})")

            text = resp.content.decode("utf-8", errors="replace")
            self._absorb_html(text)
            return parse_og_meta(text)

        assert last_error is not None
        raise last_error

    def _gql(self, kind: str, variables: Dict[str, Any], referer: str) -> Tuple[Dict[str, Any], List[str]]:
        """POST a persisted GraphQL query and return ``(data, warnings)``.

        * Stale anonymous session (missing ``data`` / HTTP 400/401/403) ->
          refresh cookies + lsd token and retry.
        * HTTP 429 / 5xx / network errors -> exponential backoff and retry.
        * Partial field errors (``errors`` next to usable ``data``) are
          returned as warnings instead of failing the whole request.
        """
        name = GRAPHQL_QUERIES[kind]
        doc_id = self.doc_ids[kind]
        if not doc_id:
            raise ConfigError(f"{DOC_ID_ENV_NAMES[kind]} is not configured in {ENV_PATH}")

        attempts = self.max_retries + 1
        last_error: Optional[InstagramError] = None

        for attempt in range(attempts):
            self._ensure_session()
            body = {
                "av": "0",
                "__d": "www",
                "__user": "0",
                "__a": "1",
                "__req": str(attempt + 1),
                "dpr": "1",
                "__ccg": "GOOD",
                "__comet_req": "7",
                "lsd": self._lsd,
                "fb_api_caller_class": "RelayModern",
                "fb_api_req_friendly_name": name,
                "variables": json.dumps(variables, separators=(",", ":")),
                "server_timestamps": "true",
                "doc_id": doc_id,
            }
            headers = {
                "content-type": "application/x-www-form-urlencoded",
                "x-ig-app-id": self.app_id,
                "x-csrftoken": self._cookie("csrftoken"),
                "x-fb-friendly-name": name,
                "x-fb-lsd": self._lsd,
                "origin": BASE_URL,
                "referer": referer,
                "accept": "*/*",
                "sec-fetch-dest": "empty",
                "sec-fetch-mode": "cors",
                "sec-fetch-site": "same-origin",
            }

            self._throttle()
            try:
                resp = self.session.post(GRAPHQL_URL, headers=headers, data=body, timeout=self.timeout)
            except requests.RequestException as exc:
                self._last_request_ts = time.time()
                last_error = APIError(f"Network error while calling Instagram GraphQL: {exc}")
                if attempt + 1 < attempts:
                    time.sleep(self._backoff_seconds(attempt))
                continue
            self._last_request_ts = time.time()
            status = resp.status_code
            text = resp.content.decode("utf-8", errors="replace")

            if status == 429:
                last_error = RateLimitedError(
                    "Instagram rate-limited the request (HTTP 429); "
                    "wait a few minutes or increase --min-delay."
                )
                if attempt + 1 < attempts:
                    time.sleep(self._backoff_seconds(attempt, resp.headers.get("Retry-After")))
                continue
            if status >= 500:
                last_error = APIError(f"Instagram server error (HTTP {status})")
                if attempt + 1 < attempts:
                    time.sleep(self._backoff_seconds(attempt))
                continue

            payload = _parse_json_payload(text)

            if status in (400, 401, 403) or payload is None or "data" not in payload:
                # Typically a stale lsd token / csrf cookie ("Your Request Couldn't
                # be Processed"), an HTML login wall, or an expired anonymous
                # session.  Renew the session and try again.
                detail = ""
                if payload is not None:
                    detail = str(payload.get("errorSummary") or "") or "; ".join(_format_errors(payload.get("errors")))
                if not detail:
                    detail = text[:160].strip() or "unexpected response"
                last_error = APIError(f"Instagram rejected the request (HTTP {status}): {detail}")
                if attempt + 1 < attempts:
                    try:
                        self._refresh_session()
                    except InstagramError as exc:
                        last_error = SessionRefreshError(f"Automatic session refresh failed: {exc}")
                        time.sleep(self._backoff_seconds(attempt))
                continue

            data = payload.get("data") or {}
            errors = payload.get("errors") or []
            if not data:
                message = "Instagram GraphQL returned no data"
                formatted = _format_errors(errors)
                if formatted:
                    message += ": " + "; ".join(formatted)
                raise APIError(message, errors)
            return data, _format_errors(errors)

        assert last_error is not None
        raise last_error

    # ------------------------------------------------------------------ #
    # Endpoint: profile root query
    # ------------------------------------------------------------------ #

    def _fetch_profile(self, username: str) -> Tuple[Optional[Dict[str, Any]], List[str]]:
        data, warnings = self._gql("profile", {"username": username}, referer=f"{BASE_URL}/{username}/")
        raw = data.get("xig_user_by_username")
        return (raw if isinstance(raw, dict) else None), warnings

    def get_profile(self, username: str) -> Dict[str, Any]:
        """Return public profile information for ``username``.

        Raises :class:`UserNotFoundError` when no such profile exists.
        """
        username = normalize_username(username)
        og = self.get_profile_page_meta(username)
        raw, warnings = self._fetch_profile(username)
        if not raw:
            raise UserNotFoundError(f"No Instagram profile found for '{username}'")
        profile = _normalize_profile(raw, og)
        if warnings:
            profile["field_errors"] = warnings
        return profile

    # ------------------------------------------------------------------ #
    # Endpoints: posts tab / reels tab (paginated)
    # ------------------------------------------------------------------ #

    def _collect(
        self,
        kind: str,
        username: str,
        limit: Optional[int],
        after: Optional[str] = None,
    ) -> Tuple[List[Dict[str, Any]], Dict[str, Any], List[str]]:
        """Page through the posts or reels tab until ``limit`` items / the end."""
        items: List[Dict[str, Any]] = []
        warnings: List[str] = []
        page_info: Dict[str, Any] = {}
        pages = 0

        while True:
            if kind == "posts":
                variables: Dict[str, Any] = {
                    "first": PAGE_SIZE,
                    "username": username,
                    "__relay_internal__pv__PolarisSEOIsCrawlerrelayprovider": False,
                }
                referer = f"{BASE_URL}/{username}/"
            else:
                variables = {"first": PAGE_SIZE, "username": username}
                referer = f"{BASE_URL}/{username}/reels/"
            if after:
                variables["after"] = after

            data, page_warnings = self._gql(kind, variables, referer=referer)
            warnings.extend(page_warnings)

            user = data.get("xig_user_by_username") or {}
            if kind == "posts":
                connection = user.get("polaris_ordered_timeline_connection") or {}
                normalize = _normalize_post
            else:
                connection = user.get("polaris_clips_connection") or {}
                normalize = _normalize_reel

            for edge in connection.get("edges") or []:
                node = (edge or {}).get("node")
                if node:
                    items.append(normalize(node, username))

            page_info = connection.get("page_info") or {}
            after = page_info.get("end_cursor")
            pages += 1

            if limit is not None and len(items) >= limit:
                break
            if not page_info.get("has_next_page") or not after:
                break
            if pages >= MAX_PAGES_SAFETY:
                warnings.append(f"{kind}: stopped after {MAX_PAGES_SAFETY} pages")
                break

        if limit is not None:
            items = items[:limit]
        return items, page_info, warnings

    def get_posts(self, username: str, limit: Optional[int] = PAGE_SIZE) -> List[Dict[str, Any]]:
        """Return recent feed posts of ``username`` (``limit=None`` -> all pages)."""
        items, _page, _warnings = self._collect("posts", normalize_username(username), limit)
        return items

    def get_reels(self, username: str, limit: Optional[int] = PAGE_SIZE) -> List[Dict[str, Any]]:
        """Return recent reels of ``username`` (``limit=None`` -> all pages)."""
        items, _page, _warnings = self._collect("reels", normalize_username(username), limit)
        return items

    def _get_tab_page(
        self, kind: str, username: str, *, after: Optional[str] = None, limit: int = PAGE_SIZE
    ) -> Dict[str, Any]:
        clean_username = normalize_username(username)
        clamped_limit = max(1, int(limit))
        items, page_info, warnings = self._collect(kind, clean_username, clamped_limit, after=after)
        return {
            "username": clean_username,
            "items": items,
            "pagination": _page_summary(page_info),
            "warnings": warnings,
        }

    def get_posts_page(
        self, username: str, *, after: Optional[str] = None, limit: int = PAGE_SIZE
    ) -> Dict[str, Any]:
        """Return one paginated slice of feed posts plus ``pagination`` metadata."""
        return self._get_tab_page("posts", username, after=after, limit=limit)

    def get_reels_page(
        self, username: str, *, after: Optional[str] = None, limit: int = PAGE_SIZE
    ) -> Dict[str, Any]:
        """Return one paginated slice of reels plus ``pagination`` metadata."""
        return self._get_tab_page("reels", username, after=after, limit=limit)

    def get_media_detail(self, shortcode: str, kind: Optional[str] = None) -> Dict[str, Any]:
        """Fetch playable video URLs, carousel slides, and metadata for a post/reel."""
        code = normalize_shortcode(shortcode)
        prefix = "reel" if kind == "reel" else "p"
        candidate_urls = [f"{BASE_URL}/{prefix}/{code}/"]
        alt_prefix = "p" if prefix == "reel" else "reel"
        candidate_urls.append(f"{BASE_URL}/{alt_prefix}/{code}/")

        attempts = self.max_retries + 1
        last_error: Optional[InstagramError] = None

        for url in candidate_urls:
            for attempt in range(attempts):
                self._throttle()
                try:
                    resp = self.session.get(url, headers=self._document_headers(), timeout=self.timeout)
                except requests.RequestException as exc:
                    self._last_request_ts = time.time()
                    last_error = APIError(f"Network error while fetching media page: {exc}")
                    if attempt + 1 < attempts:
                        time.sleep(self._backoff_seconds(attempt))
                    continue
                self._last_request_ts = time.time()
                status = resp.status_code

                if status == 429:
                    last_error = RateLimitedError("Instagram rate-limited the media page request (HTTP 429)")
                    if attempt + 1 < attempts:
                        time.sleep(self._backoff_seconds(attempt, resp.headers.get("Retry-After")))
                    continue
                if status == 404:
                    break
                if status >= 500:
                    last_error = APIError(f"Instagram server error on media page (HTTP {status})")
                    if attempt + 1 < attempts:
                        time.sleep(self._backoff_seconds(attempt))
                    continue
                if status >= 400:
                    last_error = APIError(f"Media page request failed (HTTP {status})")
                    break

                html_text = resp.content.decode("utf-8", errors="replace")
                self._absorb_html(html_text)
                raw = _extract_media_from_html(html_text, code)
                if raw is not None:
                    return _normalize_media_detail(raw, url)
                last_error = APIError(
                    f"Playable media details for '{code}' were not exposed in the logged-out page"
                )
                break

        if last_error is not None:
            raise last_error
        raise UserNotFoundError(f"No Instagram post or reel found for '{code}'")

    def get_explore_reels(self) -> Dict[str, Any]:
        """Fetch Instagram's logged-out public explore/trending Reels feed."""
        url = f"{BASE_URL}/explore/"
        attempts = self.max_retries + 1
        last_error: Optional[InstagramError] = None

        for attempt in range(attempts):
            self._throttle()
            try:
                resp = self.session.get(url, headers=self._document_headers(), timeout=self.timeout)
            except requests.RequestException as exc:
                self._last_request_ts = time.time()
                last_error = APIError(f"Network error while fetching explore reels: {exc}")
                if attempt + 1 < attempts:
                    time.sleep(self._backoff_seconds(attempt))
                continue
            self._last_request_ts = time.time()
            status = resp.status_code

            if status == 429:
                last_error = RateLimitedError("Instagram rate-limited the explore reels request (HTTP 429)")
                if attempt + 1 < attempts:
                    time.sleep(self._backoff_seconds(attempt, resp.headers.get("Retry-After")))
                continue
            if status >= 500:
                last_error = APIError(f"Instagram server error on explore page (HTTP {status})")
                if attempt + 1 < attempts:
                    time.sleep(self._backoff_seconds(attempt))
                continue
            if status >= 400:
                raise APIError(f"Explore page request failed (HTTP {status})")

            html_text = resp.content.decode("utf-8", errors="replace")
            self._absorb_html(html_text)
            payload = _extract_explore_reels_from_html(html_text)
            if payload["items"]:
                return payload
            last_error = APIError("No playable explore reels were returned by Instagram")
            if attempt + 1 < attempts:
                time.sleep(self._backoff_seconds(attempt))

        assert last_error is not None
        raise last_error

    # ------------------------------------------------------------------ #
    # Combined OSINT report
    # ------------------------------------------------------------------ #

    def get_full_profile(
        self,
        username: str,
        max_posts: Optional[int] = PAGE_SIZE,
        max_reels: Optional[int] = PAGE_SIZE,
    ) -> Dict[str, Any]:
        """Collect everything available for a public profile.

        ``max_posts`` / ``max_reels``: number of items to return; ``None`` means
        "paginate through everything"; ``0`` skips that section.  Failure of
        one section (e.g. reels on private accounts) is recorded in
        ``warnings`` and does not abort the rest of the report.
        """
        username = normalize_username(username)
        warnings: List[str] = []

        og = self.get_profile_page_meta(username)
        raw, field_warnings = self._fetch_profile(username)
        warnings.extend(field_warnings)
        if not raw:
            raise UserNotFoundError(f"No Instagram profile found for '{username}'")
        profile = _normalize_profile(raw, og)

        posts: List[Dict[str, Any]] = []
        reels: List[Dict[str, Any]] = []
        posts_page: Dict[str, Any] = {}
        reels_page: Dict[str, Any] = {}

        if max_posts is None or max_posts > 0:
            try:
                posts, posts_page, section_warnings = self._collect("posts", username, max_posts)
                warnings.extend(section_warnings)
            except InstagramError as exc:
                warnings.append(f"posts unavailable: {exc}")
        if max_reels is None or max_reels > 0:
            try:
                reels, reels_page, section_warnings = self._collect("reels", username, max_reels)
                warnings.extend(section_warnings)
            except InstagramError as exc:
                warnings.append(f"reels unavailable: {exc}")

        return {
            "queried_username": username,
            "retrieved_at": utc_now_iso(),
            "profile": profile,
            "posts": posts,
            "reels": reels,
            "counts": {"posts_returned": len(posts), "reels_returned": len(reels)},
            "pagination": {
                "posts": _page_summary(posts_page),
                "reels": _page_summary(reels_page),
            },
            "warnings": warnings,
        }


# --------------------------------------------------------------------------- #
# Human-readable summary
# --------------------------------------------------------------------------- #


def _fmt_int(value: Any) -> str:
    if isinstance(value, bool) or value is None:
        return "n/a"
    if isinstance(value, int):
        return f"{value:,}"
    return str(value)


def format_summary(report: Dict[str, Any]) -> str:
    """Render a compact, human-readable OSINT summary of a report."""
    profile = report.get("profile") or {}
    lines: List[str] = []
    add = lines.append

    add(f"Instagram profile @{profile.get('username')}  ({profile.get('profile_url')})")
    add(f"  ID: {profile.get('id')}   Verified: {profile.get('is_verified')}   "
        f"Private: {profile.get('is_private')}   Memorialized: {profile.get('is_memorialized')}")
    if profile.get("full_name"):
        add(f"  Name: {profile.get('full_name')}")
    if profile.get("biography"):
        add("  Bio: " + str(profile["biography"]).replace("\n", " / "))
    add(f"  Followers: {_fmt_int(profile.get('follower_count'))}   "
        f"Following: {_fmt_int(profile.get('following_count'))}   "
        f"Posts: {profile.get('post_count_text') or _fmt_int(profile.get('post_count'))}")
    if profile.get("pronouns"):
        add(f"  Pronouns: {', '.join(str(p) for p in profile['pronouns'])}")
    threads = profile.get("threads") or {}
    if threads.get("show_badge") or threads.get("badge_label"):
        add(f"  Threads badge: {threads.get('badge_label')}")
    if profile.get("linked_facebook"):
        add(f"  Linked Facebook: {json.dumps(profile['linked_facebook'], ensure_ascii=False)}")
    for link in profile.get("bio_links") or []:
        title = f" ({link.get('title')})" if link.get("title") else ""
        add(f"  Link[{link.get('link_type') or 'link'}]: {link.get('url')}{title}")
    highlights = profile.get("highlights") or []
    if highlights:
        add(f"  Highlights ({len(highlights)}): " + ", ".join(str(h.get("title")) for h in highlights))
    if profile.get("profile_pic_url"):
        add(f"  Profile picture URL (signed, expires): {profile['profile_pic_url']}")

    posts = report.get("posts") or []
    add("")
    add(f"Posts returned: {len(posts)}  (more available: {(report.get('pagination') or {}).get('posts', {}).get('has_next_page')})")
    for post in posts:
        caption = (post.get("caption") or "").strip().replace("\n", " ")
        if len(caption) > 100:
            caption = caption[:97] + "..."
        add(f"  - {post.get('url')} [{post.get('media_type_name')}/{post.get('product_type')}] "
            f"{post.get('estimated_taken_at') or ''} {'COLLAB ' if post.get('is_collaboration') else ''}{caption}")

    reels = report.get("reels") or []
    add("")
    add(f"Reels returned: {len(reels)}  (more available: {(report.get('pagination') or {}).get('reels', {}).get('has_next_page')})")
    for reel in reels:
        add(f"  - {reel.get('url')} likes={_fmt_int(reel.get('like_count'))} "
            f"comments={_fmt_int(reel.get('comment_count'))} plays={_fmt_int(reel.get('play_count'))} "
            f"{reel.get('estimated_taken_at') or ''}")

    warnings = report.get("warnings") or []
    if warnings:
        add("")
        add("Warnings:")
        for warning in warnings:
            add(f"  - {warning}")
    return "\n".join(lines)


# --------------------------------------------------------------------------- #
# CLI
# --------------------------------------------------------------------------- #


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="api_client.py",
        description="Instagram public-profile OSINT client (anonymous; no login required).",
        epilog="Examples:  python api_client.py nasa   |   python api_client.py @nasa --max-posts 36 --summary   |   "
               "python api_client.py https://www.instagram.com/nasa/ --all-posts -o nasa.json",
    )
    parser.add_argument("username", help="Instagram username, @handle, or profile URL")
    parser.add_argument("--max-posts", type=int, default=PAGE_SIZE,
                        help=f"maximum posts to return (default {PAGE_SIZE}; 0 disables the posts section)")
    parser.add_argument("--max-reels", type=int, default=PAGE_SIZE,
                        help=f"maximum reels to return (default {PAGE_SIZE}; 0 disables the reels section)")
    parser.add_argument("--all-posts", action="store_true", help="paginate through every post (overrides --max-posts)")
    parser.add_argument("--all-reels", action="store_true", help="paginate through every reel (overrides --max-reels)")
    parser.add_argument("--no-posts", action="store_true", help="skip the posts query")
    parser.add_argument("--no-reels", action="store_true", help="skip the reels query")
    parser.add_argument("--min-delay", type=float, default=0.75,
                        help="minimum seconds between HTTP requests (default 0.75)")
    parser.add_argument("--summary", action="store_true", help="print a human-readable summary instead of JSON")
    parser.add_argument("--output", "-o", metavar="FILE", help="also write the JSON report to FILE")
    return parser


def main(argv: Optional[List[str]] = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")  # type: ignore[attr-defined]
        except (AttributeError, ValueError):
            pass

    args = build_parser().parse_args(argv)

    posts_limit: Optional[int] = 0 if args.no_posts else (None if args.all_posts else max(0, args.max_posts))
    reels_limit: Optional[int] = 0 if args.no_reels else (None if args.all_reels else max(0, args.max_reels))

    try:
        client = InstagramClient(min_delay=args.min_delay)
        report = client.get_full_profile(args.username, max_posts=posts_limit, max_reels=reels_limit)
    except (InstagramError, ValueError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1

    print(format_summary(report) if args.summary else json.dumps(report, ensure_ascii=False, indent=2))

    if args.output:
        try:
            Path(args.output).write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        except OSError as exc:
            print(f"error: could not write {args.output}: {exc}", file=sys.stderr)
            return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
