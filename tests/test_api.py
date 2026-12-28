"""Unit and serverless handler tests for InstaOSINT."""

from __future__ import annotations

import json
import sys
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

import requests

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

import api_client  # noqa: E402
from api import health, home_feed, item, media, posts, profile, reels, reels_feed, report  # noqa: E402
from dev_server import DevRouter  # noqa: E402


class _MockClient:
    def get_profile(self, username: str):
        clean = api_client.normalize_username(username)
        if clean == "missinguser":
            raise api_client.UserNotFoundError(f"No Instagram profile found for '{clean}'")
        return {
            "id": "123",
            "username": clean,
            "full_name": "Test Account",
            "biography": "Hello @nasa",
            "profile_url": f"https://www.instagram.com/{clean}/",
            "profile_pic_url": "https://scontent.cdninstagram.com/pic.jpg",
            "follower_count": 1000,
            "following_count": 10,
            "post_count": 5,
            "post_count_text": "5 Posts",
            "is_private": False,
            "is_verified": True,
            "is_memorialized": False,
            "is_unpublished": False,
            "has_any_clips": True,
            "is_coppa_enforced": False,
            "latest_reel_media_unix": 0,
            "latest_reel_media_iso": None,
            "bio_links": [],
            "linked_facebook": None,
            "threads": {"badge_label": None, "show_badge": False},
            "pronouns": [],
            "account_badges": [],
            "highlights": [],
            "highlights_has_next_page": False,
            "og_title": "Test",
            "og_description": "1,000 Followers",
        }

    def get_posts_page(self, username: str, *, after=None, limit=12):
        clean = api_client.normalize_username(username)
        return {
            "username": clean,
            "items": [{"id": "1", "shortcode": "ABC", "media_type_name": "image"}],
            "pagination": {"has_next_page": bool(after is None), "end_cursor": "CUR1"},
            "warnings": [],
        }

    def get_reels_page(self, username: str, *, after=None, limit=12):
        clean = api_client.normalize_username(username)
        if clean == "ratelimited":
            raise api_client.RateLimitedError("Rate limited")
        return {
            "username": clean,
            "items": [{"id": "2", "shortcode": "XYZ", "play_count": 500}],
            "pagination": {"has_next_page": False, "end_cursor": None},
            "warnings": [],
        }

    def get_full_profile(self, username: str, max_posts=12, max_reels=12):
        profile = self.get_profile(username)
        return {
            "queried_username": profile["username"],
            "retrieved_at": "2026-12-28T00:00:00+00:00",
            "profile": profile,
            "posts": [{"id": "1", "shortcode": "ABC", "media_type_name": "image"}],
            "reels": [{"id": "2", "shortcode": "XYZ", "play_count": 500}],
            "counts": {"posts_returned": 1, "reels_returned": 1},
            "pagination": {
                "posts": {"has_next_page": True, "end_cursor": "CUR1"},
                "reels": {"has_next_page": False, "end_cursor": None},
            },
            "warnings": [],
        }

    def get_media_detail(self, shortcode: str, kind=None):
        code = api_client.normalize_shortcode(shortcode)
        return {
            "id": "999",
            "shortcode": code,
            "url": f"https://www.instagram.com/reel/{code}/",
            "media_type": 2,
            "media_type_name": "video",
            "product_type": "clips",
            "image_url": "https://scontent.cdninstagram.com/thumb.jpg",
            "video_url": "https://instagram.fdel1-5.fna.fbcdn.net/video.mp4",
            "video_versions": [{"url": "https://instagram.fdel1-5.fna.fbcdn.net/video.mp4", "type": 101, "width": 720, "height": 1280}],
            "has_audio": True,
            "width": 720,
            "height": 1280,
            "caption": "Test reel caption",
            "accessibility_caption": None,
            "like_count": 10,
            "comment_count": 1,
            "like_and_view_counts_disabled": False,
            "taken_at_unix": 1700000000,
            "taken_at_iso": "2023-11-14T22:13:20+00:00",
            "location": None,
            "carousel_media": [],
        }

    def get_explore_reels(self):
        return {
            "retrieved_at": "2026-12-28T00:00:00+00:00",
            "sections": [{"id": "TRENDING_NOW", "title": "Trending now"}],
            "items": [
                {
                    "id": "111",
                    "shortcode": "DWE0X8AkzAA",
                    "url": "https://www.instagram.com/reel/DWE0X8AkzAA/",
                    "image_url": "https://scontent.cdninstagram.com/thumb.jpg",
                    "video_url": "https://instagram.fdel27-8.fna.fbcdn.net/video.mp4",
                    "video_versions": [{"url": "https://instagram.fdel27-8.fna.fbcdn.net/video.mp4", "type": 101, "width": None, "height": None}],
                    "topic": "Trending Topic",
                    "keyword": "trending topic",
                    "media_count": 1000,
                    "section": "TRENDING_NOW",
                    "section_title": "Trending now",
                    "rank": 1,
                }
            ],
            "total": 1,
        }


class ClientUnitTests(unittest.TestCase):
    def test_normalize_username_variants(self):
        self.assertEqual(api_client.normalize_username("@NASA"), "nasa")
        self.assertEqual(
            api_client.normalize_username("https://www.instagram.com/NASA/?hl=en"),
            "nasa",
        )
        with self.assertRaises(ValueError):
            api_client.normalize_username("https://www.instagram.com/p/DgqSvVqn29N/")
        with self.assertRaises(ValueError):
            api_client.normalize_username("")

    def test_parse_post_count(self):
        self.assertEqual(
            api_client.parse_post_count("104M Followers, 96 Following, 5,070 Posts - See Instagram"),
            (5070, "5,070 Posts"),
        )
        self.assertEqual(
            api_client.parse_post_count("1M Followers, 10 Following, 12.3K Posts - See"),
            (12300, "12.3K Posts"),
        )

    def test_media_url_ssrf_guard(self):
        allowed = "https://scontent-iad3-1.cdninstagram.com/v/t51.2885-19/test.jpg"
        self.assertEqual(media._is_allowed_media_url(allowed), allowed)

        for bad in (
            "",
            "http://scontent.cdninstagram.com/a.jpg",
            "https://evil.com/a.jpg",
            "https://cdninstagram.com.evil.com/a.jpg",
            "https://127.0.0.1/a.jpg",
            "https://user:pass@scontent.cdninstagram.com/a.jpg",
            "https://scontent.cdninstagram.com:8443/a.jpg",
        ):
            with self.assertRaises(ValueError):
                media._is_allowed_media_url(bad)


class ServerlessRouteTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), DevRouter)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f"http://127.0.0.1:{cls.port}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def test_health_endpoint(self):
        resp = requests.get(f"{self.base}/api/health", timeout=5)
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertIn("configured", body)
        self.assertIn("/api/report", body["endpoints"])

    def test_report_profile_posts_reels_routes(self):
        mock_factory = lambda: _MockClient()
        with (
            patch.object(report, "make_client", side_effect=mock_factory),
            patch.object(profile, "make_client", side_effect=mock_factory),
            patch.object(posts, "make_client", side_effect=mock_factory),
            patch.object(reels, "make_client", side_effect=mock_factory),
            patch.object(reels_feed, "make_client", side_effect=mock_factory),
            patch.object(item, "make_client", side_effect=mock_factory),
            patch.object(
                home_feed,
                "build_home_feed",
                return_value={
                    "retrieved_at": "2026-12-28T00:00:00+00:00",
                    "stories": [{"id": "1", "username": "nasa"}],
                    "feed": [],
                    "suggestions": [],
                },
            ),
        ):
            # 200 report
            r = requests.get(f"{self.base}/api/report?username=@NASA", timeout=5)
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json()["profile"]["username"], "nasa")

            # 200 profile
            r = requests.get(f"{self.base}/api/profile?username=nasa", timeout=5)
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json()["profile"]["username"], "nasa")

            # 200 posts
            r = requests.get(f"{self.base}/api/posts?username=nasa&limit=12", timeout=5)
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json()["pagination"]["end_cursor"], "CUR1")

            # 200 item (video / carousel detail)
            r = requests.get(f"{self.base}/api/item?shortcode=DhXkmilv2MU&kind=reel", timeout=5)
            self.assertEqual(r.status_code, 200)
            self.assertTrue(r.json()["video_url"].endswith(".mp4"))

            # 200 reels_feed
            r = requests.get(f"{self.base}/api/reels_feed", timeout=5)
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json()["total"], 1)

            # 200 home_feed
            r = requests.get(f"{self.base}/api/home_feed?usernames=nasa", timeout=5)
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json()["stories"][0]["username"], "nasa")

            # 404 user not found
            r = requests.get(f"{self.base}/api/profile?username=missinguser", timeout=5)
            self.assertEqual(r.status_code, 404)
            self.assertEqual(r.json()["code"], "USER_NOT_FOUND")

            # 429 rate limited
            r = requests.get(f"{self.base}/api/reels?username=ratelimited", timeout=5)
            self.assertEqual(r.status_code, 429)
            self.assertEqual(r.json()["code"], "RATE_LIMITED")

            # 400 invalid input
            r = requests.get(f"{self.base}/api/report?username=", timeout=5)
            self.assertEqual(r.status_code, 400)
            self.assertEqual(r.json()["code"], "INVALID_INPUT")

    def test_media_rejects_disallowed_url(self):
        r = requests.get(f"{self.base}/api/media?url=https://127.0.0.1/secret", timeout=5)
        self.assertEqual(r.status_code, 400)
        self.assertEqual(r.json()["code"], "INVALID_MEDIA_URL")


if __name__ == "__main__":
    unittest.main()
