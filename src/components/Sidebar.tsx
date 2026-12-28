import React from "react";
import type { ProfileTab } from "../types";
import {
  DownloadIcon,
  HomeIcon,
  InspectorIcon,
  InstagramGlyphIcon,
  InstagramWordmark,
  ReelsIcon,
  SearchIcon,
  SunMoonIcon,
} from "./Icons";

interface SidebarProps {
  hasProfile: boolean;
  isReelsFeed: boolean;
  activeTab: ProfileTab;
  searchOpen: boolean;
  theme: "light" | "dark";
  onGoHome: () => void;
  onOpenReelsFeed: () => void;
  onToggleSearch: () => void;
  onSelectTab: (tab: ProfileTab) => void;
  onExportJson: () => void;
  onToggleTheme: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  hasProfile,
  isReelsFeed,
  activeTab,
  searchOpen,
  theme,
  onGoHome,
  onOpenReelsFeed,
  onToggleSearch,
  onSelectTab,
  onExportJson,
  onToggleTheme,
}) => {
  return (
    <>
      {/* Desktop & Tablet Left Rail */}
      <aside className={`ig-sidebar ${searchOpen ? "is-compact" : ""}`} aria-label="Primary navigation">
        <div className="ig-sidebar-inner">
          <button
            type="button"
            className="ig-brand-btn"
            onClick={onGoHome}
            title="Instagram OSINT Home"
          >
            <span className="ig-brand-wordmark">
              <InstagramWordmark />
            </span>
            <span className="ig-brand-glyph">
              <InstagramGlyphIcon size={24} />
            </span>
          </button>

          <nav className="ig-nav-list">
            <button
              type="button"
              className={`ig-nav-item ${!searchOpen && !hasProfile && !isReelsFeed ? "is-active" : ""}`}
              onClick={onGoHome}
              title="Home"
            >
              <HomeIcon size={24} active={!searchOpen && !hasProfile && !isReelsFeed} />
              <span className="ig-nav-label">Home</span>
            </button>

            <button
              type="button"
              className={`ig-nav-item ${searchOpen ? "is-active" : ""}`}
              onClick={onToggleSearch}
              title="Search profiles"
            >
              <SearchIcon size={24} active={searchOpen} />
              <span className="ig-nav-label">Search</span>
            </button>

            <button
              type="button"
              className={`ig-nav-item ${!searchOpen && isReelsFeed ? "is-active" : ""}`}
              onClick={onOpenReelsFeed}
              title="Browse Reels feed"
            >
              <ReelsIcon size={24} active={!searchOpen && isReelsFeed} />
              <span className="ig-nav-label">Reels</span>
            </button>

            <button
              type="button"
              className={`ig-nav-item ${!searchOpen && hasProfile && !isReelsFeed && activeTab === "osint" ? "is-active" : ""}`}
              onClick={() => (hasProfile ? onSelectTab("osint") : onToggleSearch())}
              title="OSINT Inspector"
            >
              <InspectorIcon size={24} active={!searchOpen && hasProfile && !isReelsFeed && activeTab === "osint"} />
              <span className="ig-nav-label">OSINT Data</span>
            </button>

            <button
              type="button"
              className="ig-nav-item"
              onClick={onExportJson}
              disabled={!hasProfile}
              title={hasProfile ? "Download JSON report" : "Load a profile to export JSON"}
            >
              <DownloadIcon size={24} />
              <span className="ig-nav-label">Export JSON</span>
            </button>
          </nav>

          <div className="ig-sidebar-footer">
            <button
              type="button"
              className="ig-nav-item"
              onClick={onToggleTheme}
              title={`Switch to ${theme === "light" ? "dark" : "light"} appearance`}
            >
              <SunMoonIcon size={24} />
              <span className="ig-nav-label">
                {theme === "light" ? "Dark mode" : "Light mode"}
              </span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Bottom Navigation */}
      <nav className="ig-mobile-bottom-nav" aria-label="Mobile navigation">
        <button type="button" className="ig-mobile-nav-btn" onClick={onGoHome} aria-label="Home">
          <HomeIcon size={24} active={!searchOpen && !hasProfile && !isReelsFeed} />
        </button>
        <button type="button" className="ig-mobile-nav-btn" onClick={onToggleSearch} aria-label="Search">
          <SearchIcon size={24} active={searchOpen} />
        </button>
        <button
          type="button"
          className="ig-mobile-nav-btn"
          onClick={onOpenReelsFeed}
          aria-label="Reels"
        >
          <ReelsIcon size={24} active={isReelsFeed} />
        </button>
        <button
          type="button"
          className="ig-mobile-nav-btn"
          onClick={() => (hasProfile ? onSelectTab("osint") : onToggleSearch())}
          aria-label="OSINT Data"
        >
          <InspectorIcon size={24} active={hasProfile && !isReelsFeed && activeTab === "osint"} />
        </button>
        <button type="button" className="ig-mobile-nav-btn" onClick={onToggleTheme} aria-label="Switch theme">
          <SunMoonIcon size={22} />
        </button>
      </nav>
    </>
  );
};
