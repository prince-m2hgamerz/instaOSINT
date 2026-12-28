export function proxyMediaUrl(url: string | null | undefined): string {
  if (!url) return "";
  if (url.startsWith("/api/media?")) return url;
  return `/api/media?url=${encodeURIComponent(url)}`;
}

export function formatCompactNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  if (value < 10_000) return value.toLocaleString("en-US");
  if (value < 1_000_000) {
    const k = value / 1_000;
    return `${k >= 100 ? Math.round(k) : Number(k.toFixed(1))}K`;
  }
  if (value < 1_000_000_000) {
    const m = value / 1_000_000;
    return `${m >= 100 ? Math.round(m) : Number(m.toFixed(1))}M`;
  }
  const b = value / 1_000_000_000;
  return `${Number(b.toFixed(1))}B`;
}

export function formatExactNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "n/a";
  return value.toLocaleString("en-US");
}

export function formatDisplayDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatDateTimeUtc(iso: string | null | undefined): string {
  if (!iso) return "n/a";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().replace("T", " ").replace(".000Z", "")} UTC`;
}

export function extractUsernameInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.includes("instagram.com/")) {
    try {
      const normalized = trimmed.includes("://") ? trimmed : `https://${trimmed}`;
      const u = new URL(normalized);
      const segments = u.pathname.split("/").filter(Boolean);
      if (segments.length > 0) {
        return segments[0].replace(/^@+/, "").toLowerCase();
      }
    } catch {
      // fall through
    }
  }
  return trimmed.replace(/^@+/, "").replace(/\/+$/, "").toLowerCase();
}

export function displayDomain(url: string | null | undefined): string {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "");
    const path = parsed.pathname === "/" ? "" : parsed.pathname;
    const combined = `${host}${path}`;
    return combined.length > 42 ? `${combined.slice(0, 39)}...` : combined;
  } catch {
    return url;
  }
}

export interface RichTextToken {
  type: "text" | "mention" | "hashtag" | "url";
  value: string;
}

const TOKEN_RE = /(@[A-Za-z0-9._]{1,30}|#[A-Za-z0-9_]+|https?:\/\/[^\s]+)/g;

export function tokenizeInstagramText(text: string): RichTextToken[] {
  const tokens: RichTextToken[] = [];
  let lastIndex = 0;
  for (const match of text.matchAll(TOKEN_RE)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      tokens.push({ type: "text", value: text.slice(lastIndex, idx) });
    }
    const raw = match[0];
    if (raw.startsWith("@")) {
      tokens.push({ type: "mention", value: raw });
    } else if (raw.startsWith("#")) {
      tokens.push({ type: "hashtag", value: raw });
    } else {
      tokens.push({ type: "url", value: raw });
    }
    lastIndex = idx + raw.length;
  }
  if (lastIndex < text.length) {
    tokens.push({ type: "text", value: text.slice(lastIndex) });
  }
  return tokens;
}

export function downloadJsonFile(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(href);
}
