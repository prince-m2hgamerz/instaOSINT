import React, { useMemo, useState } from "react";
import type { FullReport } from "../types";
import { downloadJsonFile, formatDateTimeUtc, formatExactNumber } from "../utils/format";
import { CopyIcon, DownloadIcon } from "./Icons";

interface OsintPanelProps {
  report: FullReport;
  onSelectUsername: (username: string) => void;
}

export const OsintPanel: React.FC<OsintPanelProps> = ({ report, onSelectUsername }) => {
  const [copied, setCopied] = useState(false);
  const { profile, posts, reels, warnings } = report;

  const collaborators = useMemo(() => {
    const map = new Map<string, { username: string; id: string | null; count: number }>();
    for (const item of [...posts, ...reels]) {
      if (item.is_collaboration && item.author?.username) {
        const key = item.author.username.toLowerCase();
        const existing = map.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          map.set(key, { username: item.author.username, id: item.author.id, count: 1 });
        }
      }
    }
    return Array.from(map.values());
  }, [posts, reels]);

  const jsonString = useMemo(() => JSON.stringify(report, null, 2), [report]);

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(jsonString);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <section className="ig-osint-panel" aria-label="OSINT Intelligence Summary">
      <div className="ig-osint-grid">
        <div className="ig-osint-card">
          <h3>Account Identifiers & Flags</h3>
          <dl className="ig-meta-dl">
            <div>
              <dt>Numeric User ID (pk)</dt>
              <dd>{profile.id || "n/a"}</dd>
            </div>
            <div>
              <dt>Canonical Username</dt>
              <dd>@{profile.username}</dd>
            </div>
            <div>
              <dt>Retrieved At</dt>
              <dd>{formatDateTimeUtc(report.retrieved_at)}</dd>
            </div>
            <div>
              <dt>Followers / Following / Posts</dt>
              <dd>
                {formatExactNumber(profile.follower_count)} /{" "}
                {formatExactNumber(profile.following_count)} /{" "}
                {formatExactNumber(profile.post_count)}
              </dd>
            </div>
            <div>
              <dt>Flags</dt>
              <dd>
                verified={String(profile.is_verified)} · private={String(profile.is_private)} ·
                memorialized={String(profile.is_memorialized)} · clips={String(profile.has_any_clips)}
              </dd>
            </div>
            <div>
              <dt>Latest Reel Media</dt>
              <dd>{formatDateTimeUtc(profile.latest_reel_media_iso)}</dd>
            </div>
            <div>
              <dt>Threads Badge</dt>
              <dd>
                {profile.threads?.show_badge
                  ? `@${profile.threads.badge_label}`
                  : "None / Hidden"}
              </dd>
            </div>
            <div>
              <dt>Linked Facebook</dt>
              <dd>
                {profile.linked_facebook
                  ? JSON.stringify(profile.linked_facebook)
                  : "None exposed"}
              </dd>
            </div>
          </dl>
        </div>

        <div className="ig-osint-card">
          <h3>OpenGraph & Collaborators</h3>
          <dl className="ig-meta-dl">
            <div>
              <dt>og:title</dt>
              <dd>{profile.og_title ?? "n/a"}</dd>
            </div>
            <div>
              <dt>og:description</dt>
              <dd>{profile.og_description ?? "n/a"}</dd>
            </div>
          </dl>

          <div className="ig-collab-section">
            <h4>Detected Collaborators ({collaborators.length})</h4>
            {collaborators.length > 0 ? (
              <div className="ig-suggested-chips">
                {collaborators.map((c) => (
                  <button
                    key={c.username}
                    type="button"
                    className="ig-pill-btn"
                    onClick={() => onSelectUsername(c.username)}
                    title={`Inspect @${c.username} (ID: ${c.id ?? "n/a"})`}
                  >
                    @{c.username} ({c.count})
                  </button>
                ))}
              </div>
            ) : (
              <p className="ig-muted-note">No co-authored posts/reels in the loaded slice.</p>
            )}
          </div>

          {warnings.length > 0 && (
            <div className="ig-warnings-box">
              <h4>Warnings ({warnings.length})</h4>
              <ul>
                {warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      <div className="ig-osint-card ig-json-card">
        <div className="ig-json-card-head">
          <div>
            <h3>Raw JSON Report</h3>
            <span>
              {posts.length} posts · {reels.length} reels loaded
            </span>
          </div>
          <div className="ig-json-actions">
            <button type="button" className="ig-secondary-btn" onClick={handleCopyJson}>
              <CopyIcon size={14} /> {copied ? "Copied" : "Copy JSON"}
            </button>
            <button
              type="button"
              className="ig-primary-btn"
              onClick={() => downloadJsonFile(`${profile.username}_osint.json`, report)}
            >
              <DownloadIcon size={14} /> Download .json
            </button>
          </div>
        </div>
        <pre className="ig-json-pre">{jsonString}</pre>
      </div>
    </section>
  );
};
