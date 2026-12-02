/**
 * Formats seconds as `HH:MM:SS.mmm` (always positive, clamped to >= 0).
 */
export function formatTimecode(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}.${pad3(ms)}`;
}

/**
 * Formats seconds concisely for timeline ticks & bubbles (`MM:SS.d` or `H:MM:SS`).
 */
export function formatShortTime(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const totalSec = Math.floor(safe);
  const tenths = Math.floor((safe - totalSec) * 10);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  if (h > 0) {
    return `${h}:${pad2(m)}:${pad2(s)}`;
  }
  return `${pad2(m)}:${pad2(s)}.${tenths}`;
}

/**
 * Formats clip duration in human-readable compact form (`12.4s`, `01:24.5`).
 */
export function formatDurationCompact(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  if (safe < 60) {
    return `${safe.toFixed(2)}s`;
  }
  return formatShortTime(safe);
}

/**
 * Parses a timecode string into seconds.
 * Accepts `HH:MM:SS.mmm`, `MM:SS.mmm`, `SS.mmm`, or plain numeric seconds.
 * Returns `null` when invalid.
 */
export function parseTimecode(raw: string): number | null {
  const text = raw.trim().replace(/：/g, ":");
  if (!text) return null;

  if (/^\d+(\.\d+)?$/.test(text)) {
    const val = Number(text);
    return Number.isFinite(val) ? val : null;
  }

  const parts = text.split(":");
  if (parts.length < 2 || parts.length > 3) return null;

  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;

  if (parts.length === 2) {
    const [m, s] = nums;
    if (s >= 60) return null;
    return m * 60 + s;
  }
  const [h, m, s] = nums;
  if (m >= 60 || s >= 60) return null;
  return h * 3600 + m * 60 + s;
}

/**
 * Formats byte count into readable size (`128.4 MB`, `2.15 GB`).
 */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value >= 100 || unit === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[unit]}`;
}

/**
 * Converts a `file://` URI (from `onFileDrop` or `Clipboard.readFiles()`) to a local filesystem path.
 */
export function fileUrlToPath(uriOrPath: string): string {
  const trimmed = uriOrPath.trim().replace(/^"(.*)"$/, "$1");
  if (!trimmed.toLowerCase().startsWith("file://")) {
    return trimmed;
  }
  let raw = trimmed.slice("file://".length);
  // Windows file URLs: file:///E:/path or file://localhost/E:/path
  if (raw.toLowerCase().startsWith("localhost/")) {
    raw = raw.slice("localhost".length);
  }
  try {
    raw = decodeURIComponent(raw);
  } catch {
    // Keep partially encoded path as-is.
  }
  if (/^\/[a-zA-Z]:/.test(raw)) {
    raw = raw.slice(1).replace(/\//g, "\\");
  }
  return raw;
}

/**
 * Converts a local path to a properly encoded `file://` URL for `<Video>` / `<Image>`.
 */
export function pathToFileUrl(localPath: string): string {
  if (localPath.toLowerCase().startsWith("file://")) return localPath;
  const normalized = localPath.replace(/\\/g, "/");
  const encoded = normalized
    .split("/")
    .map((seg, idx) => (idx === 0 && /^[a-zA-Z]:$/.test(seg) ? seg : encodeURIComponent(seg)))
    .join("/");
  return normalized.startsWith("/") ? `file://${encoded}` : `file:///${encoded}`;
}

/**
 * Extracts filename, stem (without extension), extension, and parent directory from a path.
 */
export function splitPath(filePath: string): {
  dir: string;
  base: string;
  stem: string;
  ext: string;
  sep: string;
} {
  const sep = filePath.includes("\\") ? "\\" : "/";
  const lastSep = Math.max(filePath.lastIndexOf("\\"), filePath.lastIndexOf("/"));
  const dir = lastSep >= 0 ? filePath.slice(0, lastSep) : "";
  const base = lastSep >= 0 ? filePath.slice(lastSep + 1) : filePath;
  const dot = base.lastIndexOf(".");
  const stem = dot > 0 ? base.slice(0, dot) : base;
  const ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : "mp4";
  return { dir, base, stem, ext, sep };
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function pad3(n: number): string {
  if (n < 10) return `00${n}`;
  if (n < 100) return `0${n}`;
  return `${n}`;
}
