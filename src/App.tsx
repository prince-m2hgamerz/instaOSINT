import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HighlightsBar } from "./components/HighlightsBar";
import {
  GridIcon,
  InspectorIcon,
  InstagramGlyphIcon,
  InstagramWordmark,
  ReelsIcon,
  SearchIcon,
} from "./components/Icons";
import { PostsGrid, ReelsGrid, type ReelSortMode } from "./components/MediaGrid";
import { MediaModal } from "./components/MediaModal";
import { OsintPanel } from "./components/OsintPanel";
import { ProfileHeader } from "./components/ProfileHeader";
import { ReelsFeedView } from "./components/ReelsFeedView";
import { ReelViewerModal } from "./components/ReelViewerModal";
import { SearchDrawer } from "./components/SearchDrawer";
import { Sidebar } from "./components/Sidebar";
import type {
  ApiErrorPayload,
  FullReport,
  HealthStatus,
  PaginatedTabResponse,
  PostItem,
  ProfileTab,
  RecentSearch,
  ReelItem,
} from "./types";
import { downloadJsonFile, extractUsernameInput } from "./utils/format";

const RECENTS_KEY = "instaosint_recents_v1";
const THEME_KEY = "instaosint_theme_v1";
const FEATURED_PROFILES = ["nasa", "instagram", "natgeo", "google"];

function loadRecents(): RecentSearch[] {
  try {
    const raw = localStorage.getItem(RECENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
  } catch {
    return [];
  }
}

function loadTheme(): "light" | "dark" {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "dark" || saved === "light") return saved;
  } catch {
    // ignore
  }
  return "light";
}

function readRouteFromLocation(): { mode: "reels" | "profile" | "home"; username: string } {
  const params = new URLSearchParams(window.location.search);
  const queryUser = params.get("u") || params.get("username");
  if (queryUser) return { mode: "profile", username: extractUsernameInput(queryUser) };

  const path = window.location.pathname.replace(/^\/+|\/+$/g, "");
  if (!path || path === "index.html") return { mode: "home", username: "" };
  const firstSegment = path.split("/")[0];
  if (firstSegment.toLowerCase() === "reels") return { mode: "reels", username: "" };
  if (!firstSegment || firstSegment === "api") return { mode: "home", username: "" };
  return { mode: "profile", username: extractUsernameInput(firstSegment) };
}

export const App: React.FC = () => {
  const [theme, setTheme] = useState<"light" | "dark">(loadTheme);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [report, setReport] = useState<FullReport | null>(null);
  const [isReelsFeed, setIsReelsFeed] = useState(false);
  const [activeTab, setActiveTab] = useState<ProfileTab>("posts");
  const [searchOpen, setSearchOpen] = useState(false);
  const [quickInput, setQuickInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [recents, setRecents] = useState<RecentSearch[]>(loadRecents);
  const [reelSort, setReelSort] = useState<ReelSortMode>("default");
  const [reelViewerIndex, setReelViewerIndex] = useState<number | null>(null);
  const [modalSelection, setModalSelection] = useState<
    { kind: "post"; index: number } | { kind: "reel"; index: number } | null
  >(null);

  const sortedReels = useMemo(() => {
    if (!report) return [];
    const list = [...report.reels];
    if (reelSort === "plays") {
      list.sort((a, b) => (b.play_count ?? -1) - (a.play_count ?? -1));
    } else if (reelSort === "likes") {
      list.sort((a, b) => (b.like_count ?? -1) - (a.like_count ?? -1));
    } else if (reelSort === "comments") {
      list.sort((a, b) => (b.comment_count ?? -1) - (a.comment_count ?? -1));
    }
    return list;
  }, [report, reelSort]);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    fetch("/api/health")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: HealthStatus | null) => {
        if (data) setHealth(data);
      })
      .catch(() => {
        // ignore offline check
      });
  }, []);

  const saveRecent = useCallback((profile: FullReport["profile"]) => {
    const entry: RecentSearch = {
      username: profile.username,
      full_name: profile.full_name,
      profile_pic_url: profile.profile_pic_url,
      is_verified: profile.is_verified,
    };
    setRecents((prev) => {
      const next = [entry, ...prev.filter((r) => r.username !== entry.username)].slice(0, 12);
      try {
        localStorage.setItem(RECENTS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const fetchProfile = useCallback(
    async (rawInput: string, options?: { pushUrl?: boolean; fresh?: boolean }) => {
      const clean = extractUsernameInput(rawInput);
      if (!clean) {
        setErrorMsg("Enter a valid Instagram username, @handle, or profile URL.");
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setErrorMsg(null);
      setIsReelsFeed(false);
      setSearchOpen(false);
      setModalSelection(null);
      setReelViewerIndex(null);
      setReelSort("default");
      setQuickInput(clean);

      if (options?.pushUrl !== false) {
        const targetUrl = `/${encodeURIComponent(clean)}`;
        if (window.location.pathname !== targetUrl) {
          window.history.pushState({ username: clean }, "", targetUrl);
        }
      }

      try {
        const qs = new URLSearchParams({
          username: clean,
          max_posts: "12",
          max_reels: "12",
        });
        if (options?.fresh) qs.set("fresh", "1");

        const res = await fetch(`/api/report?${qs.toString()}`, {
          signal: controller.signal,
        });
        const data = await res.json();
        if (!res.ok) {
          const err = data as ApiErrorPayload;
          throw new Error(err.error || `Request failed (${res.status})`);
        }
        const loaded = data as FullReport;
        setReport(loaded);
        setActiveTab("posts");
        saveRecent(loaded.profile);
        document.title = `${loaded.profile.full_name || loaded.profile.username} (@${loaded.profile.username}) • Instagram OSINT`;
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setErrorMsg((err as Error).message || "Failed to fetch Instagram profile.");
      } finally {
        setLoading(false);
      }
    },
    [saveRecent]
  );

  useEffect(() => {
    const initial = readRouteFromLocation();
    if (initial.mode === "reels") {
      setIsReelsFeed(true);
      document.title = "Reels • Instagram OSINT";
    } else if (initial.mode === "profile" && initial.username) {
      void fetchProfile(initial.username, { pushUrl: false });
    }
    const onPopState = () => {
      const route = readRouteFromLocation();
      if (route.mode === "reels") {
        setIsReelsFeed(true);
        setSearchOpen(false);
        setModalSelection(null);
        setReelViewerIndex(null);
        document.title = "Reels • Instagram OSINT";
      } else if (route.mode === "profile" && route.username) {
        setIsReelsFeed(false);
        void fetchProfile(route.username, { pushUrl: false });
      } else {
        setIsReelsFeed(false);
        setReport(null);
        setErrorMsg(null);
        setQuickInput("");
        document.title = "Instagram • Public Profile OSINT";
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [fetchProfile]);

  const handleGoHome = () => {
    abortRef.current?.abort();
    setIsReelsFeed(false);
    setSearchOpen(false);
    setModalSelection(null);
    setReelViewerIndex(null);
    setReport(null);
    setErrorMsg(null);
    setQuickInput("");
    document.title = "Instagram • Public Profile OSINT";
    if (window.location.pathname !== "/") {
      window.history.pushState({}, "", "/");
    }
  };

  const handleOpenReelsFeed = () => {
    abortRef.current?.abort();
    setLoading(false);
    setSearchOpen(false);
    setModalSelection(null);
    setReelViewerIndex(null);
    setErrorMsg(null);
    setIsReelsFeed(true);
    document.title = "Reels • Instagram OSINT";
    if (window.location.pathname !== "/reels") {
      window.history.pushState({ reels: true }, "", "/reels");
    }
  };

  const handleLoadMorePosts = async () => {
    if (!report || loadingMore) return;
    const cursor = report.pagination.posts.end_cursor;
    if (!report.pagination.posts.has_next_page || !cursor) return;

    setLoadingMore(true);
    try {
      const qs = new URLSearchParams({
        username: report.profile.username,
        after: cursor,
        limit: "12",
      });
      const res = await fetch(`/api/posts?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error((data as ApiErrorPayload).error || "Could not load more posts");

      const page = data as PaginatedTabResponse<PostItem>;
      setReport((prev) => {
        if (!prev) return prev;
        const existingIds = new Set(prev.posts.map((p) => p.id));
        const merged = [...prev.posts, ...page.items.filter((p) => !existingIds.has(p.id))];
        return {
          ...prev,
          posts: merged,
          counts: { ...prev.counts, posts_returned: merged.length },
          pagination: { ...prev.pagination, posts: page.pagination },
          warnings: [...prev.warnings, ...page.warnings],
        };
      });
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleLoadMoreReels = async () => {
    if (!report || loadingMore) return;
    const cursor = report.pagination.reels.end_cursor;
    if (!report.pagination.reels.has_next_page || !cursor) return;

    setLoadingMore(true);
    try {
      const qs = new URLSearchParams({
        username: report.profile.username,
        after: cursor,
        limit: "12",
      });
      const res = await fetch(`/api/reels?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error((data as ApiErrorPayload).error || "Could not load more reels");

      const page = data as PaginatedTabResponse<ReelItem>;
      setReport((prev) => {
        if (!prev) return prev;
        const existingIds = new Set(prev.reels.map((r) => r.id));
        const merged = [...prev.reels, ...page.items.filter((r) => !existingIds.has(r.id))];
        return {
          ...prev,
          reels: merged,
          counts: { ...prev.counts, reels_returned: merged.length },
          pagination: { ...prev.pagination, reels: page.pagination },
          warnings: [...prev.warnings, ...page.warnings],
        };
      });
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleExportJson = () => {
    if (!report) return;
    downloadJsonFile(`${report.profile.username}_osint.json`, report);
  };

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickInput.trim()) return;
    void fetchProfile(quickInput);
  };

  const handleRemoveRecent = (username: string) => {
    setRecents((prev) => {
      const next = prev.filter((r) => r.username !== username);
      try {
        localStorage.setItem(RECENTS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleClearRecents = () => {
    setRecents([]);
    try {
      localStorage.removeItem(RECENTS_KEY);
    } catch {
      // ignore
    }
  };

  return (
    <div className="ig-shell">
      <Sidebar
        hasProfile={Boolean(report)}
        isReelsFeed={isReelsFeed}
        activeTab={activeTab}
        searchOpen={searchOpen}
        theme={theme}
        onGoHome={handleGoHome}
        onOpenReelsFeed={handleOpenReelsFeed}
        onToggleSearch={() => setSearchOpen((o) => !o)}
        onSelectTab={(tab) => {
          setIsReelsFeed(false);
          setSearchOpen(false);
          setActiveTab(tab);
        }}
        onExportJson={handleExportJson}
        onToggleTheme={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
      />

      <SearchDrawer
        open={searchOpen}
        loading={loading}
        recents={recents}
        onClose={() => setSearchOpen(false)}
        onSearch={(u) => void fetchProfile(u)}
        onRemoveRecent={handleRemoveRecent}
        onClearRecents={handleClearRecents}
      />

      {/* Mobile Top Header */}
      <header className="ig-mobile-topbar">
        <button type="button" className="ig-mobile-brand" onClick={handleGoHome}>
          <InstagramWordmark />
        </button>
        <form className="ig-mobile-search-form" onSubmit={handleQuickSubmit}>
          <SearchIcon size={14} className="ig-search-input-icon" />
          <input
            type="text"
            value={quickInput}
            onChange={(e) => setQuickInput(e.target.value)}
            placeholder="Search @username"
            aria-label="Search Instagram username"
          />
        </form>
      </header>

      <main className={`ig-main ${isReelsFeed ? "is-reels-feed" : ""}`}>
        {health && !health.configured && (
          <div className="ig-banner ig-banner-warn" role="alert">
            <strong>Vercel setup incomplete:</strong> Missing environment variable(s){" "}
            <code>{health.missing_env.join(", ")}</code>. Add them in Vercel Project Settings → Environment Variables and redeploy.
          </div>
        )}

        {/* Quick Top Bar on Desktop when viewing a profile */}
        {!isReelsFeed && report && (
          <div className="ig-desktop-topbar">
            <form className="ig-topbar-search" onSubmit={handleQuickSubmit}>
              <SearchIcon size={15} className="ig-search-input-icon" />
              <input
                type="text"
                value={quickInput}
                onChange={(e) => setQuickInput(e.target.value)}
                placeholder="Search another @username or instagram.com URL..."
                aria-label="Search another profile"
              />
              <button type="submit" className="ig-topbar-go" disabled={loading}>
                {loading ? "..." : "Go"}
              </button>
            </form>
          </div>
        )}

        {errorMsg && (
          <div className="ig-banner ig-banner-error" role="alert">
            <span>{errorMsg}</span>
            <button type="button" className="ig-text-action" onClick={() => setErrorMsg(null)}>
              Dismiss
            </button>
          </div>
        )}

        {/* Loading Skeleton */}
        {loading && (
          <div className="ig-profile-container ig-skeleton-wrap" aria-busy="true">
            <div className="ig-skeleton-header">
              <div className="ig-skeleton-circle" />
              <div className="ig-skeleton-lines">
                <div className="ig-skeleton-line w-40" />
                <div className="ig-skeleton-line w-65" />
                <div className="ig-skeleton-line w-55" />
              </div>
            </div>
            <div className="ig-posts-grid">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="ig-skeleton-tile" />
              ))}
            </div>
          </div>
        )}

        {/* Global Instagram Reels Doom-Scroll Feed */}
        {isReelsFeed && (
          <ReelsFeedView onSelectUsername={(u) => void fetchProfile(u)} />
        )}

        {/* Landing Home Screen */}
        {!isReelsFeed && !loading && !report && (
          <section className="ig-home-hero">
            <div className="ig-hero-card">
              <div className="ig-hero-logo">
                <InstagramGlyphIcon size={34} />
              </div>
              <InstagramWordmark className="ig-hero-wordmark" />
              <p className="ig-hero-subtitle">
                Public Profile OSINT Explorer — inspect profile headers, bio links, highlights, posts, and reel engagement without logging in.
              </p>

              <form className="ig-hero-form" onSubmit={handleQuickSubmit}>
                <div className="ig-hero-input-wrap">
                  <SearchIcon size={18} className="ig-search-input-icon" />
                  <input
                    type="text"
                    value={quickInput}
                    onChange={(e) => setQuickInput(e.target.value)}
                    placeholder="Enter username, @handle, or https://instagram.com/..."
                    aria-label="Instagram username or URL"
                    autoFocus
                  />
                </div>
                <button type="submit" className="ig-primary-btn ig-hero-submit" disabled={!quickInput.trim()}>
                  Inspect Profile
                </button>
              </form>

              <button
                type="button"
                className="ig-secondary-btn ig-hero-reels-btn"
                onClick={handleOpenReelsFeed}
              >
                <ReelsIcon size={16} /> Browse Reels Feed
              </button>

              <div className="ig-hero-samples">
                <span>Try public profiles:</span>
                <div className="ig-suggested-chips">
                  {FEATURED_PROFILES.map((handle) => (
                    <button
                      key={handle}
                      type="button"
                      className="ig-pill-btn"
                      onClick={() => void fetchProfile(handle)}
                    >
                      @{handle}
                    </button>
                  ))}
                </div>
              </div>

              {recents.length > 0 && (
                <div className="ig-hero-recents">
                  <span>Recent lookups:</span>
                  <div className="ig-suggested-chips">
                    {recents.slice(0, 6).map((r) => (
                      <button
                        key={r.username}
                        type="button"
                        className="ig-pill-btn"
                        onClick={() => void fetchProfile(r.username)}
                      >
                        @{r.username}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <footer className="ig-footer">
              <span>Open Source · Serverless Python API on Vercel · Public Logged-Out Data Only</span>
            </footer>
          </section>
        )}

        {/* Active Profile View */}
        {!isReelsFeed && !loading && report && (
          <div className="ig-profile-container">
            <ProfileHeader
              profile={report.profile}
              refreshing={loading}
              onRefresh={() => void fetchProfile(report.profile.username, { pushUrl: false, fresh: true })}
              onExportJson={handleExportJson}
              onSelectUsername={(u) => void fetchProfile(u)}
            />

            <HighlightsBar
              highlights={report.profile.highlights}
              hasNextPage={report.profile.highlights_has_next_page}
            />

            <div className="ig-tabs-bar" role="tablist" aria-label="Profile sections">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "posts"}
                className={`ig-tab-btn ${activeTab === "posts" ? "is-active" : ""}`}
                onClick={() => setActiveTab("posts")}
              >
                <GridIcon size={12} />
                <span>POSTS</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "reels"}
                className={`ig-tab-btn ${activeTab === "reels" ? "is-active" : ""}`}
                onClick={() => setActiveTab("reels")}
              >
                <ReelsIcon size={13} active={activeTab === "reels"} />
                <span>REELS</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "osint"}
                className={`ig-tab-btn ${activeTab === "osint" ? "is-active" : ""}`}
                onClick={() => setActiveTab("osint")}
              >
                <InspectorIcon size={13} active={activeTab === "osint"} />
                <span>OSINT DATA</span>
              </button>
            </div>

            {activeTab === "posts" && (
              <PostsGrid
                posts={report.posts}
                isPrivate={report.profile.is_private}
                pagination={report.pagination.posts}
                loadingMore={loadingMore}
                onSelectPost={(idx) => setModalSelection({ kind: "post", index: idx })}
                onLoadMore={() => void handleLoadMorePosts()}
              />
            )}

            {activeTab === "reels" && (
              <ReelsGrid
                reels={sortedReels}
                isPrivate={report.profile.is_private}
                pagination={report.pagination.reels}
                loadingMore={loadingMore}
                sortMode={reelSort}
                onChangeSort={setReelSort}
                onSelectReel={(idx) => setReelViewerIndex(idx)}
                onLoadMore={() => void handleLoadMoreReels()}
              />
            )}

            {activeTab === "osint" && (
              <OsintPanel
                report={report}
                onSelectUsername={(u) => void fetchProfile(u)}
              />
            )}
          </div>
        )}
      </main>

      {report && (
        <>
          <MediaModal
            selection={modalSelection}
            profile={report.profile}
            posts={report.posts}
            reels={sortedReels}
            onClose={() => setModalSelection(null)}
            onChangeSelection={setModalSelection}
            onSelectUsername={(u) => void fetchProfile(u)}
          />
          <ReelViewerModal
            reels={sortedReels}
            index={reelViewerIndex}
            profile={report.profile}
            pagination={report.pagination.reels}
            loadingMore={loadingMore}
            onClose={() => setReelViewerIndex(null)}
            onChangeIndex={setReelViewerIndex}
            onLoadMore={() => void handleLoadMoreReels()}
            onSelectUsername={(u) => void fetchProfile(u)}
          />
        </>
      )}
    </div>
  );
};
