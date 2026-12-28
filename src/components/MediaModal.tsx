import React, { useEffect, useState } from "react";
import type { PostItem, ProfileData, ReelItem } from "../types";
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

  const total = selection
    ? selection.kind === "post"
      ? posts.length
      : reels.length
    : 0;
  const currentIndex = selection?.index ?? -1;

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

  if (!selection) return null;

  const item =
    selection.kind === "post" ? posts[selection.index] : reels[selection.index];
  if (!item) return null;

  const isReel = selection.kind === "reel";
  const postItem = !isReel ? (item as PostItem) : null;
  const reelItem = isReel ? (item as ReelItem) : null;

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
          {item.image_url ? (
            <img
              src={proxyMediaUrl(item.image_url)}
              alt={postItem?.accessibility_caption || `Media ${item.shortcode ?? item.id}`}
            />
          ) : (
            <div className="ig-tile-fallback">No media preview</div>
          )}
          <div className="ig-lightbox-media-tag">
            {isReel
              ? "REEL"
              : postItem?.media_type_name.toUpperCase()}
            {postItem?.carousel_media_count ? ` · ${postItem.carousel_media_count} slides` : ""}
          </div>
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
                  {formatDateTimeUtc(item.estimated_taken_at)}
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
            {postItem?.caption ? (
              <div className="ig-lightbox-caption">
                <strong>{profile.username}</strong>{" "}
                <RichText
                  text={postItem.caption}
                  onSelectUsername={(u) => {
                    onClose();
                    onSelectUsername(u);
                  }}
                />
              </div>
            ) : (
              <p className="ig-muted-note">
                {isReel
                  ? "Instagram's logged-out reels tab query does not return reel captions."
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
                  <dt>Est. Taken At</dt>
                  <dd>{formatDateTimeUtc(item.estimated_taken_at)}</dd>
                </div>
                {item.author?.username && (
                  <div>
                    <dt>Author</dt>
                    <dd>
                      @{item.author.username} ({item.author.id ?? "n/a"})
                    </dd>
                  </div>
                )}
              </dl>

              {postItem?.accessibility_caption && (
                <div className="ig-alt-text-box">
                  <span>Accessibility AI Alt-Text</span>
                  <p>{postItem.accessibility_caption}</p>
                </div>
              )}
            </div>
          </div>

          <div className="ig-lightbox-footer">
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
              onClick={() => handleCopy("json", JSON.stringify(item, null, 2))}
            >
              <CopyIcon size={14} /> {copiedKey === "json" ? "Copied JSON" : "Copy JSON"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
