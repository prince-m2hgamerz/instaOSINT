import React, { useEffect, useRef, useState } from "react";
import type { RecentSearch } from "../types";
import { extractUsernameInput, proxyMediaUrl } from "../utils/format";
import { CloseIcon, SearchIcon, VerifiedBadgeIcon } from "./Icons";

interface SearchDrawerProps {
  open: boolean;
  loading: boolean;
  recents: RecentSearch[];
  onClose: () => void;
  onSearch: (username: string) => void;
  onRemoveRecent: (username: string) => void;
  onClearRecents: () => void;
}

const SUGGESTED_HANDLES = [
  { username: "nasa", label: "NASA" },
  { username: "instagram", label: "Instagram" },
  { username: "natgeo", label: "National Geographic" },
  { username: "google", label: "Google" },
];

export const SearchDrawer: React.FC<SearchDrawerProps> = ({
  open,
  loading,
  recents,
  onClose,
  onSearch,
  onRemoveRecent,
  onClearRecents,
}) => {
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      const timer = setTimeout(() => inputRef.current?.focus(), 60);
      return () => clearTimeout(timer);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = extractUsernameInput(input);
    if (!cleaned) return;
    onSearch(cleaned);
    setInput("");
  };

  const filteredRecents = input.trim()
    ? recents.filter(
        (r) =>
          r.username.includes(extractUsernameInput(input)) ||
          (r.full_name ?? "").toLowerCase().includes(input.trim().toLowerCase())
      )
    : recents;

  return (
    <>
      <div className="ig-drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <section className="ig-search-drawer" aria-label="Search profiles">
        <div className="ig-drawer-header">
          <h2>Search</h2>
          <button type="button" className="ig-icon-btn ig-mobile-only" onClick={onClose} aria-label="Close search">
            <CloseIcon size={20} />
          </button>
        </div>

        <form className="ig-drawer-form" onSubmit={handleSubmit}>
          <div className="ig-search-input-wrap">
            <SearchIcon size={16} className="ig-search-input-icon" />
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Search @username or profile URL"
              aria-label="Instagram username or profile URL"
              disabled={loading}
            />
            {input && (
              <button
                type="button"
                className="ig-clear-input-btn"
                onClick={() => setInput("")}
                aria-label="Clear search"
              >
                <CloseIcon size={12} />
              </button>
            )}
          </div>
          {input.trim() && (
            <button type="submit" className="ig-primary-btn ig-drawer-go-btn" disabled={loading}>
              {loading ? "Loading..." : `Lookup @${extractUsernameInput(input) || "..."}`}
            </button>
          )}
        </form>

        <div className="ig-drawer-divider" />

        <div className="ig-drawer-body">
          <div className="ig-drawer-section-head">
            <span>Recent</span>
            {recents.length > 0 && (
              <button type="button" className="ig-text-action" onClick={onClearRecents}>
                Clear all
              </button>
            )}
          </div>

          {filteredRecents.length > 0 ? (
            <ul className="ig-recent-list">
              {filteredRecents.map((item) => (
                <li key={item.username} className="ig-recent-row">
                  <button
                    type="button"
                    className="ig-recent-main"
                    onClick={() => onSearch(item.username)}
                  >
                    <span className="ig-recent-avatar">
                      {item.profile_pic_url ? (
                        <img
                          src={proxyMediaUrl(item.profile_pic_url)}
                          alt={item.username}
                          loading="lazy"
                        />
                      ) : (
                        <span className="ig-avatar-fallback">{item.username[0]?.toUpperCase()}</span>
                      )}
                    </span>
                    <span className="ig-recent-meta">
                      <span className="ig-recent-username">
                        {item.username}
                        {item.is_verified && <VerifiedBadgeIcon size={12} />}
                      </span>
                      {item.full_name && <span className="ig-recent-fullname">{item.full_name}</span>}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="ig-remove-recent"
                    onClick={() => onRemoveRecent(item.username)}
                    aria-label={`Remove ${item.username}`}
                  >
                    <CloseIcon size={16} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="ig-drawer-empty">
              <p>No recent searches.</p>
              <div className="ig-suggested-wrap">
                <span className="ig-suggested-title">Try public profiles</span>
                <div className="ig-suggested-chips">
                  {SUGGESTED_HANDLES.map((s) => (
                    <button
                      key={s.username}
                      type="button"
                      className="ig-pill-btn"
                      onClick={() => onSearch(s.username)}
                    >
                      @{s.username}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </>
  );
};
