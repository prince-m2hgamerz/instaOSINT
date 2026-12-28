import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ExploreGridView } from "./components/ExploreGridView";
import { HighlightsBar } from "./components/HighlightsBar";
import { HomeFeedView } from "./components/HomeFeedView";
import {
  GridIcon,
  InspectorIcon,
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
import { type AppViewMode, Sidebar } from "./components/Sidebar";
import type {
  ApiErrorPayload,
  ExploreReelItem,
  FullReport,
  HealthStatus,
  HomeFeedItem,
  PaginatedTabResponse,
  PostItem,
  ProfileData,
  ProfileTab,
  RecentSearch,
  ReelItem,
} from "./types";
import { downloadJsonFile, extractUsernameInput } from "./utils/format";

const RECENTS_KEY = "instaosint_recents_v1";
const THEME_KEY = "instaosint_theme_v1";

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

function readRouteFromLocation(): { mode: AppViewMode; username: string } {
  const params = new URLSearchParams(window.location.search);
  const queryUser = params.get("u") || params.get("username");
  if (queryUser) return { mode: "profile", username: extractUsernameInput(queryUser) };

  const path = window.location.pathname.replace(/^\/+|\/+$/g, "");
  if (!path || path === "index.html") return { mode: "home", username: "" };
  const firstSegment = path.split("/")[0].toLowerCase();
  if (firstSegment === "reels") return { mode: "reels", username: "" };
  if (firstSegment === "explore") return { mode: "explore", username: "" };
  if (!firstSegment || firstSegment === "api") return { mode: "home", username: "" };
  return { mode: "profile", username: extractUsernameInput(firstSegment) };
}

function syntheticProfileFromOwner(owner: HomeFeedItem["owner"]): ProfileData {
  return {
    id: owner.id,
    username: owner.username,
    full_name: owner.full_name,
    biography: null,
    profile_url: `https://www.instagram.com/${owner.username}/`,
    profile_pic_url: owner.profile_pic_url,
    follower_count: null,
    following_count: null,
    post_count: null,
    post_count_text: null,
    is_private: false,
    is_verified: owner.is_verified,
    is_memorialized: false,
    is_unpublished: false,
    has_any_clips: true,
    is_coppa_enforced: null,
    latest_reel_media_unix: null,
    latest_reel_media_iso: null,
    bio_links: [],
    linked_facebook: null,
    threads: { badge_label: null, show_badge: false },
    pronouns: [],
    account_badges: [],
    highlights: [],
    highlights_has_next_page: false,
    og_title: null,
    og_description: null,
  };
}

export const App: React.FC = () => {
  const [theme, setTheme] = useState<"light" | "dark">(loadTheme);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [viewMode, setViewMode] = useState<AppViewMode>("home");
  const [report, setReport] = useState<FullReport | null>(null);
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

  // Modal state for items clicked from the Home Feed or Explore grid
  const [homeModalItem, setHomeModalItem] = useState<HomeFeedItem | null>(null);
  const [exploreViewer, setExploreViewer] = useState<{
    reels: ReelItem[];
    index: number;
    profile: ProfileData;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);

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
      setViewMode("profile");
      setSearchOpen(false);
      setModalSelection(null);
      setReelViewerIndex(null);
      setHomeModalItem(null);
      setExploreViewer(null);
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
        document.title = `${loaded.profile.full_name || loaded.profile.username} (@${loaded.profile.username}) • Instagram`;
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
      setViewMode("reels");
      document.title = "Reels • Instagram";
    } else if (initial.mode === "explore") {
      setViewMode("explore");
      document.title = "Explore • Instagram";
    } else if (initial.mode === "profile" && initial.username) {
      void fetchProfile(initial.username, { pushUrl: false });
    } else {
      setViewMode("home");
      document.title = "Instagram";
    }

    const onPopState = () => {
      const route = readRouteFromLocation();
      setSearchOpen(false);
      setModalSelection(null);
      setReelViewerIndex(null);
      setHomeModalItem(null);
      setExploreViewer(null);

      if (route.mode === "reels") {
        setViewMode("reels");
        document.title = "Reels • Instagram";
      } else if (route.mode === "explore") {
        setViewMode("explore");
        document.title = "Explore • Instagram";
      } else if (route.mode === "profile" && route.username) {
        void fetchProfile(route.username, { pushUrl: false });
      } else {
        setViewMode("home");
        setErrorMsg(null);
        setQuickInput("");
        document.title = "Instagram";
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [fetchProfile]);

  const handleGoHome = () => {
    abortRef.current?.abort();
    setLoading(false);
    setViewMode("home");
    setSearchOpen(false);
    setModalSelection(null);
    setReelViewerIndex(null);
    setHomeModalItem(null);
    setExploreViewer(null);
    setErrorMsg(null);
    setQuickInput("");
    document.title = "Instagram";
    if (window.location.pathname !== "/") {
      window.history.pushState({}, "", "/");
    }
  };

  const handleOpenExplore = () => {
    abortRef.current?.abort();
    setLoading(false);
    setViewMode("explore");
    setSearchOpen(false);
    setModalSelection(null);
    setReelViewerIndex(null);
    setHomeModalItem(null);
    setExploreViewer(null);
    setErrorMsg(null);
    document.title = "Explore • Instagram";
    if (window.location.pathname !== "/explore") {
      window.history.pushState({ explore: true }, "", "/explore");
    }
  };

  const handleOpenReelsFeed = () => {
    abortRef.current?.abort();
    setLoading(false);
    setViewMode("reels");
    setSearchOpen(false);
    setModalSelection(null);
    setReelViewerIndex(null);
    setHomeModalItem(null);
    setExploreViewer(null);
    setErrorMsg(null);
    document.title = "Reels • Instagram";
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

  const handleSelectExploreItem = (items: ExploreReelItem[], idx: number) => {
    const mapped: ReelItem[] = items.map((it) => ({
      id: it.id,
      shortcode: it.shortcode,
      url: it.url,
      type: "XIGPolarisVideoMedia",
      product_type: "clips",
      image_url: it.image_url,
      like_count: null,
      comment_count: null,
      play_count: null,
      like_and_view_counts_disabled: false,
      is_pinned: false,
      author: null,
      is_collaboration: false,
      estimated_taken_at: null,
    }));
    setExploreViewer({
      reels: mapped,
      index: idx,
      profile: syntheticProfileFromOwner({
        id: "explore",
        username: items[idx]?.topic || "explore",
        full_name: items[idx]?.section_title || "Instagram Explore",
        profile_pic_url: items[idx]?.image_url || null,
        is_verified: false,
      }),
    });
  };

  return (
    <div className="ig-shell">
      <Sidebar
        viewMode={viewMode}
        hasProfile={Boolean(report)}
        activeTab={activeTab}
        searchOpen={searchOpen}
        theme={theme}
        onGoHome={handleGoHome}
        onOpenExplore={handleOpenExplore}
        onOpenReelsFeed={handleOpenReelsFeed}
        onToggleSearch={() => setSearchOpen((o) => !o)}
        onSelectTab={(tab) => {
          setViewMode("profile");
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
            placeholder="Search"
            aria-label="Search Instagram username"
          />
        </form>
      </header>

      <main className={`ig-main ${viewMode === "reels" ? "is-reels-feed" : ""}`}>
        {health && !health.configured && (
          <div className="ig-banner ig-banner-warn" role="alert">
            <strong>Vercel setup incomplete:</strong> Missing environment variable(s){" "}
            <code>{health.missing_env.join(", ")}</code>. Add them in Vercel Project Settings → Environment Variables and redeploy.
          </div>
        )}

        {/* Quick Top Search Bar on Profile View */}
        {viewMode === "profile" && report && (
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

        {/* Home View (instagram.com/) */}
        {viewMode === "home" && (
          <HomeFeedView
            recents={recents}
            onSelectUsername={(u) => void fetchProfile(u)}
            onOpenSearch={() => setSearchOpen(true)}
            onOpenExplore={handleOpenExplore}
            onOpenReels={handleOpenReelsFeed}
            onOpenFeedItem={(item) => setHomeModalItem(item)}
          />
        )}

        {/* Explore View (instagram.com/explore/) */}
        {viewMode === "explore" && (
          <ExploreGridView onSelectExploreItem={handleSelectExploreItem} />
        )}

        {/* Reels Doom-Scroll View (instagram.com/reels/) */}
        {viewMode === "reels" && (
          <ReelsFeedView onSelectUsername={(u) => void fetchProfile(u)} />
        )}

        {/* Profile Loading Skeleton */}
        {viewMode === "profile" && loading && (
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

        {/* Active Profile View (instagram.com/<username>/) */}
        {viewMode === "profile" && !loading && report && (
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

      {/* Profile Post/Reel Modals */}
      {viewMode === "profile" && report && (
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

      {/* Home Feed Item Lightbox */}
      {homeModalItem && (
        <MediaModal
          selection={{ kind: homeModalItem.kind, index: 0 }}
          profile={syntheticProfileFromOwner(homeModalItem.owner)}
          posts={
            homeModalItem.kind === "post"
              ? [
                  {
                    id: homeModalItem.id,
                    shortcode: homeModalItem.shortcode,
                    url: homeModalItem.url,
                    type: homeModalItem.type,
                    media_type: homeModalItem.media_type ?? 1,
                    media_type_name: homeModalItem.media_type_name ?? "image",
                    product_type: homeModalItem.product_type,
                    caption: homeModalItem.caption ?? null,
                    accessibility_caption: homeModalItem.accessibility_caption ?? null,
                    image_url: homeModalItem.image_url,
                    carousel_media_count: homeModalItem.carousel_media_count ?? null,
                    author: homeModalItem.author,
                    is_collaboration: homeModalItem.is_collaboration,
                    estimated_taken_at: homeModalItem.estimated_taken_at,
                  },
                ]
              : []
          }
          reels={
            homeModalItem.kind === "reel"
              ? [
                  {
                    id: homeModalItem.id,
                    shortcode: homeModalItem.shortcode,
                    url: homeModalItem.url,
                    type: homeModalItem.type,
                    product_type: homeModalItem.product_type,
                    image_url: homeModalItem.image_url,
                    like_count: homeModalItem.like_count ?? null,
                    comment_count: homeModalItem.comment_count ?? null,
                    play_count: homeModalItem.play_count ?? null,
                    like_and_view_counts_disabled: Boolean(
                      homeModalItem.like_and_view_counts_disabled
                    ),
                    is_pinned: false,
                    author: homeModalItem.author,
                    is_collaboration: homeModalItem.is_collaboration,
                    estimated_taken_at: homeModalItem.estimated_taken_at,
                  },
                ]
              : []
          }
          onClose={() => setHomeModalItem(null)}
          onChangeSelection={() => {}}
          onSelectUsername={(u) => void fetchProfile(u)}
        />
      )}

      {/* Explore Tile Scrollable Reel Viewer */}
      {exploreViewer && (
        <ReelViewerModal
          reels={exploreViewer.reels}
          index={exploreViewer.index}
          profile={exploreViewer.profile}
          pagination={{ has_next_page: false, end_cursor: null }}
          loadingMore={false}
          onClose={() => setExploreViewer(null)}
          onChangeIndex={(nextIdx) =>
            setExploreViewer((prev) => (prev ? { ...prev, index: nextIdx } : null))
          }
          onLoadMore={() => {}}
          onSelectUsername={(u) => void fetchProfile(u)}
        />
      )}
    </div>
  );
};
