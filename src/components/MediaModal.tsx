import React, { useEffect, useRef, useState } from "react";
import type { MediaDetail, PostItem, ProfileData, ReelItem } from "../types";
import {
  formatCompactNumber,
  formatDateTimeUtc,
  formatExactNumber,
  proxyMediaUrl,
} from "../utils/format";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  CommentIcon,
  CopyIcon,
  ExternalLinkIcon,
  HeartIcon,
  VerifiedBadgeIcon,
  VideoPlayIcon,
} from "./Icons";
import { RichText } from "./RichText";

type ModalSelection =
  | { kind: "post"; index: number }
  | { kind: "reel"; index: number }
  | null;

interface MediaModalProps {
  selection: ModalSelection;
  profile: ProfileData;
  posts: PostItem[];
  reels: ReelItem[];
  onClose: () => void;
  onChangeSelection: (next: ModalSelection) => void;
  onSelectUsername: (username: string) => void;
}

export const MediaModal: React.FC<MediaModalProps> = ({
  selection,
  profile,
  posts,
  reels,
  onClose,
  onChangeSelection,
  onSelectUsername,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [detail, setDetail] = useState<MediaDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [slideIndex, setSlideIndex] = useState(0);
  const [useVideoProxy, setUseVideoProxy] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);

  const detailCacheRef = useRef<Map<string, MediaDetail>>(new Map());

  const total = selection
    ? selection.kind === "post"
      ? posts.length
      : reels.length
    : 0;
  const currentIndex = selection?.index ?? -1;

  const item =
    selection && currentIndex >= 0
      ? selection.kind === "post"
        ? posts[currentIndex]
        : reels[currentIndex]
      : null;

  const isReel = selection?.kind === "reel";
  const postItem = !isReel && item ? (item as PostItem) : null;
  const reelItem = isReel && item ? (item as ReelItem) : null;
  const shortcode = item?.shortcode ?? null;
  const needsMediaDetail = Boolean(
    shortcode &&
      (isReel ||
        postItem?.media_type === 2 ||
        postItem?.media_type === 8 ||
        (postItem?.carousel_media_count ?? 0) > 1)
  );

  useEffect(() => {
    setSlideIndex(0);
    setUseVideoProxy(false);
    setVideoFailed(false);
    setDetailError(null);

    if (!selection || !shortcode || !needsMediaDetail) {
      setDetail(null);
      setDetailLoading(false);
      return;
    }

    const cacheKey = `${selection.kind}:${shortcode}`;
    const cached = detailCacheRef.current.get(cacheKey);
    if (cached) {
      setDetail(cached);
      setDetailLoading(false);
      return;
    }

    const controller = new AbortController();
    setDetail(null);
    setDetailLoading(true);

    const qs = new URLSearchParams({
      shortcode,
      kind: selection.kind,
    });
    fetch(`/api/item?${qs.toString()}`, { signal: controller.signal })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) {
          throw new Error(body?.error || `Failed to load media (${res.status})`);
        }
        return body as MediaDetail;
      })
      .then((loaded) => {
        detailCacheRef.current.set(cacheKey, loaded);
        setDetail(loaded);
      })
      .catch((err) => {
        if ((err as Error).name === "AbortError") return;
        setDetailError((err as Error).message || "Could not load playable media.");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setDetailLoading(false);
        }
      });

    return () => controller.abort();
  }, [selection, shortcode, needsMediaDetail]);

  useEffect(() => {
    if (!selection) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && currentIndex > 0) {
        onChangeSelection({ kind: selection.kind, index: currentIndex - 1 });
      }
      if (e.key === "ArrowRight" && currentIndex < total - 1) {
        onChangeSelection({ kind: selection.kind, index: currentIndex + 1 });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selection, currentIndex, total, onClose, onChangeSelection]);

  if (!selection || !item) return null;

  const slides = detail?.carousel_media ?? [];
  const hasCarousel = slides.length > 0;
  const activeSlide = hasCarousel ? slides[Math.min(slideIndex, slides.length - 1)] : null;

  const rawVideoUrl = activeSlide?.video_url ?? detail?.video_url ?? null;
  const activeVideoUrl = rawVideoUrl
    ? useVideoProxy
      ? proxyMediaUrl(rawVideoUrl)
      : rawVideoUrl
    : null;
  const activeImageUrl =
    activeSlide?.image_url ?? detail?.image_url ?? item.image_url ?? null;
  const activeAltText =
    activeSlide?.accessibility_caption ??
    detail?.accessibility_caption ??
    postItem?.accessibility_caption ??
    `Media ${item.shortcode ?? item.id}`;
  const resolvedCaption = postItem?.caption ?? detail?.caption ?? null;

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="ig-modal-overlay ig-lightbox-overlay" onClick={onClose}>
      <button
        type="button"
        className="ig-lightbox-close"
        onClick={onClose}
        aria-label="Close modal"
      >
        <CloseIcon size={24} />
      </button>

      {currentIndex > 0 && (
        <button
          type="button"
          className="ig-lightbox-nav prev"
          onClick={(e) => {
            e.stopPropagation();
            onChangeSelection({ kind: selection.kind, index: currentIndex - 1 });
          }}
          aria-label="Previous item"
        >
          <ChevronLeftIcon size={22} />
        </button>
      )}

      {currentIndex < total - 1 && (
        <button
          type="button"
          className="ig-lightbox-nav next"
          onClick={(e) => {
            e.stopPropagation();
            onChangeSelection({ kind: selection.kind, index: currentIndex + 1 });
          }}
          aria-label="Next item"
        >
          <ChevronRightIcon size={22} />
        </button>
      )}

      <div
        className="ig-lightbox-card"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={isReel ? "Reel details" : "Post details"}
      >
        <div className="ig-lightbox-media">
          {activeVideoUrl && !videoFailed ? (
            <video
              key={activeVideoUrl}
              src={activeVideoUrl}
              poster={activeImageUrl ? proxyMediaUrl(activeImageUrl) : undefined}
              controls
              autoPlay
              playsInline
              loop={isReel}
              preload="auto"
              onError={() => {
                if (!useVideoProxy) {
                  setUseVideoProxy(true);
                } else {
                  setVideoFailed(true);
                }
              }}
            />
          ) : activeImageUrl ? (
            <img src={proxyMediaUrl(activeImageUrl)} alt={activeAltText} />
          ) : (
            <div className="ig-tile-fallback">No media preview</div>
          )}

          <div className="ig-lightbox-media-tag">
            {isReel ? "REEL" : postItem?.media_type_name.toUpperCase()}
            {hasCarousel
              ? ` · ${slideIndex + 1}/${slides.length}`
              : postItem?.carousel_media_count
                ? ` · ${postItem.carousel_media_count} slides`
                : ""}
          </div>

          {detailLoading && (
            <div className="ig-media-loading-pill" aria-live="polite">
              <span className="ig-mini-spinner" />
              <span>{isReel || postItem?.media_type === 2 ? "Loading video..." : "Loading slides..."}</span>
            </div>
          )}

          {hasCarousel && slideIndex > 0 && (
            <button
              type="button"
              className="ig-carousel-btn prev"
              onClick={() => {
                setSlideIndex((i) => Math.max(0, i - 1));
                setUseVideoProxy(false);
                setVideoFailed(false);
              }}
              aria-label="Previous slide"
            >
              <ChevronLeftIcon size={18} />
            </button>
          )}

          {hasCarousel && slideIndex < slides.length - 1 && (
            <button
              type="button"
              className="ig-carousel-btn next"
              onClick={() => {
                setSlideIndex((i) => Math.min(slides.length - 1, i + 1));
                setUseVideoProxy(false);
                setVideoFailed(false);
              }}
              aria-label="Next slide"
            >
              <ChevronRightIcon size={18} />
            </button>
          )}

          {hasCarousel && slides.length > 1 && (
            <div className="ig-carousel-dots" aria-label="Carousel slides">
              {slides.map((s, idx) => (
                <button
                  key={s.id || idx}
                  type="button"
                  className={`ig-carousel-dot ${idx === slideIndex ? "is-active" : ""}`}
                  onClick={() => {
                    setSlideIndex(idx);
                    setUseVideoProxy(false);
                    setVideoFailed(false);
                  }}
                  aria-label={`Slide ${idx + 1}`}
                />
              ))}
            </div>
          )}
        </div>

        <div className="ig-lightbox-pane">
          <div className="ig-lightbox-header">
            <div className="ig-lightbox-author">
              <span className="ig-mini-avatar">
                {profile.profile_pic_url ? (
                  <img src={proxyMediaUrl(profile.profile_pic_url)} alt={profile.username} />
                ) : (
                  <span>{profile.username[0]?.toUpperCase()}</span>
                )}
              </span>
              <div className="ig-lightbox-author-names">
                <span className="ig-lightbox-username">
                  <button
                    type="button"
                    className="ig-plain-btn"
                    onClick={() => onSelectUsername(profile.username)}
                  >
                    {profile.username}
                  </button>
                  {profile.is_verified && <VerifiedBadgeIcon size={14} />}
                  {item.is_collaboration && item.author?.username && (
                    <>
                      <span className="ig-muted-sep">and</span>
                      <button
                        type="button"
                        className="ig-plain-btn"
                        onClick={() => {
                          onClose();
                          onSelectUsername(item.author!.username!);
                        }}
                      >
                        {item.author.username}
                      </button>
                    </>
                  )}
                </span>
                <span className="ig-lightbox-sub">
                  {formatDateTimeUtc(detail?.taken_at_iso ?? item.estimated_taken_at)}
                </span>
              </div>
            </div>

            {item.url && (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="ig-icon-btn"
                title="Open on Instagram"
              >
                <ExternalLinkIcon size={18} />
              </a>
            )}
          </div>

          <div className="ig-lightbox-scroll">
            {detailError && (
              <div className="ig-video-error-note">
                Video/carousel stream unavailable ({detailError}).{" "}
                {item.url && (
                  <a href={item.url} target="_blank" rel="noopener noreferrer" className="ig-inline-link">
                    Watch on Instagram ↗
                  </a>
                )}
              </div>
            )}

            {videoFailed && rawVideoUrl && (
              <div className="ig-video-error-note">
                Browser could not play this video stream directly.{" "}
                <a href={rawVideoUrl} target="_blank" rel="noopener noreferrer" className="ig-inline-link">
                  Open MP4 ↗
                </a>
              </div>
            )}

            {resolvedCaption ? (
              <div className="ig-lightbox-caption">
                <strong>{profile.username}</strong>{" "}
                <RichText
                  text={resolvedCaption}
                  onSelectUsername={(u) => {
                    onClose();
                    onSelectUsername(u);
                  }}
                />
              </div>
            ) : (
              <p className="ig-muted-note">
                {detailLoading
                  ? "Fetching caption & stream metadata..."
                  : "No caption text."}
              </p>
            )}

            {reelItem && (
              <div className="ig-reel-metrics-box">
                <div>
                  <HeartIcon size={17} />
                  <strong>
                    {reelItem.like_and_view_counts_disabled
                      ? "Hidden"
                      : formatCompactNumber(reelItem.like_count)}
                  </strong>
                  <span>Likes ({formatExactNumber(reelItem.like_count)})</span>
                </div>
                <div>
                  <CommentIcon size={17} />
                  <strong>{formatCompactNumber(reelItem.comment_count)}</strong>
                  <span>Comments ({formatExactNumber(reelItem.comment_count)})</span>
                </div>
                <div>
                  <VideoPlayIcon size={17} />
                  <strong>
                    {reelItem.like_and_view_counts_disabled
                      ? "Hidden"
                      : formatCompactNumber(reelItem.play_count)}
                  </strong>
                  <span>Plays ({formatExactNumber(reelItem.play_count)})</span>
                </div>
              </div>
            )}

            <div className="ig-osint-box">
              <div className="ig-osint-box-title">OSINT Metadata</div>
              <dl className="ig-meta-dl">
                <div>
                  <dt>Media PK</dt>
                  <dd>{item.id || "n/a"}</dd>
                </div>
                <div>
                  <dt>Shortcode</dt>
                  <dd>{item.shortcode ?? "n/a"}</dd>
                </div>
                <div>
                  <dt>Type</dt>
                  <dd>{item.type ?? "n/a"} ({item.product_type ?? "n/a"})</dd>
                </div>
                <div>
                  <dt>{detail?.taken_at_iso ? "Taken At (Exact)" : "Est. Taken At"}</dt>
                  <dd>{formatDateTimeUtc(detail?.taken_at_iso ?? item.estimated_taken_at)}</dd>
                </div>
                {detail?.location?.name && (
                  <div>
                    <dt>Location</dt>
                    <dd>{detail.location.name}</dd>
                  </div>
                )}
                {detail && detail.has_audio !== null && (
                  <div>
                    <dt>Audio Track</dt>
                    <dd>{detail.has_audio ? "Yes" : "No"}</dd>
                  </div>
                )}
                {item.author?.username && (
                  <div>
                    <dt>Author</dt>
                    <dd>
                      @{item.author.username} ({item.author.id ?? "n/a"})
                    </dd>
                  </div>
                )}
              </dl>

              {activeAltText && (postItem?.accessibility_caption || activeSlide?.accessibility_caption) && (
                <div className="ig-alt-text-box">
                  <span>Accessibility AI Alt-Text</span>
                  <p>{activeSlide?.accessibility_caption ?? postItem?.accessibility_caption}</p>
                </div>
              )}
            </div>
          </div>

          <div className="ig-lightbox-footer">
            {rawVideoUrl && (
              <a
                href={rawVideoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ig-secondary-btn"
              >
                <ExternalLinkIcon size={14} /> Open MP4
              </a>
            )}
            {item.url && (
              <button
                type="button"
                className="ig-secondary-btn"
                onClick={() => handleCopy("url", item.url!)}
              >
                <CopyIcon size={14} /> {copiedKey === "url" ? "Copied URL" : "Copy IG URL"}
              </button>
            )}
            <button
              type="button"
              className="ig-secondary-btn"
              onClick={() => handleCopy("json", JSON.stringify(detail ?? item, null, 2))}
            >
              <CopyIcon size={14} /> {copiedKey === "json" ? "Copied JSON" : "Copy JSON"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
