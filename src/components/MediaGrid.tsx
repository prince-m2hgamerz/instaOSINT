import React from "react";
import type { PageInfo, PostItem, ReelItem } from "../types";
import { formatCompactNumber, formatDisplayDate, proxyMediaUrl } from "../utils/format";
import {
  CarouselIcon,
  CollabIcon,
  CommentIcon,
  GridIcon,
  HeartIcon,
  LockCircleIcon,
  PinIcon,
  ReelsIcon,
  VideoPlayIcon,
} from "./Icons";

interface PostsGridProps {
  posts: PostItem[];
  isPrivate: boolean;
  pagination: PageInfo;
  loadingMore: boolean;
  onSelectPost: (index: number) => void;
  onLoadMore: () => void;
}

export const PostsGrid: React.FC<PostsGridProps> = ({
  posts,
  isPrivate,
  pagination,
  loadingMore,
  onSelectPost,
  onLoadMore,
}) => {
  if (posts.length === 0) {
    if (isPrivate) {
      return (
        <div className="ig-empty-state">
          <LockCircleIcon size={48} />
          <h3>This account is private</h3>
          <p>Logged-out public profile queries only return the profile header for private accounts.</p>
        </div>
      );
    }
    return (
      <div className="ig-empty-state">
        <div className="ig-empty-circle">
          <GridIcon size={26} />
        </div>
        <h3>No Posts Yet</h3>
        <p>No public feed posts were returned for this profile.</p>
      </div>
    );
  }

  return (
    <>
      <div className="ig-posts-grid">
        {posts.map((post, index) => (
          <button
            key={post.id || index}
            type="button"
            className="ig-grid-tile ig-post-tile"
            onClick={() => onSelectPost(index)}
            aria-label={post.accessibility_caption || post.caption || `Post ${index + 1}`}
          >
            {post.image_url ? (
              <img
                src={proxyMediaUrl(post.image_url)}
                alt={post.accessibility_caption || `Post by ${post.author?.username ?? "user"}`}
                loading="lazy"
              />
            ) : (
              <div className="ig-tile-fallback">Media unavailable</div>
            )}

            <div className="ig-tile-badges">
              {post.is_collaboration && (
                <span className="ig-tile-collab" title={`Co-authored with @${post.author?.username}`}>
                  <CollabIcon size={15} />
                </span>
              )}
              {post.media_type === 8 || (post.carousel_media_count ?? 0) > 1 ? (
                <CarouselIcon size={20} className="ig-tile-type-icon" />
              ) : post.media_type === 2 ? (
                <VideoPlayIcon size={18} className="ig-tile-type-icon" />
              ) : null}
            </div>

            <div className="ig-tile-hover">
              <div className="ig-tile-hover-stats">
                <span className="ig-hover-pill">
                  {post.media_type_name.toUpperCase()}
                  {post.carousel_media_count ? ` · ${post.carousel_media_count}` : ""}
                </span>
                {post.estimated_taken_at && (
                  <span className="ig-hover-date">{formatDisplayDate(post.estimated_taken_at)}</span>
                )}
                {post.is_collaboration && post.author?.username && (
                  <span className="ig-hover-collab">@{post.author.username}</span>
                )}
              </div>
            </div>
          </button>
        ))}
      </div>

      {pagination.has_next_page && pagination.end_cursor && (
        <div className="ig-load-more-wrap">
          <button
            type="button"
            className="ig-secondary-btn ig-load-more-btn"
            onClick={onLoadMore}
            disabled={loadingMore}
          >
            {loadingMore ? "Loading more posts..." : "Load more posts"}
          </button>
        </div>
      )}
    </>
  );
};

export type ReelSortMode = "default" | "plays" | "likes" | "comments";

interface ReelsGridProps {
  reels: ReelItem[];
  isPrivate: boolean;
  pagination: PageInfo;
  loadingMore: boolean;
  sortMode: ReelSortMode;
  onChangeSort: (mode: ReelSortMode) => void;
  onSelectReel: (index: number) => void;
  onLoadMore: () => void;
}

export const ReelsGrid: React.FC<ReelsGridProps> = ({
  reels,
  isPrivate,
  pagination,
  loadingMore,
  sortMode,
  onChangeSort,
  onSelectReel,
  onLoadMore,
}) => {
  if (reels.length === 0) {
    if (isPrivate) {
      return (
        <div className="ig-empty-state">
          <LockCircleIcon size={48} />
          <h3>This account is private</h3>
          <p>Reels are not visible for private profiles when logged out.</p>
        </div>
      );
    }
    return (
      <div className="ig-empty-state">
        <div className="ig-empty-circle">
          <ReelsIcon size={26} />
        </div>
        <h3>No Reels Yet</h3>
        <p>No public reels were returned for this profile.</p>
      </div>
    );
  }

  const totalPlays = reels.reduce((sum, r) => sum + (r.play_count ?? 0), 0);

  return (
    <>
      <div className="ig-reels-toolbar">
        <div className="ig-reels-toolbar-left">
          <button
            type="button"
            className="ig-primary-btn ig-watch-reels-btn"
            onClick={() => onSelectReel(0)}
          >
            <VideoPlayIcon size={14} /> Scroll Reels Feed
          </button>
          <span className="ig-reels-summary">
            {reels.length} loaded{totalPlays > 0 ? ` · ${formatCompactNumber(totalPlays)} views` : ""}
          </span>
        </div>

        <div className="ig-reels-sort-pills" role="group" aria-label="Sort reels">
          {(
            [
              ["default", "Default"],
              ["plays", "Most Viewed"],
              ["likes", "Most Liked"],
              ["comments", "Most Discussed"],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              className={`ig-sort-pill ${sortMode === mode ? "is-active" : ""}`}
              onClick={() => onChangeSort(mode)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="ig-reels-grid">
        {reels.map((reel, index) => (
          <button
            key={reel.id || index}
            type="button"
            className="ig-grid-tile ig-reel-tile"
            onClick={() => onSelectReel(index)}
            aria-label={`Reel ${reel.shortcode ?? index + 1}`}
          >
            {reel.image_url ? (
              <img
                src={proxyMediaUrl(reel.image_url)}
                alt={`Reel ${reel.shortcode ?? index + 1}`}
                loading="lazy"
              />
            ) : (
              <div className="ig-tile-fallback">Thumbnail unavailable</div>
            )}

            <div className="ig-tile-badges">
              {reel.is_collaboration && (
                <span className="ig-tile-collab" title={`Co-authored with @${reel.author?.username}`}>
                  <CollabIcon size={15} />
                </span>
              )}
              {reel.is_pinned && (
                <span className="ig-tile-type-icon" title="Pinned reel">
                  <PinIcon size={17} />
                </span>
              )}
            </div>

            <div className="ig-reel-bottom-metric">
              <VideoPlayIcon size={14} />
              <span>
                {reel.like_and_view_counts_disabled
                  ? "Hidden"
                  : formatCompactNumber(reel.play_count)}
              </span>
            </div>

            <div className="ig-tile-hover">
              <div className="ig-reel-hover-counts">
                <span>
                  <HeartIcon size={18} />
                  {reel.like_and_view_counts_disabled
                    ? "Hidden"
                    : formatCompactNumber(reel.like_count)}
                </span>
                <span>
                  <CommentIcon size={18} />
                  {formatCompactNumber(reel.comment_count)}
                </span>
              </div>
            </div>
          </button>
        ))}
      </div>

      {pagination.has_next_page && pagination.end_cursor && (
        <div className="ig-load-more-wrap">
          <button
            type="button"
            className="ig-secondary-btn ig-load-more-btn"
            onClick={onLoadMore}
            disabled={loadingMore}
          >
            {loadingMore ? "Loading more reels..." : "Load more reels"}
          </button>
        </div>
      )}
    </>
  );
};
