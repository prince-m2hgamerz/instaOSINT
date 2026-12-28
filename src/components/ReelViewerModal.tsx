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
  const [detail, setDetail] = useState<MediaDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [captionExpanded, setCaptionExpanded] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [useVideoProxy, setUseVideoProxy] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cacheRef = useRef<Map<string, MediaDetail>>(new Map());
  const wheelLockRef = useRef<number>(0);
  const touchStartYRef = useRef<number | null>(null);

  const currentReel = index !== null && index >= 0 && index < reels.length ? reels[index] : null;
  const total = reels.length;

  const goNext = useCallback(() => {
    if (index === null) return;
    if (index < total - 1) {
      onChangeIndex(index + 1);
    } else if (pagination.has_next_page && pagination.end_cursor && !loadingMore) {
      onLoadMore();
    }
  }, [index, total, onChangeIndex, pagination, loadingMore, onLoadMore]);

  const goPrev = useCallback(() => {
    if (index === null) return;
    if (index > 0) {
      onChangeIndex(index - 1);
    }
  }, [index, onChangeIndex]);

  // Fetch current reel stream/caption/audio detail and prefetch the next reel
  useEffect(() => {
    setPaused(false);
    setProgress(0);
    setDuration(0);
    setCaptionExpanded(false);
    setUseVideoProxy(false);
    setVideoFailed(false);
    setDetailError(null);

    if (!currentReel?.shortcode) {
      setDetail(null);
      setDetailLoading(false);
      return;
    }

    const code = currentReel.shortcode;
    const cached = cacheRef.current.get(code);
    const controller = new AbortController();

    if (cached) {
      setDetail(cached);
      setDetailLoading(false);
    } else {
      setDetail(null);
      setDetailLoading(true);
      fetch(`/api/item?shortcode=${encodeURIComponent(code)}&kind=reel`, {
        signal: controller.signal,
      })
        .then(async (res) => {
          const body = await res.json();
          if (!res.ok) throw new Error(body?.error || `Failed to load reel (${res.status})`);
          return body as MediaDetail;
        })
        .then((loaded) => {
          cacheRef.current.set(code, loaded);
          setDetail(loaded);
        })
        .catch((err) => {
          if ((err as Error).name === "AbortError") return;
          setDetailError((err as Error).message || "Could not resolve video stream.");
        })
        .finally(() => {
          if (!controller.signal.aborted) setDetailLoading(false);
        });
    }

    // Prefetch next reel in background for instant switching
    const nextCode = index !== null && index + 1 < reels.length ? reels[index + 1]?.shortcode : null;
    if (nextCode && !cacheRef.current.has(nextCode)) {
      fetch(`/api/item?shortcode=${encodeURIComponent(nextCode)}&kind=reel`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d: MediaDetail | null) => {
          if (d?.shortcode) cacheRef.current.set(d.shortcode, d);
        })
        .catch(() => {
          // ignore prefetch failure
        });
    }

    return () => controller.abort();
  }, [currentReel?.shortcode, index, reels]);

  // Sync mute & playback rate to the active <video> element
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = muted;
    el.playbackRate = playbackRate;
  }, [muted, playbackRate, detail?.video_url, useVideoProxy]);

  const togglePlayPause = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
      setPaused(false);
    } else {
      el.pause();
      setPaused(true);
    }
  }, []);

  // Keyboard navigation
  useEffect(() => {
    if (index === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowDown" || e.key === "j" || e.key === "J") {
        e.preventDefault();
        goNext();
      } else if (e.key === "ArrowUp" || e.key === "k" || e.key === "K") {
        e.preventDefault();
        goPrev();
      } else if (e.key === " ") {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === "m" || e.key === "M") {
        setMuted((m) => !m);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [index, onClose, goNext, goPrev, togglePlayPause]);

  if (index === null || !currentReel) return null;

  const rawVideoUrl = detail?.video_url ?? null;
  const activeVideoUrl = rawVideoUrl
    ? useVideoProxy
      ? proxyMediaUrl(rawVideoUrl)
      : rawVideoUrl
    : null;
  const posterUrl = detail?.image_url ?? currentReel.image_url;
  const audioLabel = detail?.audio?.title
    ? detail.audio.artist && !detail.audio.is_original
      ? `${detail.audio.artist} · ${detail.audio.title}`
      : detail.audio.title
    : detail?.has_audio === false
      ? "No audio track"
      : "Original audio";

  const handleWheel = (e: React.WheelEvent) => {
    const now = Date.now();
    if (now - wheelLockRef.current < 420) return;
    if (Math.abs(e.deltaY) < 35) return;
    wheelLockRef.current = now;
    if (e.deltaY > 0) goNext();
    else goPrev();
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartYRef.current = e.touches[0]?.clientY ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartYRef.current === null) return;
    const endY = e.changedTouches[0]?.clientY ?? touchStartYRef.current;
    const diff = touchStartYRef.current - endY;
    touchStartYRef.current = null;
    if (Math.abs(diff) < 50) return;
    if (diff > 0) goNext();
    else goPrev();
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

  const handleCycleSpeed = (e: React.MouseEvent) => {
    e.stopPropagation();
    const idx = SPEED_OPTIONS.indexOf(playbackRate as (typeof SPEED_OPTIONS)[number]);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setPlaybackRate(next);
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
    <div
      className="ig-modal-overlay ig-reel-theater-overlay"
      onClick={onClose}
      onWheel={handleWheel}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <button
        type="button"
        className="ig-lightbox-close"
        onClick={onClose}
        aria-label="Close Reel viewer"
      >
        <CloseIcon size={24} />
      </button>

      <div className="ig-reel-theater-counter">
        Reel {index + 1} of {total}
        {pagination.has_next_page ? "+" : ""}
      </div>

      {/* Desktop Up/Down Reel Switchers */}
      <div className="ig-reel-nav-stack" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="ig-reel-nav-circle"
          onClick={goPrev}
          disabled={index <= 0}
          aria-label="Previous reel"
          title="Previous reel (↑)"
        >
          <ChevronUpIcon size={22} />
        </button>
        <button
          type="button"
          className="ig-reel-nav-circle"
          onClick={goNext}
          disabled={index >= total - 1 && !pagination.has_next_page}
          aria-label="Next reel"
          title="Next reel (↓)"
        >
          <ChevronDownIcon size={22} />
        </button>
      </div>

      <div
        className={`ig-reel-theater-shell ${infoOpen ? "with-info" : ""}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Instagram Reel Viewer"
      >
        {/* 9:16 Vertical Video Stage */}
        <div className="ig-reel-stage" onClick={togglePlayPause}>
          {activeVideoUrl && !videoFailed ? (
            <video
              ref={videoRef}
              key={activeVideoUrl}
              src={activeVideoUrl}
              poster={posterUrl ? proxyMediaUrl(posterUrl) : undefined}
              autoPlay
              loop
              playsInline
              muted={muted}
              preload="auto"
              onPlay={() => setPaused(false)}
              onPause={() => setPaused(true)}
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
            <img src={proxyMediaUrl(posterUrl)} alt={`Reel ${currentReel.shortcode ?? ""}`} />
          ) : (
            <div className="ig-tile-fallback">Thumbnail unavailable</div>
          )}

          {/* Top Controls inside Reel */}
          <div className="ig-reel-stage-top" onClick={(e) => e.stopPropagation()}>
            <div className="ig-reel-top-badges">
              {currentReel.is_pinned && (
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
                onClick={handleCycleSpeed}
                title="Playback speed"
              >
                {playbackRate}x
              </button>
              <button
                type="button"
                className="ig-reel-glass-btn ig-reel-mute-btn"
                onClick={() => setMuted((m) => !m)}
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
          {detailLoading && (
            <div className="ig-media-loading-pill">
              <span className="ig-mini-spinner" />
              <span>Loading reel...</span>
            </div>
          )}

          {(detailError || videoFailed) && (
            <div className="ig-reel-error-banner" onClick={(e) => e.stopPropagation()}>
              <span>{detailError || "Playback blocked by browser."}</span>
              {currentReel.url && (
                <a href={currentReel.url} target="_blank" rel="noopener noreferrer">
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
              {currentReel.is_collaboration && currentReel.author?.username && (
                <button
                  type="button"
                  className="ig-reel-collab-pill"
                  onClick={() => {
                    onClose();
                    onSelectUsername(currentReel.author!.username!);
                  }}
                >
                  with @{currentReel.author.username}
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
          <div className="ig-reel-action-stat" title={formatExactNumber(currentReel.like_count)}>
            <span className="ig-reel-action-circle">
              <HeartIcon size={22} />
            </span>
            <span>
              {currentReel.like_and_view_counts_disabled
                ? "Hidden"
                : formatCompactNumber(currentReel.like_count)}
            </span>
          </div>

          <div className="ig-reel-action-stat" title={formatExactNumber(currentReel.comment_count)}>
            <span className="ig-reel-action-circle">
              <CommentIcon size={22} />
            </span>
            <span>{formatCompactNumber(currentReel.comment_count)}</span>
          </div>

          <div className="ig-reel-action-stat" title={formatExactNumber(currentReel.play_count)}>
            <span className="ig-reel-action-circle">
              <VideoPlayIcon size={20} />
            </span>
            <span>
              {currentReel.like_and_view_counts_disabled
                ? "Hidden"
                : formatCompactNumber(currentReel.play_count)}
            </span>
          </div>

          {currentReel.url && (
            <button
              type="button"
              className="ig-reel-action-btn"
              onClick={() => handleCopy("url", currentReel.url!)}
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
            onClick={() => setInfoOpen((v) => !v)}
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
                onClick={() => setInfoOpen(false)}
                aria-label="Close info"
              >
                <CloseIcon size={16} />
              </button>
            </div>
            <div className="ig-reel-info-body">
              <dl className="ig-meta-dl">
                <div>
                  <dt>Media PK</dt>
                  <dd>{currentReel.id || "n/a"}</dd>
                </div>
                <div>
                  <dt>Shortcode</dt>
                  <dd>{currentReel.shortcode ?? "n/a"}</dd>
                </div>
                <div>
                  <dt>{detail?.taken_at_iso ? "Taken At (Exact)" : "Est. Taken At"}</dt>
                  <dd>{formatDateTimeUtc(detail?.taken_at_iso ?? currentReel.estimated_taken_at)}</dd>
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
                    {formatExactNumber(currentReel.play_count)} plays ·{" "}
                    {formatExactNumber(currentReel.like_count)} likes ·{" "}
                    {formatExactNumber(currentReel.comment_count)} comments
                  </dd>
                </div>
              </dl>

              <div className="ig-reel-info-actions">
                {currentReel.url && (
                  <a
                    href={currentReel.url}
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
                  onClick={() => handleCopy("json", JSON.stringify(detail ?? currentReel, null, 2))}
                >
                  <CopyIcon size={14} /> {copiedKey === "json" ? "Copied JSON" : "Copy JSON"}
                </button>
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
