import { proxiedAssetUrl, resizeArtwork } from './asset-url';

/** Where artwork of this size lies on the web: for those outside the app who load it themselves. */
export function artOnWeb(url: string | null | undefined, size = 't500x500'): string | null {
  // The grey stand-in of SoundCloud is no picture; the app prints its own.
  return url && !url.includes('default_avatar') ? resizeArtwork(url, size) : null;
}

/** SoundCloud artwork URL: replace -large with desired size */
export function art(url: string | null | undefined, size = 't500x500'): string | null {
  return proxiedAssetUrl(artOnWeb(url, size));
}

/** Format count: 1234 → "1.2K", 1234567 → "1.2M" */
export function fc(n?: number): string {
  if (!n) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace('.0', '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace('.0', '')}K`;
  return String(n);
}

/** The number a word agrees with beside `fc`: "20.6K" always takes the form of thousands. */
export const formOf = (n: number) => (n < 1000 ? n : 1000);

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

const AGO: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 365 * 86400],
  ['month', 30 * 86400],
  ['week', 7 * 86400],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
];

/** How long ago, in the words of a language: "2 mo. ago", «2 мес. назад». */
export function ago(dateStr: string, language: string, now = Date.now()): string {
  const d = new Date(dateStr.replace(/\//g, '-').replace(' +0000', 'Z'));
  const s = Math.max(0, (now - d.getTime()) / 1000);
  if (!Number.isFinite(s)) return '';
  const words = new Intl.RelativeTimeFormat(language, { style: 'short', numeric: 'auto' });
  const [unit, length] = AGO.find(([, seconds]) => s >= seconds) ?? ['second', Infinity];
  return words.format(-Math.floor(s / length), unit);
}

/** Month and year: "2026-01-01" → "January 2026"; null for an empty or a broken date. */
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

/** "RU" → "Россия" in the language of the app; words the server already spelled out stay. */
export function countryName(code: string | null | undefined, language: string): string | null {
  if (!code) return null;
  if (!/^[a-z]{2}$/i.test(code)) return code;
  try {
    return new Intl.DisplayNames([language], { type: 'region' }).of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}
