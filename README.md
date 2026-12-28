# InstaOSINT — Instagram Public Profile OSINT Web App, API & CLI

An open-source Instagram public-profile OSINT explorer with an **Instagram-identical web UI**, **Vercel Python serverless API**, and **Python CLI/client**.

It replays the same persisted GraphQL requests that `instagram.com`'s **logged-out** web profile pages send. No Instagram account, cookie, or login token is required: the client bootstraps its own anonymous session and refreshes it automatically.

## Features

- **Instagram-authentic Web UI** (`src/`):
  - Desktop left navigation rail, slide-out Search drawer with recent lookups, and mobile top/bottom bars
  - Light & Dark themes matching Instagram Web (`#FFFFFF` / `#000000`)
  - Profile header with story ring, verified badge, Threads badge, pronouns, clickable `@mentions` & `#hashtags`, bio links sheet, and story highlights bar
  - **Posts** & **Reels** grids with carousel/video/pin indicators, hover engagement counts, cursor pagination ("Load more"), and split-pane detail modal with AI accessibility alt-text and estimated UTC timestamps
  - **OSINT Data** tab with account PK, flags, OpenGraph metadata, detected collaborators, warnings, and raw JSON export
  - Direct shareable profile routes (`/<username>`)
- **Vercel Serverless Python API** (`api/`):
  - `GET /api/health` — deployment and environment variable check
  - `GET /api/home_feed` — Instagram-style Home feed (Stories tray, chronological public posts/reels, suggested creators)
  - `GET /api/report?username=<handle>&max_posts=12&max_reels=12` — full profile + posts + reels + pagination cursors
  - `GET /api/profile?username=<handle>` — profile header & highlights
  - `GET /api/posts?username=<handle>&after=<cursor>&limit=12` — paginated feed posts
  - `GET /api/reels?username=<handle>&after=<cursor>&limit=12` — paginated reels with like/comment/play counts
  - `GET /api/reels_feed` — public Instagram Explore / Trending Reels doom-scroll feed
  - `GET /api/item?shortcode=<code>&kind=post|reel` — playable MP4 video URLs, carousel slides, and captions
  - `GET /api/media?url=<https_url>` — SSRF-safe Instagram CDN image & ranged video proxy with edge caching
- **Standalone Python CLI & Module** (`api_client.py`) — zero framework overhead (`requests` only)

## Project Structure

```text
├── api/
│   ├── _common.py        # Shared serverless helpers, CORS & error mapping
│   ├── health.py         # GET /api/health
│   ├── media.py          # GET /api/media (SSRF-safe CDN image proxy)
│   ├── posts.py          # GET /api/posts
│   ├── profile.py        # GET /api/profile
│   ├── reels.py          # GET /api/reels
│   └── report.py         # GET /api/report
├── public/
│   └── favicon.svg
├── src/
│   ├── components/       # Instagram-style React components
│   ├── utils/format.ts
│   ├── App.tsx
│   ├── main.tsx
│   ├── styles.css
│   └── types.ts
├── tests/
│   └── test_api.py       # Unit & handler tests
├── api_client.py         # Core Instagram OSINT client & CLI
├── dev_server.py         # Local Python dev server for /api/* routes
├── index.html
├── package.json
├── requirements.txt
├── tsconfig.json
├── vercel.json
├── vite.config.ts
├── .env.example
├── .gitignore
└── LICENSE
```

## Deploy to Vercel

1. **Fork or push** this repository to GitHub (`.env` is gitignored so your values stay private).
2. **Import the repository** in [Vercel](https://vercel.com/new) (or run `vercel --prod` with the Vercel CLI).
3. **Add Environment Variables** in Vercel **Project Settings → Environment Variables** (copy the names from `.env.example`):
   - `INSTAGRAM_WEB_APP_ID`
   - `INSTAGRAM_PROFILE_DOC_ID`
   - `INSTAGRAM_POSTS_DOC_ID`
   - `INSTAGRAM_REELS_DOC_ID`
4. **Deploy / Redeploy**. Vercel builds the Vite React frontend into `dist/` and deploys each `api/*.py` file as a Python Serverless Function.

Verify the deployment by opening `/api/health` (should return `"configured": true`) and loading any public profile in the UI.

## Local Development

### 1. Configure environment

```bash
cp .env.example .env
# Fill in INSTAGRAM_WEB_APP_ID and the three INSTAGRAM_*_DOC_ID values in .env
```

### 2. Install dependencies

```bash
pip install -r requirements.txt
npm install
```

### 3. Run the Web UI + API locally

In terminal 1 (starts the Python API server on `http://127.0.0.1:8000` using the exact `api/*.py` handlers):

```bash
python dev_server.py
```

In terminal 2 (starts Vite on `http://localhost:5173` with `/api` proxied to `:8000`):

```bash
npm run dev
```

Or build the production bundle (`dist/`) and serve both UI + API from `dev_server.py` on a single port:

```bash
npm run build
python dev_server.py
```

## CLI & Python Usage

`api_client.py` continues to work standalone from the command line or as a Python module:

```bash
# full JSON report (default: profile + 12 posts + 12 reels)
python api_client.py nasa

# compact human-readable report
python api_client.py nasa --summary

# paginate further and save to JSON
python api_client.py https://www.instagram.com/nasa/ --max-posts 36 --max-reels 24 -o nasa.json
```

```python
from api_client import InstagramClient

client = InstagramClient()
report = client.get_full_profile("nasa", max_posts=12, max_reels=12)
page2 = client.get_posts_page("nasa", after=report["pagination"]["posts"]["end_cursor"])
```

## Testing

```bash
python -m unittest discover -s tests -v
npm run typecheck
npm run build
```

## Caveats & Responsible Use

- **Public, logged-out view only.** Follower/following lists, stories, comments, tagged posts, and feed-post like counts require authentication and are not queried.
- **Private accounts** return only the profile header; posts/reels sections record a warning without failing the report.
- **Rate limits:** Instagram throttles anonymous traffic, including shared cloud/serverless IPs. The API caches successful responses briefly at the Vercel edge (`s-maxage=45`, bypassable via `?fresh=1`) and `/api/media` caches CDN images (`s-maxage=86400`).
- **Doc IDs:** `INSTAGRAM_WEB_APP_ID` and `INSTAGRAM_*_DOC_ID` can change when Instagram ships a new web build; update them in `.env` or Vercel Environment Variables without changing code.
- Use responsibly and in accordance with applicable laws and platform terms.

## License

MIT — see [LICENSE](LICENSE).
