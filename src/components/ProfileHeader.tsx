import React, { useState } from "react";
import type { ProfileData } from "../types";
import {
  displayDomain,
  formatCompactNumber,
  formatExactNumber,
  proxyMediaUrl,
} from "../utils/format";
import {
  CloseIcon,
  DownloadIcon,
  ExternalLinkIcon,
  LinkIcon,
  RefreshIcon,
  ThreadsBadgeIcon,
  VerifiedBadgeIcon,
} from "./Icons";
import { RichText } from "./RichText";

interface ProfileHeaderProps {
  profile: ProfileData;
  refreshing: boolean;
  onRefresh: () => void;
  onExportJson: () => void;
  onSelectUsername: (username: string) => void;
}

export const ProfileHeader: React.FC<ProfileHeaderProps> = ({
  profile,
  refreshing,
  onRefresh,
  onExportJson,
  onSelectUsername,
}) => {
  const [linksModalOpen, setLinksModalOpen] = useState(false);
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);

  const hasStoryRing = Boolean(profile.latest_reel_media_unix && profile.latest_reel_media_unix > 0);
  const bioLinks = profile.bio_links ?? [];
  const primaryLink = bioLinks.find((l) => l.is_pinned) ?? bioLinks[0];
  const extraLinksCount = Math.max(0, bioLinks.length - 1);

  return (
    <>
      <header className="ig-profile-header">
        <div className="ig-avatar-col">
          <button
            type="button"
            className={`ig-avatar-ring ${hasStoryRing ? "has-story" : ""}`}
            onClick={() => setAvatarModalOpen(true)}
            title="Inspect profile picture"
          >
            <span className="ig-avatar-inner">
              {profile.profile_pic_url ? (
                <img
                  src={proxyMediaUrl(profile.profile_pic_url)}
                  alt={`${profile.username}'s profile picture`}
                />
              ) : (
                <span className="ig-avatar-placeholder">{profile.username[0]?.toUpperCase()}</span>
              )}
            </span>
          </button>
        </div>

        <div className="ig-profile-info">
          <div className="ig-profile-title-row">
            <h1 className="ig-username">{profile.username}</h1>
            {profile.is_verified && (
              <span className="ig-verified-wrap" title="Verified">
                <VerifiedBadgeIcon size={18} />
              </span>
            )}
            {profile.is_private && <span className="ig-status-tag">Private</span>}
            {profile.is_memorialized && <span className="ig-status-tag">Remembering</span>}
            {profile.is_unpublished && <span className="ig-status-tag">Unpublished</span>}

            <div className="ig-profile-actions">
              {profile.profile_url && (
                <a
                  href={profile.profile_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ig-secondary-btn"
                >
                  Open Instagram <ExternalLinkIcon size={13} />
                </a>
              )}
              <button type="button" className="ig-secondary-btn" onClick={onExportJson}>
                <DownloadIcon size={14} /> Export
              </button>
              <button
                type="button"
                className="ig-secondary-btn ig-icon-only-btn"
                onClick={onRefresh}
                disabled={refreshing}
                title="Refresh live data"
                aria-label="Refresh profile"
              >
                <RefreshIcon size={15} className={refreshing ? "ig-spin" : ""} />
              </button>
            </div>
          </div>

          <ul className="ig-stats-row ig-desktop-stats">
            <li title={formatExactNumber(profile.post_count)}>
              <strong>{formatCompactNumber(profile.post_count)}</strong> posts
            </li>
            <li title={formatExactNumber(profile.follower_count)}>
              <strong>{formatCompactNumber(profile.follower_count)}</strong> followers
            </li>
            <li title={formatExactNumber(profile.following_count)}>
              <strong>{formatCompactNumber(profile.following_count)}</strong> following
            </li>
          </ul>

          <div className="ig-bio-block">
            <div className="ig-fullname-line">
              {profile.full_name && <span className="ig-fullname">{profile.full_name}</span>}
              {profile.pronouns && profile.pronouns.length > 0 && (
                <span className="ig-pronouns">{profile.pronouns.join(" / ")}</span>
              )}
            </div>

            {profile.threads?.show_badge && profile.threads.badge_label && (
              <a
                className="ig-threads-pill"
                href={`https://www.threads.net/@${encodeURIComponent(profile.threads.badge_label)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ThreadsBadgeIcon size={13} />
                <span>{profile.threads.badge_label}</span>
              </a>
            )}

            {profile.biography && (
              <div className="ig-biography">
                <RichText text={profile.biography} onSelectUsername={onSelectUsername} />
              </div>
            )}

            {primaryLink?.url && (
              <div className="ig-bio-links-line">
                <LinkIcon size={14} className="ig-bio-link-icon" />
                <a
                  href={primaryLink.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ig-bio-link"
                >
                  {primaryLink.title || displayDomain(primaryLink.url)}
                </a>
                {extraLinksCount > 0 && (
                  <button
                    type="button"
                    className="ig-bio-more-links"
                    onClick={() => setLinksModalOpen(true)}
                  >
                    and {extraLinksCount} more
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Stats Bar (exact Instagram mobile placement) */}
      <ul className="ig-stats-row ig-mobile-stats">
        <li title={formatExactNumber(profile.post_count)}>
          <strong>{formatCompactNumber(profile.post_count)}</strong>
          <span>posts</span>
        </li>
        <li title={formatExactNumber(profile.follower_count)}>
          <strong>{formatCompactNumber(profile.follower_count)}</strong>
          <span>followers</span>
        </li>
        <li title={formatExactNumber(profile.following_count)}>
          <strong>{formatCompactNumber(profile.following_count)}</strong>
          <span>following</span>
        </li>
      </ul>

      {/* Bio Links Sheet */}
      {linksModalOpen && (
        <div className="ig-modal-overlay" onClick={() => setLinksModalOpen(false)}>
          <div className="ig-sheet-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Links">
            <div className="ig-sheet-header">
              <span>Links</span>
              <button type="button" className="ig-icon-btn" onClick={() => setLinksModalOpen(false)} aria-label="Close">
                <CloseIcon size={18} />
              </button>
            </div>
            <div className="ig-sheet-body">
              {bioLinks.map((link, idx) => (
                <a
                  key={link.link_id ?? idx}
                  className="ig-sheet-link-row"
                  href={link.url ?? "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span className="ig-sheet-link-icon">
                    <LinkIcon size={18} />
                  </span>
                  <span className="ig-sheet-link-text">
                    <strong>{link.title || displayDomain(link.url)}</strong>
                    <span>{link.url}</span>
                  </span>
                  {link.is_pinned && <span className="ig-status-tag">Pinned</span>}
                </a>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Avatar Preview Modal */}
      {avatarModalOpen && profile.profile_pic_url && (
        <div className="ig-modal-overlay" onClick={() => setAvatarModalOpen(false)}>
          <div className="ig-avatar-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Profile picture">
            <button
              type="button"
              className="ig-modal-close-floating"
              onClick={() => setAvatarModalOpen(false)}
              aria-label="Close"
            >
              <CloseIcon size={22} />
            </button>
            <img
              src={proxyMediaUrl(profile.profile_pic_url)}
              alt={`@${profile.username} avatar`}
              className="ig-avatar-modal-img"
            />
            <div className="ig-avatar-modal-caption">
              <span>@{profile.username} · ID {profile.id}</span>
              <a
                href={profile.profile_pic_url}
                target="_blank"
                rel="noopener noreferrer"
                className="ig-inline-link"
              >
                Signed CDN URL ↗
              </a>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
