import React, { useState } from "react";
import type { HighlightItem } from "../types";
import { proxyMediaUrl } from "../utils/format";
import { CloseIcon } from "./Icons";

interface HighlightsBarProps {
  highlights: HighlightItem[];
  hasNextPage: boolean;
}

export const HighlightsBar: React.FC<HighlightsBarProps> = ({ highlights, hasNextPage }) => {
  const [selected, setSelected] = useState<HighlightItem | null>(null);

  if (!highlights || highlights.length === 0) return null;

  return (
    <>
      <section className="ig-highlights-wrap" aria-label="Story highlights">
        <div className="ig-highlights-scroll">
          {highlights.map((hl, idx) => (
            <button
              key={hl.id ?? idx}
              type="button"
              className="ig-highlight-item"
              onClick={() => setSelected(hl)}
              title={hl.title ?? "Highlight"}
            >
              <span className="ig-highlight-ring">
                <span className="ig-highlight-thumb">
                  {hl.cover_url ? (
                    <img
                      src={proxyMediaUrl(hl.cover_url)}
                      alt={hl.title ?? "Highlight cover"}
                      loading="lazy"
                    />
                  ) : (
                    <span className="ig-avatar-placeholder">{(hl.title ?? "H")[0]}</span>
                  )}
                </span>
              </span>
              <span className="ig-highlight-title">{hl.title || "Highlight"}</span>
            </button>
          ))}
          {hasNextPage && (
            <div className="ig-highlight-more" title="More highlights exist on Instagram">
              <span>+{highlights.length}</span>
              <small>more on IG</small>
            </div>
          )}
        </div>
      </section>

      {selected && (
        <div className="ig-modal-overlay" onClick={() => setSelected(null)}>
          <div className="ig-sheet-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Highlight details">
            <div className="ig-sheet-header">
              <span>{selected.title || "Highlight"}</span>
              <button type="button" className="ig-icon-btn" onClick={() => setSelected(null)} aria-label="Close">
                <CloseIcon size={18} />
              </button>
            </div>
            <div className="ig-highlight-modal-body">
              {selected.cover_url && (
                <img
                  src={proxyMediaUrl(selected.cover_url)}
                  alt={selected.title ?? "Highlight"}
                  className="ig-highlight-modal-cover"
                />
              )}
              <dl className="ig-meta-dl">
                <div>
                  <dt>Highlight ID</dt>
                  <dd>{selected.id ?? "n/a"}</dd>
                </div>
                <div>
                  <dt>Owner</dt>
                  <dd>@{selected.owner_username ?? "n/a"}</dd>
                </div>
              </dl>
              <p className="ig-muted-note">
                Logged-out GraphQL returns highlight titles and cover thumbnails; individual story slides require authentication.
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
