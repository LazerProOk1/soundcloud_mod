import { proxiedAssetUrl, resizeArtwork } from './asset-url';

/** SoundCloud artwork URL: replace -large with desired size */
export function art(url: string | null | undefined, size = 't500x500'): string | null {
  return url ? proxiedAssetUrl(resizeArtwork(url, size)) : null;
}

/** Format count: 1234 → "1.2K", 1234567 → "1.2M" */
export function fc(n?: number): string {
  if (!n) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

/** Format duration from milliseconds: 185000 → "3:05" (adds hours past 60 min) */
export function dur(ms: number): string {
  return durLong(ms);
}

/** Format duration long: 3723000 → "1:02:03" */
export function durLong(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/** Format seconds for player: 185.3 → "3:05" */
export function formatTime(seconds: number): string {
  if (!seconds || !Number.isFinite(seconds)) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/** Human readable size: 1536 → "1.5 KB" */
export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/** Relative time: "2026-01-01T00:00:00Z" → "2mo" */
export function ago(dateStr: string): string {
  const d = new Date(dateStr.replace(/\//g, '-').replace(' +0000', 'Z'));
  const s = Math.floor((Date.now() - d.getTime()) / 1000);
  if (s < 60) return 'now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const dd = Math.floor(h / 24);
  if (dd < 7) return `${dd}d`;
  const w = Math.floor(dd / 7);
  if (w < 5) return `${w}w`;
  const mo = Math.floor(dd / 30);
  if (mo < 12) return `${mo}mo`;
  return `${Math.floor(dd / 365)}y`;
}

/** Год и месяц: "2026-01-01" → «январь 2026 г.»; null для пустых/битых дат */
export function monthYear(dateStr: string | null | undefined): string | null {
  if (!dateStr) return null;
  const d = new Date(dateStr.replace(/\//g, '-').replace(' +0000', 'Z'));
  if (Number.isNaN(d.getTime()) || d.getFullYear() <= 1970) return null;
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'long' });
}

/** Formatted date: "2026-01-01" → "Jan 1, 2026" */
export function dateFormatted(dateStr: string): string {
  const d = new Date(dateStr.replace(/\//g, '-').replace(' +0000', 'Z'));
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}
