import React, { useEffect, useMemo, useState } from "react";
import type { ApiErrorPayload, ExploreReelItem, ExploreReelsResponse } from "../types";
import { formatCompactNumber, proxyMediaUrl } from "../utils/format";
import { ReelsIcon, RefreshIcon, VideoPlayIcon } from "./Icons";

interface ExploreGridViewProps {
  onSelectExploreItem: (items: ExploreReelItem[], index: number) => void;
}

export const ExploreGridView: React.FC<ExploreGridViewProps> = ({ onSelectExploreItem }) => {
  const [data, setData] = useState<ExploreReelsResponse | null>(null);
  const [section, setSection] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadExplore = (fresh = false) => {
    setLoading(true);
    setErrorMsg(null);
    fetch(fresh ? "/api/reels_feed?fresh=1" : "/api/reels_feed")
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error((body as ApiErrorPayload).error || `Failed (${res.status})`);
        return body as ExploreReelsResponse;
      })
      .then((loaded) => setData(loaded))
      .catch((err) => setErrorMsg((err as Error).message || "Could not load Explore feed."))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadExplore(false);
  }, []);

  const visibleItems = useMemo(() => {
    const items = data?.items ?? [];
    if (section === "ALL") return items;
    return items.filter((i) => i.section === section);
  }, [data, section]);

  return (
    <section className="ig-explore-container" aria-label="Explore">
      <div className="ig-explore-header">
        <div className="ig-explore-pills">
          <button
            type="button"
            className={`ig-sort-pill ${section === "ALL" ? "is-active" : ""}`}
            onClick={() => setSection("ALL")}
          >
            Explore All ({data?.total ?? 0})
          </button>
          {(data?.sections ?? []).map((sec) => (
            <button
              key={sec.id}
              type="button"
              className={`ig-sort-pill ${section === sec.id ? "is-active" : ""}`}
              onClick={() => setSection(sec.id)}
            >
              {sec.title}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="ig-secondary-btn"
          onClick={() => loadExplore(true)}
          disabled={loading}
        >
          <RefreshIcon size={14} className={loading ? "ig-spin" : ""} /> Refresh
        </button>
      </div>

      {errorMsg && (
        <div className="ig-banner ig-banner-error">
          <span>{errorMsg}</span>
          <button type="button" className="ig-text-action" onClick={() => loadExplore(true)}>
            Retry
          </button>
        </div>
      )}

      {loading && !data ? (
        <div className="ig-explore-mosaic">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div
              key={idx}
              className={`ig-skeleton-tile ${idx % 5 === 2 ? "ig-explore-tall" : "ig-explore-sq"}`}
            />
          ))}
        </div>
      ) : (
        <div className="ig-explore-mosaic">
          {visibleItems.map((item, idx) => {
            const isTall = idx % 10 === 2 || idx % 10 === 5;
            return (
              <button
                key={`${item.shortcode}-${idx}`}
                type="button"
                className={`ig-grid-tile ig-explore-tile ${isTall ? "ig-explore-tall" : "ig-explore-sq"}`}
                onClick={() => onSelectExploreItem(visibleItems, idx)}
                aria-label={item.topic || item.shortcode}
              >
                {item.image_url ? (
                  <img
                    src={proxyMediaUrl(item.image_url)}
                    alt={item.topic || item.shortcode}
                    loading="lazy"
                  />
                ) : (
                  <div className="ig-tile-fallback">{item.topic || "Reel"}</div>
                )}

                <div className="ig-tile-badges">
                  <ReelsIcon size={18} />
                </div>

                <div className="ig-tile-hover">
                  <div className="ig-tile-hover-stats">
                    {item.topic && <span className="ig-hover-pill">{item.topic}</span>}
                    {item.media_count && (
                      <span className="ig-hover-date">
                        {formatCompactNumber(item.media_count)} posts
                      </span>
                    )}
                    <span className="ig-hover-collab">
                      <VideoPlayIcon size={12} /> Watch Reel
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};
