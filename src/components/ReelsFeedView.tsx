import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ApiErrorPayload,
  ExploreReelItem,
  ExploreReelsResponse,
  MediaDetail,
} from "../types";
import {
  formatCompactNumber,
  formatDateTimeUtc,
  formatExactNumber,
  proxyMediaUrl,
} from "../utils/format";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  CloseIcon,
  CommentIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  HeartIcon,
  InfoIcon,
  MusicNoteIcon,
  PauseIcon,
  RefreshIcon,
  ShareIcon,
  VerifiedBadgeIcon,
  VolumeOffIcon,
  VolumeOnIcon,
} from "./Icons";
import { RichText } from "./RichText";

interface ReelsFeedViewProps {
  onSelectUsername: (username: string) => void;
}

const SPEED_OPTIONS = [1, 1.25, 1.5, 2] as const;

interface FeedSlideProps {
  item: ExploreReelItem;
  slideIdx: number;
  isActive: boolean;
  isNearActive: boolean;
  detail: MediaDetail | undefined;
  muted: boolean;
  playbackRate: number;
  infoOpen: boolean;
  onToggleMute: () => void;
  onAutoMuteFallback: () => void;
  onCycleSpeed: () => void;
  onToggleInfo: () => void;
  onSelectUsername: (username: string) => void;
}

const FeedSlide: React.FC<FeedSlideProps> = ({
  item,
  slideIdx,
  isActive,
  isNearActive,
  detail,
  muted,
  playbackRate,
  infoOpen,
  onToggleMute,
  onAutoMuteFallback,
  onCycleSpeed,
  onToggleInfo,
  onSelectUsername,
}) => {
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [captionExpanded, setCaptionExpanded] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [useVideoProxy, setUseVideoProxy] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);

  const rawVideoUrl = detail?.video_url ?? item.video_url;
  const activeVideoUrl = useVideoProxy ? proxyMediaUrl(rawVideoUrl) : rawVideoUrl;
  const posterUrl = detail?.image_url ?? item.image_url;
  const author = detail?.author ?? null;

  const audioLabel = detail?.audio?.title
    ? detail.audio.artist && !detail.audio.is_original
      ? `${detail.audio.artist} · ${detail.audio.title}`
      : detail.audio.title
    : detail?.has_audio === false
      ? "No audio track"
      : item.topic
        ? `${item.topic} · Original audio`
        : "Original audio";

  useEffect(() => {
    setUseVideoProxy(false);
    setVideoFailed(false);
    setProgress(0);
  }, [item.shortcode]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = muted;
    el.playbackRate = playbackRate;
  }, [muted, playbackRate, activeVideoUrl]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    if (isActive) {
      el.muted = muted;
      el.playbackRate = playbackRate;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          if (!el.muted) {
            el.muted = true;
            onAutoMuteFallback();
            void el.play().catch(() => setPaused(true));
          } else {
            setPaused(true);
          }
        });
      }
      setPaused(false);
    } else {
      el.pause();
      setPaused(false);
    }
  }, [isActive, activeVideoUrl, muted, playbackRate, onAutoMuteFallback]);

  const togglePlayPause = () => {
    if (!isActive) return;
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
      setPaused(false);
    } else {
      el.pause();
      setPaused(true);
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const el = videoRef.current;
    if (!el || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    el.currentTime = pct * duration;
    setProgress(pct * 100);
  };

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <section
      className="ig-reel-snap-slide ig-global-reel-slide"
      data-reel-index={slideIdx}
      aria-label={`Reel ${slideIdx + 1}`}
    >
      <div className={`ig-reel-theater-shell ${infoOpen ? "with-info" : ""}`}>
        <div className="ig-reel-stage" onClick={togglePlayPause}>
          {isNearActive && !videoFailed ? (
            <video
              ref={videoRef}
              key={activeVideoUrl}
              src={activeVideoUrl}
              poster={posterUrl ? proxyMediaUrl(posterUrl) : undefined}
              autoPlay={isActive}
              loop
              playsInline
              muted={muted}
              preload={isActive ? "auto" : "metadata"}
              onPlay={() => setPaused(false)}
              onPause={() => {
                if (isActive) setPaused(true);
              }}
              onLoadedMetadata={(e) => {
                setDuration(e.currentTarget.duration || 0);
                e.currentTarget.playbackRate = playbackRate;
              }}
              onTimeUpdate={(e) => {
                const dur = e.currentTarget.duration || 0;
                if (dur > 0) {
                  setDuration(dur);
                  setProgress((e.currentTarget.currentTime / dur) * 100);
                }
              }}
              onError={() => {
                if (!useVideoProxy) {
                  setUseVideoProxy(true);
                } else {
                  setVideoFailed(true);
                }
              }}
            />
          ) : posterUrl ? (
            <img src={proxyMediaUrl(posterUrl)} alt={item.topic || item.shortcode} />
          ) : (
            <div className="ig-tile-fallback">Thumbnail unavailable</div>
          )}

          <div className="ig-reel-stage-top" onClick={(e) => e.stopPropagation()}>
            <div className="ig-reel-top-badges">
              {item.topic && (
                <span className="ig-reel-glass-pill">{item.topic}</span>
              )}
              {detail?.audio?.is_trending && (
                <span className="ig-reel-glass-pill">Trending</span>
              )}
            </div>

            <div className="ig-reel-top-controls">
              <button
                type="button"
                className="ig-reel-glass-btn"
                onClick={onCycleSpeed}
                title="Playback speed"
              >
                {playbackRate}x
              </button>
              <button
                type="button"
                className="ig-reel-glass-btn ig-reel-mute-btn"
                onClick={onToggleMute}
                aria-label={muted ? "Unmute" : "Mute"}
                title={muted ? "Unmute (M)" : "Mute (M)"}
              >
                {muted ? <VolumeOffIcon size={17} /> : <VolumeOnIcon size={17} />}
              </button>
            </div>
          </div>

          {paused && !videoFailed && (
            <div className="ig-reel-paused-badge" aria-hidden="true">
              <PauseIcon size={30} />
            </div>
          )}

          {isActive && videoFailed && (
            <div className="ig-reel-error-banner" onClick={(e) => e.stopPropagation()}>
              <span>Playback blocked by browser.</span>
              <a href={item.url} target="_blank" rel="noopener noreferrer">
                Open on Instagram ↗
              </a>
            </div>
          )}

          <div className="ig-reel-stage-bottom" onClick={(e) => e.stopPropagation()}>
            <div className="ig-reel-author-row">
              {author?.profile_pic_url && (
                <span className="ig-mini-avatar">
                  <img src={proxyMediaUrl(author.profile_pic_url)} alt={author.username} />
                </span>
              )}
              {author?.username ? (
                <button
                  type="button"
                  className="ig-reel-author-name"
                  onClick={() => onSelectUsername(author.username)}
                >
                  @{author.username}
                </button>
              ) : (
                <span className="ig-reel-author-name">{item.section_title}</span>
              )}
              {author?.is_verified && <VerifiedBadgeIcon size={14} />}
              {item.media_count && (
                <span className="ig-reel-collab-pill">
                  {formatCompactNumber(item.media_count)} posts
                </span>
              )}
            </div>

            {detail?.caption && (
              <div className={`ig-reel-caption-box ${captionExpanded ? "is-expanded" : ""}`}>
                <RichText text={detail.caption} onSelectUsername={onSelectUsername} />
                {detail.caption.length > 95 && (
                  <button
                    type="button"
                    className="ig-reel-more-cap"
                    onClick={() => setCaptionExpanded((v) => !v)}
                  >
                    {captionExpanded ? " less" : " ...more"}
                  </button>
                )}
              </div>
            )}

            <div className="ig-reel-audio-pill">
              <MusicNoteIcon size={13} />
              <span>{audioLabel}</span>
            </div>
          </div>

          <div
            className="ig-reel-scrubber"
            onClick={handleSeek}
            role="slider"
            aria-label="Reel playback progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress)}
          >
            <div className="ig-reel-scrubber-fill" style={{ width: `${progress}%` }} />
          </div>
        </div>

        <div className="ig-reel-actions-rail ig-global-reel-rail">
          <div className="ig-reel-action-stat" title={formatExactNumber(detail?.like_count)}>
            <span className="ig-reel-action-circle">
              <HeartIcon size={22} />
            </span>
            <span>
              {detail?.like_and_view_counts_disabled
                ? "Hidden"
                : detail?.like_count != null
                  ? formatCompactNumber(detail.like_count)
                  : "—"}
            </span>
          </div>

          <div className="ig-reel-action-stat" title={formatExactNumber(detail?.comment_count)}>
            <span className="ig-reel-action-circle">
              <CommentIcon size={22} />
            </span>
            <span>
              {detail?.comment_count != null
                ? formatCompactNumber(detail.comment_count)
                : "—"}
            </span>
          </div>

          <button
            type="button"
            className="ig-reel-action-btn"
            onClick={() => handleCopy("url", item.url)}
            title="Copy Reel link"
          >
            <span className="ig-reel-action-circle">
              <ShareIcon size={20} />
            </span>
            <span>{copiedKey === "url" ? "Copied" : "Share"}</span>
          </button>

          <a
            href={rawVideoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="ig-reel-action-btn"
            title="Open MP4 stream"
          >
            <span className="ig-reel-action-circle">
              <DownloadIcon size={20} />
            </span>
            <span>MP4</span>
          </a>

          <button
            type="button"
            className={`ig-reel-action-btn ${infoOpen ? "is-active" : ""}`}
            onClick={onToggleInfo}
            title="Toggle OSINT Details"
          >
            <span className="ig-reel-action-circle">
              <InfoIcon size={20} />
            </span>
            <span>OSINT</span>
          </button>
        </div>

        {infoOpen && (
          <aside className="ig-reel-info-drawer" aria-label="Reel OSINT Metadata">
            <div className="ig-sheet-header">
              <span>Reel Intelligence</span>
              <button
                type="button"
                className="ig-icon-btn"
                onClick={onToggleInfo}
                aria-label="Close info"
              >
                <CloseIcon size={16} />
              </button>
            </div>
            <div className="ig-reel-info-body">
              <dl className="ig-meta-dl">
                <div>
                  <dt>Shortcode</dt>
                  <dd>{item.shortcode}</dd>
                </div>
                <div>
                  <dt>Category</dt>
                  <dd>{item.section_title}</dd>
                </div>
                <div>
                  <dt>Trending Topic</dt>
                  <dd>{item.topic ?? "n/a"}</dd>
                </div>
                {author?.username && (
                  <div>
                    <dt>Creator</dt>
                    <dd>
                      <button
                        type="button"
                        className="ig-inline-link"
                        onClick={() => onSelectUsername(author.username)}
                      >
                        @{author.username}
                      </button>
                    </dd>
                  </div>
                )}
                {detail?.taken_at_iso && (
                  <div>
                    <dt>Taken At</dt>
                    <dd>{formatDateTimeUtc(detail.taken_at_iso)}</dd>
                  </div>
                )}
                <div>
                  <dt>Audio</dt>
                  <dd>{audioLabel}</dd>
                </div>
                {detail?.location?.name && (
                  <div>
                    <dt>Location</dt>
                    <dd>{detail.location.name}</dd>
                  </div>
                )}
              </dl>

              <div className="ig-reel-info-actions">
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ig-secondary-btn"
                >
                  <ExternalLinkIcon size={14} /> Instagram
                </a>
                <button
                  type="button"
                  className="ig-secondary-btn"
                  onClick={() => handleCopy("json", JSON.stringify(detail ?? item, null, 2))}
                >
                  <CopyIcon size={14} /> {copiedKey === "json" ? "Copied JSON" : "Copy JSON"}
                </button>
              </div>
            </div>
          </aside>
        )}
      </div>
    </section>
  );
};

export const ReelsFeedView: React.FC<ReelsFeedViewProps> = ({ onSelectUsername }) => {
  const [feed, setFeed] = useState<ExploreReelsResponse | null>(null);
  const [selectedSection, setSelectedSection] = useState<string>("ALL");
  const [shuffledItems, setShuffledItems] = useState<ExploreReelItem[] | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [detailsMap, setDetailsMap] = useState<Record<string, MediaDetail>>({});
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [infoOpen, setInfoOpen] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inFlightRef = useRef<Set<string>>(new Set());
  const detailsRef = useRef<Record<string, MediaDetail>>({});

  useEffect(() => {
    detailsRef.current = detailsMap;
  }, [detailsMap]);

  const loadFeed = useCallback((fresh = false) => {
    setLoading(true);
    setErrorMsg(null);
    const url = fresh ? "/api/reels_feed?fresh=1" : "/api/reels_feed";
    fetch(url)
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) {
          throw new Error((body as ApiErrorPayload).error || `Failed (${res.status})`);
        }
        return body as ExploreReelsResponse;
      })
      .then((data) => {
        setFeed(data);
        setShuffledItems(null);
        setSelectedSection("ALL");
        setActiveIndex(0);
        scrollRef.current?.scrollTo({ top: 0 });
      })
      .catch((err) => {
        setErrorMsg((err as Error).message || "Could not load public Reels feed.");
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadFeed(false);
  }, [loadFeed]);

  const baseItems = shuffledItems ?? feed?.items ?? [];
  const visibleItems = useMemo(() => {
    if (selectedSection === "ALL") return baseItems;
    return baseItems.filter((item) => item.section === selectedSection);
  }, [baseItems, selectedSection]);

  const ensureDetail = useCallback((shortcode: string) => {
    if (!shortcode || detailsRef.current[shortcode] || inFlightRef.current.has(shortcode)) {
      return;
    }
    inFlightRef.current.add(shortcode);
    fetch(`/api/item?shortcode=${encodeURIComponent(shortcode)}&kind=reel`)
      .then((res) => (res.ok ? res.json() : null))
      .then((loaded: MediaDetail | null) => {
        if (loaded) {
          setDetailsMap((prev) => ({ ...prev, [shortcode]: loaded }));
        }
      })
      .catch(() => {
        // fallback gracefully to base explore metadata
      })
      .finally(() => {
        inFlightRef.current.delete(shortcode);
      });
  }, []);

  useEffect(() => {
    for (let offset = 0; offset <= 2; offset++) {
      const target = visibleItems[activeIndex + offset];
      if (target?.shortcode) ensureDetail(target.shortcode);
    }
  }, [activeIndex, visibleItems, ensureDetail]);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container || visibleItems.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        let bestIdx: number | null = null;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            const rawIdx = (entry.target as HTMLElement).dataset.reelIndex;
            if (rawIdx !== undefined) {
              bestIdx = Number(rawIdx);
              bestRatio = entry.intersectionRatio;
            }
          }
        }
        if (bestIdx !== null && bestRatio >= 0.55 && bestIdx !== activeIndex) {
          setActiveIndex(bestIdx);
        }
      },
      { root: container, threshold: [0.55, 0.8] }
    );

    const slides = container.querySelectorAll<HTMLElement>(".ig-reel-snap-slide");
    slides.forEach((s) => observer.observe(s));
    return () => observer.disconnect();
  }, [visibleItems.length, activeIndex]);

  const scrollToSlide = useCallback(
    (targetIdx: number) => {
      const container = scrollRef.current;
      if (!container) return;
      const clamped = Math.max(0, Math.min(visibleItems.length - 1, targetIdx));
      const slide = container.querySelector<HTMLElement>(`[data-reel-index="${clamped}"]`);
      if (slide) {
        slide.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      setActiveIndex(clamped);
    },
    [visibleItems.length]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowDown" || e.key === "j" || e.key === "J") {
        e.preventDefault();
        scrollToSlide(activeIndex + 1);
      } else if (e.key === "ArrowUp" || e.key === "k" || e.key === "K") {
        e.preventDefault();
        scrollToSlide(activeIndex - 1);
      } else if (e.key === "m" || e.key === "M") {
        setMuted((m) => !m);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, scrollToSlide]);

  const handleShuffle = () => {
    const copy = [...(feed?.items ?? [])];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    setShuffledItems(copy);
    setActiveIndex(0);
    scrollRef.current?.scrollTo({ top: 0 });
  };

  const handleCycleSpeed = useCallback(() => {
    setPlaybackRate((curr) => {
      const idx = SPEED_OPTIONS.indexOf(curr as (typeof SPEED_OPTIONS)[number]);
      return SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    });
  }, []);

  if (loading && !feed) {
    return (
      <div className="ig-global-reels-loading">
        <span className="ig-mini-spinner ig-spinner-lg" />
        <p>Loading Instagram Reels feed...</p>
      </div>
    );
  }

  if (errorMsg && !feed) {
    return (
      <div className="ig-global-reels-loading">
        <p>{errorMsg}</p>
        <button type="button" className="ig-primary-btn" onClick={() => loadFeed(true)}>
          Retry
        </button>
      </div>
    );
  }

  return (
    <section className="ig-global-reels-wrap" aria-label="Instagram Reels Feed">
      {/* Top Floating Category Bar */}
      <div className="ig-global-reels-topbar">
        <div className="ig-global-reels-pills">
          <button
            type="button"
            className={`ig-global-cat-pill ${selectedSection === "ALL" ? "is-active" : ""}`}
            onClick={() => {
              setSelectedSection("ALL");
              setActiveIndex(0);
              scrollRef.current?.scrollTo({ top: 0 });
            }}
          >
            For You ({baseItems.length})
          </button>
          {(feed?.sections ?? []).map((sec) => (
            <button
              key={sec.id}
              type="button"
              className={`ig-global-cat-pill ${selectedSection === sec.id ? "is-active" : ""}`}
              onClick={() => {
                setSelectedSection(sec.id);
                setActiveIndex(0);
                scrollRef.current?.scrollTo({ top: 0 });
              }}
            >
              {sec.title}
            </button>
          ))}
        </div>

        <div className="ig-global-reels-tools">
          <button
            type="button"
            className="ig-global-cat-pill"
            onClick={handleShuffle}
            title="Shuffle reels"
          >
            Shuffle
          </button>
          <button
            type="button"
            className="ig-global-cat-pill"
            onClick={() => loadFeed(true)}
            disabled={loading}
            title="Load fresh trending reels"
          >
            <RefreshIcon size={13} className={loading ? "ig-spin" : ""} /> Refresh
          </button>
        </div>
      </div>

      {/* Desktop Up/Down Switchers */}
      <div className="ig-reel-nav-stack ig-global-nav-stack">
        <button
          type="button"
          className="ig-reel-nav-circle ig-global-nav-circle"
          onClick={() => scrollToSlide(activeIndex - 1)}
          disabled={activeIndex <= 0}
          aria-label="Previous reel"
          title="Previous reel (↑)"
        >
          <ChevronUpIcon size={22} />
        </button>
        <span className="ig-global-index-badge">
          {activeIndex + 1}/{visibleItems.length}
        </span>
        <button
          type="button"
          className="ig-reel-nav-circle ig-global-nav-circle"
          onClick={() => scrollToSlide(activeIndex + 1)}
          disabled={activeIndex >= visibleItems.length - 1}
          aria-label="Next reel"
          title="Next reel (↓)"
        >
          <ChevronDownIcon size={22} />
        </button>
      </div>

      {/* Vertical Scroll-Snap Doom-Scroll Feed */}
      <div ref={scrollRef} className="ig-reel-scroll-feed ig-global-scroll-feed">
        {visibleItems.map((item, idx) => (
          <FeedSlide
            key={`${item.shortcode}-${idx}`}
            item={item}
            slideIdx={idx}
            isActive={idx === activeIndex}
            isNearActive={Math.abs(idx - activeIndex) <= 1}
            detail={detailsMap[item.shortcode]}
            muted={muted}
            playbackRate={playbackRate}
            infoOpen={infoOpen}
            onToggleMute={() => setMuted((m) => !m)}
            onAutoMuteFallback={() => setMuted(true)}
            onCycleSpeed={handleCycleSpeed}
            onToggleInfo={() => setInfoOpen((v) => !v)}
            onSelectUsername={onSelectUsername}
          />
        ))}
      </div>
    </section>
  );
};
