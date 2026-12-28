import React, { useEffect, useState } from "react";
import type {
  ApiErrorPayload,
  HomeFeedItem,
  HomeFeedResponse,
  RecentSearch,
} from "../types";
import {
  downloadJsonFile,
  formatCompactNumber,
  formatDisplayDate,
  formatExactNumber,
  proxyMediaUrl,
} from "../utils/format";
import {
  BookmarkIcon,
  CarouselIcon,
  CommentOutlineIcon,
  HeartOutlineIcon,
  InstagramGlyphIcon,
  MoreDotsIcon,
  RefreshIcon,
  SearchIcon,
  ShareIcon,
  VerifiedBadgeIcon,
  VideoPlayIcon,
} from "./Icons";
import { RichText } from "./RichText";

interface HomeFeedViewProps {
  recents: RecentSearch[];
  onSelectUsername: (username: string) => void;
  onOpenSearch: () => void;
  onOpenExplore: () => void;
  onOpenReels: () => void;
  onOpenFeedItem: (item: HomeFeedItem) => void;
}

export const HomeFeedView: React.FC<HomeFeedViewProps> = ({
  recents,
  onSelectUsername,
  onOpenSearch,
  onOpenExplore,
  onOpenReels,
  onOpenFeedItem,
}) => {
  const [data, setData] = useState<HomeFeedResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [quickQuery, setQuickQuery] = useState("");

  const fetchFeed = (fresh = false) => {
    setLoading(true);
    setErrorMsg(null);
    const customHandles = recents
      .slice(0, 3)
      .map((r) => r.username)
      .filter(Boolean);
    const defaults = ["instagram", "nasa", "natgeo", "google", "spacex", "redbull"];
    const merged = [...new Set([...customHandles, ...defaults])].slice(0, 6);

    const qs = new URLSearchParams({ usernames: merged.join(",") });
    if (fresh) qs.set("fresh", "1");

    fetch(`/api/home_feed?${qs.toString()}`)
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) {
          throw new Error((body as ApiErrorPayload).error || `Request failed (${res.status})`);
        }
        return body as HomeFeedResponse;
      })
      .then((loaded) => setData(loaded))
      .catch((err) => setErrorMsg((err as Error).message || "Could not load home feed."))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchFeed(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleLike = (id: string) => {
    setLikedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSaveJson = (item: HomeFeedItem) => {
    setSavedIds((prev) => new Set(prev).add(item.id));
    downloadJsonFile(`${item.owner.username}_${item.shortcode ?? item.id}.json`, item);
  };

  const handleCopyUrl = async (item: HomeFeedItem) => {
    if (!item.url) return;
    try {
      await navigator.clipboard.writeText(item.url);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  const handleQuickLookup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickQuery.trim()) return;
    onSelectUsername(quickQuery);
    setQuickQuery("");
  };

  return (
    <div className="ig-home-layout">
      {/* Main Feed Column */}
      <div className="ig-home-feed-col">
        {/* Stories Tray */}
        <section className="ig-stories-tray" aria-label="Stories">
          {loading && !data ? (
            <div className="ig-stories-scroll">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="ig-story-skeleton">
                  <div className="ig-story-skel-ring" />
                  <div className="ig-story-skel-name" />
                </div>
              ))}
            </div>
          ) : (
            <div className="ig-stories-scroll">
              {(data?.stories ?? []).map((story) => (
                <button
                  key={story.username}
                  type="button"
                  className="ig-story-bubble"
                  onClick={() => onSelectUsername(story.username)}
                  title={`Open @${story.username}`}
                >
                  <span className={`ig-story-ring ${story.has_story ? "is-active" : ""}`}>
                    <span className="ig-story-avatar">
                      {story.profile_pic_url ? (
                        <img
                          src={proxyMediaUrl(story.profile_pic_url)}
                          alt={story.username}
                          loading="lazy"
                        />
                      ) : (
                        <span className="ig-avatar-fallback">{story.username[0]?.toUpperCase()}</span>
                      )}
                    </span>
                  </span>
                  <span className="ig-story-name">{story.username}</span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Error state */}
        {errorMsg && (
          <div className="ig-home-error-card">
            <p>{errorMsg}</p>
            <button type="button" className="ig-primary-btn" onClick={() => fetchFeed(true)}>
              Retry
            </button>
          </div>
        )}

        {/* Loading Feed Skeletons */}
        {loading && !data && (
          <div className="ig-feed-stream">
            {Array.from({ length: 2 }).map((_, idx) => (
              <article key={idx} className="ig-feed-card">
                <div className="ig-feed-card-head">
                  <div className="ig-skel-avatar-sm" />
                  <div className="ig-skeleton-line w-40" />
                </div>
                <div className="ig-feed-skel-media" />
              </article>
            ))}
          </div>
        )}

        {/* Real Instagram Feed Cards */}
        {data && (
          <div className="ig-feed-stream">
            {data.feed.map((item) => {
              const isLiked = likedIds.has(item.id);
              const isSaved = savedIds.has(item.id);
              const isExpanded = expandedIds.has(item.id);
              const isVideo = item.kind === "reel" || item.media_type === 2;
              const isCarousel = item.media_type === 8 || (item.carousel_media_count ?? 0) > 1;
              const captionText = item.caption ?? "";
              const needsTruncate = captionText.length > 135 && !isExpanded;

              return (
                <article key={`${item.kind}-${item.id}`} className="ig-feed-card">
                  {/* Card Header */}
                  <div className="ig-feed-card-head">
                    <div className="ig-feed-card-author">
                      <button
                        type="button"
                        className="ig-feed-avatar-btn"
                        onClick={() => onSelectUsername(item.owner.username)}
                      >
                        {item.owner.profile_pic_url ? (
                          <img
                            src={proxyMediaUrl(item.owner.profile_pic_url)}
                            alt={item.owner.username}
                            loading="lazy"
                          />
                        ) : (
                          <span>{item.owner.username[0]?.toUpperCase()}</span>
                        )}
                      </button>

                      <div className="ig-feed-author-meta">
                        <div className="ig-feed-author-line">
                          <button
                            type="button"
                            className="ig-plain-btn"
                            onClick={() => onSelectUsername(item.owner.username)}
                          >
                            {item.owner.username}
                          </button>
                          {item.owner.is_verified && <VerifiedBadgeIcon size={13} />}
                          {item.is_collaboration && item.author?.username && (
                            <>
                              <span className="ig-feed-dot">and</span>
                              <button
                                type="button"
                                className="ig-plain-btn"
                                onClick={() => onSelectUsername(item.author!.username!)}
                              >
                                {item.author.username}
                              </button>
                            </>
                          )}
                          {item.estimated_taken_at && (
                            <>
                              <span className="ig-feed-dot">•</span>
                              <time className="ig-feed-time">
                                {formatDisplayDate(item.estimated_taken_at)}
                              </time>
                            </>
                          )}
                        </div>
                        {item.kind === "reel" && (
                          <span className="ig-feed-sublabel">Reels · Public clip</span>
                        )}
                      </div>
                    </div>

                    <div className="ig-feed-card-head-right">
                      {item.url && (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ig-icon-btn"
                          title="Open on Instagram"
                        >
                          <MoreDotsIcon size={18} />
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Card Media Stage */}
                  <button
                    type="button"
                    className="ig-feed-media-box"
                    onClick={() => onOpenFeedItem(item)}
                    aria-label={`Open ${item.kind} by ${item.owner.username}`}
                  >
                    {item.image_url ? (
                      <img
                        src={proxyMediaUrl(item.image_url)}
                        alt={item.accessibility_caption || `Post by ${item.owner.username}`}
                        loading="lazy"
                      />
                    ) : (
                      <div className="ig-tile-fallback">Media preview unavailable</div>
                    )}

                    <div className="ig-feed-media-badges">
                      {isCarousel && <CarouselIcon size={20} />}
                      {isVideo && (
                        <span className="ig-feed-video-pill">
                          <VideoPlayIcon size={14} />
                          <span>{item.kind === "reel" ? "Reel" : "Video"}</span>
                        </span>
                      )}
                    </div>
                  </button>

                  {/* Action Icon Bar */}
                  <div className="ig-feed-actions">
                    <div className="ig-feed-actions-left">
                      <button
                        type="button"
                        className="ig-feed-act-btn"
                        onClick={() => toggleLike(item.id)}
                        aria-label="Like"
                      >
                        <HeartOutlineIcon size={24} filled={isLiked} />
                      </button>
                      <button
                        type="button"
                        className="ig-feed-act-btn"
                        onClick={() => onOpenFeedItem(item)}
                        aria-label="Inspect post details"
                      >
                        <CommentOutlineIcon size={24} />
                      </button>
                      <button
                        type="button"
                        className="ig-feed-act-btn"
                        onClick={() => void handleCopyUrl(item)}
                        aria-label="Copy link"
                        title="Copy Instagram link"
                      >
                        <ShareIcon size={23} />
                      </button>
                      {copiedId === item.id && <span className="ig-copied-tag">Copied!</span>}
                    </div>

                    <button
                      type="button"
                      className="ig-feed-act-btn"
                      onClick={() => handleSaveJson(item)}
                      aria-label="Download JSON"
                      title="Export item JSON"
                    >
                      <BookmarkIcon size={23} saved={isSaved} />
                    </button>
                  </div>

                  {/* Likes / Plays & Caption */}
                  <div className="ig-feed-card-body">
                    {(item.like_count != null || item.play_count != null) && (
                      <div className="ig-feed-counts-line">
                        {item.like_count != null && !item.like_and_view_counts_disabled && (
                          <span title={formatExactNumber(item.like_count)}>
                            {formatExactNumber(item.like_count + (isLiked ? 1 : 0))} likes
                          </span>
                        )}
                        {item.play_count != null && !item.like_and_view_counts_disabled && (
                          <span title={formatExactNumber(item.play_count)}>
                            {item.like_count != null ? " · " : ""}
                            {formatCompactNumber(item.play_count)} plays
                          </span>
                        )}
                      </div>
                    )}

                    {captionText && (
                      <div className="ig-feed-caption">
                        <button
                          type="button"
                          className="ig-plain-btn ig-feed-caption-user"
                          onClick={() => onSelectUsername(item.owner.username)}
                        >
                          {item.owner.username}
                        </button>{" "}
                        <RichText
                          text={needsTruncate ? `${captionText.slice(0, 135)}...` : captionText}
                          onSelectUsername={onSelectUsername}
                        />
                        {needsTruncate && (
                          <button
                            type="button"
                            className="ig-feed-more-btn"
                            onClick={() =>
                              setExpandedIds((prev) => new Set(prev).add(item.id))
                            }
                          >
                            more
                          </button>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      className="ig-feed-view-all-btn"
                      onClick={() => onOpenFeedItem(item)}
                    >
                      {isVideo
                        ? "Watch video & view OSINT metadata"
                        : isCarousel
                          ? `View all ${item.carousel_media_count ?? ""} slides & metadata`
                          : "View post & OSINT metadata"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Right Sidebar (exact instagram.com desktop right rail) */}
      <aside className="ig-home-right-rail" aria-label="Suggested profiles and lookup">
        <div className="ig-right-self-row">
          <div className="ig-right-self-info">
            <span className="ig-right-self-avatar">
              <InstagramGlyphIcon size={22} />
            </span>
            <div>
              <strong>instaosint</strong>
              <span>Anonymous Public Client</span>
            </div>
          </div>
          <button type="button" className="ig-text-action" onClick={onOpenSearch}>
            Lookup
          </button>
        </div>

        <form className="ig-right-lookup-form" onSubmit={handleQuickLookup}>
          <SearchIcon size={14} className="ig-search-input-icon" />
          <input
            type="text"
            value={quickQuery}
            onChange={(e) => setQuickQuery(e.target.value)}
            placeholder="Inspect @username or URL..."
            aria-label="Inspect username"
          />
          {quickQuery.trim() && (
            <button type="submit" className="ig-text-action">
              Go
            </button>
          )}
        </form>

        <div className="ig-right-section-head">
          <span>Suggested for you</span>
          <div className="ig-right-head-actions">
            <button
              type="button"
              className="ig-right-refresh-btn"
              onClick={() => fetchFeed(true)}
              disabled={loading}
              title="Refresh home feed"
            >
              <RefreshIcon size={13} className={loading ? "ig-spin" : ""} />
            </button>
            <button type="button" className="ig-right-see-all" onClick={onOpenExplore}>
              See All
            </button>
          </div>
        </div>

        <div className="ig-right-suggestions">
          {(data?.suggestions ?? []).slice(0, 5).map((acc) => (
            <div key={acc.username} className="ig-right-sug-row">
              <button
                type="button"
                className="ig-right-sug-user"
                onClick={() => onSelectUsername(acc.username)}
              >
                <span className="ig-right-sug-avatar">
                  {acc.profile_pic_url ? (
                    <img src={proxyMediaUrl(acc.profile_pic_url)} alt={acc.username} />
                  ) : (
                    <span>{acc.username[0]?.toUpperCase()}</span>
                  )}
                </span>
                <span className="ig-right-sug-text">
                  <span className="ig-right-sug-name">
                    {acc.username}
                    {acc.is_verified && <VerifiedBadgeIcon size={12} />}
                  </span>
                  <span className="ig-right-sug-sub">
                    {acc.follower_count != null
                      ? `${formatCompactNumber(acc.follower_count)} followers`
                      : acc.full_name || "Public profile"}
                  </span>
                </span>
              </button>
              <button
                type="button"
                className="ig-text-action"
                onClick={() => onSelectUsername(acc.username)}
              >
                View
              </button>
            </div>
          ))}
        </div>

        <footer className="ig-right-footer">
          <div className="ig-right-footer-links">
            <button type="button" onClick={onOpenExplore}>Explore</button>
            <span>·</span>
            <button type="button" onClick={onOpenReels}>Reels</button>
            <span>·</span>
            <button type="button" onClick={onOpenSearch}>Search</button>
            <span>·</span>
            <a href="/api/health" target="_blank" rel="noopener noreferrer">API</a>
            <span>·</span>
            <a
              href="https://github.com/prince-m2hgamerz/instaOSINT"
              target="_blank"
              rel="noopener noreferrer"
            >
              GitHub
            </a>
          </div>
          <div className="ig-right-copyright">
            © 2026 INSTAOSINT · PUBLIC LOGGED-OUT VIEW
          </div>
        </footer>
      </aside>
    </div>
  );
};
