import React, { useCallback, useEffect, useRef, useState } from "react";
import type { MediaDetail, PageInfo, ProfileData, ReelItem } from "../types";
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
  PinIcon,
  ShareIcon,
  VerifiedBadgeIcon,
  VideoPlayIcon,
  VolumeOffIcon,
  VolumeOnIcon,
} from "./Icons";
import { RichText } from "./RichText";

interface ReelViewerModalProps {
  reels: ReelItem[];
  index: number | null;
  profile: ProfileData;
  pagination: PageInfo;
  loadingMore: boolean;
  onClose: () => void;
  onChangeIndex: (nextIndex: number) => void;
  onLoadMore: () => void;
  onSelectUsername: (username: string) => void;
}

const SPEED_OPTIONS = [1, 1.25, 1.5, 2] as const;

interface ReelSlideProps {
  reel: ReelItem;
  slideIdx: number;
  isActive: boolean;
  isNearActive: boolean;
  profile: ProfileData;
  detail: MediaDetail | undefined;
  detailLoading: boolean;
  detailError: string | undefined;
  muted: boolean;
  playbackRate: number;
  infoOpen: boolean;
  onToggleMute: () => void;
  onAutoMuteFallback: () => void;
  onCycleSpeed: () => void;
  onToggleInfo: () => void;
  onClose: () => void;
  onSelectUsername: (username: string) => void;
}

const ReelSlide: React.FC<ReelSlideProps> = ({
  reel,
  slideIdx,
  isActive,
  isNearActive,
  profile,
  detail,
  detailLoading,
  detailError,
  muted,
  playbackRate,
  infoOpen,
  onToggleMute,
  onAutoMuteFallback,
  onCycleSpeed,
  onToggleInfo,
  onClose,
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

  const rawVideoUrl = detail?.video_url ?? null;
  const activeVideoUrl = rawVideoUrl
    ? useVideoProxy
      ? proxyMediaUrl(rawVideoUrl)
      : rawVideoUrl
    : null;
  const posterUrl = detail?.image_url ?? reel.image_url;

  const audioLabel = detail?.audio?.title
    ? detail.audio.artist && !detail.audio.is_original
      ? `${detail.audio.artist} · ${detail.audio.title}`
      : detail.audio.title
    : detail?.has_audio === false
      ? "No audio track"
      : "Original audio";

  useEffect(() => {
    setUseVideoProxy(false);
    setVideoFailed(false);
    setProgress(0);
  }, [reel.shortcode]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = muted;
    el.playbackRate = playbackRate;
  }, [muted, playbackRate, activeVideoUrl]);

  // Play when this slide is active in viewport; pause when scrolled away
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    if (isActive) {
      el.muted = muted;
      el.playbackRate = playbackRate;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          // Browser blocked unmuted autoplay on scroll -> mute and play smoothly
          if (!el.muted) {
            el.muted = true;
            onAutoMuteFallback();
            void el.play().catch(() => {
              setPaused(true);
            });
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
      className="ig-reel-snap-slide"
      data-reel-index={slideIdx}
      aria-label={`Reel ${slideIdx + 1}`}
    >
      <div className={`ig-reel-theater-shell ${infoOpen ? "with-info" : ""}`}>
        {/* 9:16 Vertical Video Stage */}
        <div className="ig-reel-stage" onClick={togglePlayPause}>
          {isNearActive && activeVideoUrl && !videoFailed ? (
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
            <img src={proxyMediaUrl(posterUrl)} alt={`Reel ${reel.shortcode ?? ""}`} />
          ) : (
            <div className="ig-tile-fallback">Thumbnail unavailable</div>
          )}

          {/* Top Controls inside Reel */}
          <div className="ig-reel-stage-top" onClick={(e) => e.stopPropagation()}>
            <div className="ig-reel-top-badges">
              {reel.is_pinned && (
                <span className="ig-reel-glass-pill">
                  <PinIcon size={12} /> Pinned
                </span>
              )}
              {detail?.audio?.is_trending && (
                <span className="ig-reel-glass-pill">Trending Audio</span>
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

          {/* Center Paused Indicator */}
          {paused && activeVideoUrl && !videoFailed && (
            <div className="ig-reel-paused-badge" aria-hidden="true">
              <PauseIcon size={30} />
            </div>
          )}

          {/* Loading / Error Pill */}
          {isActive && detailLoading && (
            <div className="ig-media-loading-pill">
              <span className="ig-mini-spinner" />
              <span>Loading reel...</span>
            </div>
          )}

          {isActive && (detailError || videoFailed) && (
            <div className="ig-reel-error-banner" onClick={(e) => e.stopPropagation()}>
              <span>{detailError || "Playback blocked by browser."}</span>
              {reel.url && (
                <a href={reel.url} target="_blank" rel="noopener noreferrer">
                  Open on Instagram ↗
                </a>
              )}
            </div>
          )}

          {/* Bottom-Left Author, Caption & Audio */}
          <div className="ig-reel-stage-bottom" onClick={(e) => e.stopPropagation()}>
            <div className="ig-reel-author-row">
              <span className="ig-mini-avatar">
                {profile.profile_pic_url ? (
                  <img src={proxyMediaUrl(profile.profile_pic_url)} alt={profile.username} />
                ) : (
                  <span>{profile.username[0]?.toUpperCase()}</span>
                )}
              </span>
              <button
                type="button"
                className="ig-reel-author-name"
                onClick={() => {
                  onClose();
                  onSelectUsername(profile.username);
                }}
              >
                {profile.username}
              </button>
              {profile.is_verified && <VerifiedBadgeIcon size={14} />}
              {reel.is_collaboration && reel.author?.username && (
                <button
                  type="button"
                  className="ig-reel-collab-pill"
                  onClick={() => {
                    onClose();
                    onSelectUsername(reel.author!.username!);
                  }}
                >
                  with @{reel.author.username}
                </button>
              )}
            </div>

            {detail?.caption && (
              <div className={`ig-reel-caption-box ${captionExpanded ? "is-expanded" : ""}`}>
                <RichText
                  text={detail.caption}
                  onSelectUsername={(u) => {
                    onClose();
                    onSelectUsername(u);
                  }}
                />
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

          {/* Interactive Progress Scrubber */}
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

        {/* Right-Side Instagram Reels Action Column */}
        <div className="ig-reel-actions-rail">
          <div className="ig-reel-action-stat" title={formatExactNumber(reel.like_count)}>
            <span className="ig-reel-action-circle">
              <HeartIcon size={22} />
            </span>
            <span>
              {reel.like_and_view_counts_disabled
                ? "Hidden"
                : formatCompactNumber(reel.like_count)}
            </span>
          </div>

          <div className="ig-reel-action-stat" title={formatExactNumber(reel.comment_count)}>
            <span className="ig-reel-action-circle">
              <CommentIcon size={22} />
            </span>
            <span>{formatCompactNumber(reel.comment_count)}</span>
          </div>

          <div className="ig-reel-action-stat" title={formatExactNumber(reel.play_count)}>
            <span className="ig-reel-action-circle">
              <VideoPlayIcon size={20} />
            </span>
            <span>
              {reel.like_and_view_counts_disabled
                ? "Hidden"
                : formatCompactNumber(reel.play_count)}
            </span>
          </div>

          {reel.url && (
            <button
              type="button"
              className="ig-reel-action-btn"
              onClick={() => handleCopy("url", reel.url!)}
              title="Copy Reel link"
            >
              <span className="ig-reel-action-circle">
                <ShareIcon size={20} />
              </span>
              <span>{copiedKey === "url" ? "Copied" : "Share"}</span>
            </button>
          )}

          {rawVideoUrl && (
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
          )}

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

        {/* Optional Collapsible OSINT Info Drawer */}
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
                  <dt>Media PK</dt>
                  <dd>{reel.id || "n/a"}</dd>
                </div>
                <div>
                  <dt>Shortcode</dt>
                  <dd>{reel.shortcode ?? "n/a"}</dd>
                </div>
                <div>
                  <dt>{detail?.taken_at_iso ? "Taken At (Exact)" : "Est. Taken At"}</dt>
                  <dd>{formatDateTimeUtc(detail?.taken_at_iso ?? reel.estimated_taken_at)}</dd>
                </div>
                <div>
                  <dt>Audio</dt>
                  <dd>{audioLabel}</dd>
                </div>
                {detail?.width && detail?.height && (
                  <div>
                    <dt>Resolution</dt>
                    <dd>
                      {detail.width} × {detail.height}
                    </dd>
                  </div>
                )}
                {detail?.location?.name && (
                  <div>
                    <dt>Location</dt>
                    <dd>{detail.location.name}</dd>
                  </div>
                )}
                <div>
                  <dt>Engagement</dt>
                  <dd>
                    {formatExactNumber(reel.play_count)} plays ·{" "}
                    {formatExactNumber(reel.like_count)} likes ·{" "}
                    {formatExactNumber(reel.comment_count)} comments
                  </dd>
                </div>
              </dl>

              <div className="ig-reel-info-actions">
                {reel.url && (
                  <a
                    href={reel.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ig-secondary-btn"
                  >
                    <ExternalLinkIcon size={14} /> Instagram
                  </a>
                )}
                <button
                  type="button"
                  className="ig-secondary-btn"
                  onClick={() => handleCopy("json", JSON.stringify(detail ?? reel, null, 2))}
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

export const ReelViewerModal: React.FC<ReelViewerModalProps> = ({
  reels,
  index,
  profile,
  pagination,
  loadingMore,
  onClose,
  onChangeIndex,
  onLoadMore,
  onSelectUsername,
}) => {
  const [detailsMap, setDetailsMap] = useState<Record<string, MediaDetail>>({});
  const [loadingMap, setLoadingMap] = useState<Record<string, boolean>>({});
  const [errorsMap, setErrorsMap] = useState<Record<string, string>>({});
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [infoOpen, setInfoOpen] = useState(false);

  const feedRef = useRef<HTMLDivElement | null>(null);
  const inFlightRef = useRef<Set<string>>(new Set());
  const detailsRef = useRef<Record<string, MediaDetail>>({});
  const didInitialScrollRef = useRef(false);

  useEffect(() => {
    detailsRef.current = detailsMap;
  }, [detailsMap]);

  const activeIndex = index ?? 0;
  const isOpen = index !== null && reels.length > 0;

  const ensureDetail = useCallback((shortcode: string) => {
    if (!shortcode || detailsRef.current[shortcode] || inFlightRef.current.has(shortcode)) {
      return;
    }
    inFlightRef.current.add(shortcode);
    setLoadingMap((prev) => ({ ...prev, [shortcode]: true }));

    fetch(`/api/item?shortcode=${encodeURIComponent(shortcode)}&kind=reel`)
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body?.error || `Failed to load reel (${res.status})`);
        return body as MediaDetail;
      })
      .then((loaded) => {
        setDetailsMap((prev) => ({ ...prev, [shortcode]: loaded }));
      })
      .catch((err) => {
        setErrorsMap((prev) => ({
          ...prev,
          [shortcode]: (err as Error).message || "Could not resolve video stream.",
        }));
      })
      .finally(() => {
        inFlightRef.current.delete(shortcode);
        setLoadingMap((prev) => ({ ...prev, [shortcode]: false }));
      });
  }, []);

  // Load active reel + prefetch next 2 reels as user scrolls
  useEffect(() => {
    if (!isOpen) return;
    for (let offset = 0; offset <= 2; offset++) {
      const target = reels[activeIndex + offset];
      if (target?.shortcode) {
        ensureDetail(target.shortcode);
      }
    }
    if (
      activeIndex >= reels.length - 2 &&
      pagination.has_next_page &&
      pagination.end_cursor &&
      !loadingMore
    ) {
      onLoadMore();
    }
  }, [isOpen, activeIndex, reels, pagination, loadingMore, onLoadMore, ensureDetail]);

  // Scroll to the clicked reel immediately on open
  useEffect(() => {
    if (!isOpen) {
      didInitialScrollRef.current = false;
      return;
    }
    if (didInitialScrollRef.current) return;
    didInitialScrollRef.current = true;
    const container = feedRef.current;
    if (!container) return;
    const slide = container.querySelector<HTMLElement>(`[data-reel-index="${activeIndex}"]`);
    if (slide) {
      slide.scrollIntoView({ behavior: "instant" as ScrollBehavior, block: "start" });
    }
  }, [isOpen, activeIndex]);

  // Track which slide is currently snapped in view via IntersectionObserver
  useEffect(() => {
    if (!isOpen) return;
    const container = feedRef.current;
    if (!container) return;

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
          onChangeIndex(bestIdx);
        }
      },
      { root: container, threshold: [0.55, 0.8] }
    );

    const slides = container.querySelectorAll<HTMLElement>(".ig-reel-snap-slide");
    slides.forEach((s) => observer.observe(s));
    return () => observer.disconnect();
  }, [isOpen, reels.length, activeIndex, onChangeIndex]);

  const scrollToSlide = useCallback(
    (targetIdx: number) => {
      if (targetIdx >= reels.length) {
        if (pagination.has_next_page && pagination.end_cursor && !loadingMore) {
          onLoadMore();
        }
        return;
      }
      const container = feedRef.current;
      if (!container) return;
      const clamped = Math.max(0, targetIdx);
      const slide = container.querySelector<HTMLElement>(`[data-reel-index="${clamped}"]`);
      if (slide) {
        slide.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      onChangeIndex(clamped);
    },
    [reels.length, pagination, loadingMore, onLoadMore, onChangeIndex]
  );

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowDown" || e.key === "j" || e.key === "J") {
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
  }, [isOpen, activeIndex, onClose, scrollToSlide]);

  const handleCycleSpeed = useCallback(() => {
    setPlaybackRate((curr) => {
      const idx = SPEED_OPTIONS.indexOf(curr as (typeof SPEED_OPTIONS)[number]);
      return SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    });
  }, []);

  const handleAutoMuteFallback = useCallback(() => {
    setMuted(true);
  }, []);

  if (!isOpen) return null;

  return (
    <div className="ig-modal-overlay ig-reel-theater-overlay" role="dialog" aria-label="Scrollable Reels Feed">
      <button
        type="button"
        className="ig-lightbox-close"
        onClick={onClose}
        aria-label="Close Reel feed"
      >
        <CloseIcon size={24} />
      </button>

      <div className="ig-reel-theater-counter">
        <span>
          Reels · {activeIndex + 1} / {reels.length}
          {pagination.has_next_page ? "+" : ""}
        </span>
        <small>Scroll to browse</small>
      </div>

      {/* Desktop Up/Down Reel Switchers */}
      <div className="ig-reel-nav-stack">
        <button
          type="button"
          className="ig-reel-nav-circle"
          onClick={() => scrollToSlide(activeIndex - 1)}
          disabled={activeIndex <= 0}
          aria-label="Previous reel"
          title="Previous reel (↑)"
        >
          <ChevronUpIcon size={22} />
        </button>
        <button
          type="button"
          className="ig-reel-nav-circle"
          onClick={() => scrollToSlide(activeIndex + 1)}
          disabled={activeIndex >= reels.length - 1 && !pagination.has_next_page}
          aria-label="Next reel"
          title="Next reel (↓)"
        >
          <ChevronDownIcon size={22} />
        </button>
      </div>

      <div ref={feedRef} className="ig-reel-scroll-feed">
        {reels.map((reel, idx) => {
          const code = reel.shortcode ?? "";
          const isNearActive = Math.abs(idx - activeIndex) <= 1;
          return (
            <ReelSlide
              key={reel.id || code || idx}
              reel={reel}
              slideIdx={idx}
              isActive={idx === activeIndex}
              isNearActive={isNearActive}
              profile={profile}
              detail={code ? detailsMap[code] : undefined}
              detailLoading={code ? Boolean(loadingMap[code]) : false}
              detailError={code ? errorsMap[code] : undefined}
              muted={muted}
              playbackRate={playbackRate}
              infoOpen={infoOpen}
              onToggleMute={() => setMuted((m) => !m)}
              onAutoMuteFallback={handleAutoMuteFallback}
              onCycleSpeed={handleCycleSpeed}
              onToggleInfo={() => setInfoOpen((v) => !v)}
              onClose={onClose}
              onSelectUsername={onSelectUsername}
            />
          );
        })}

        {loadingMore && (
          <div className="ig-reel-feed-loading-more">
            <span className="ig-mini-spinner" />
            <span>Loading more reels...</span>
          </div>
        )}
      </div>
    </div>
  );
};
