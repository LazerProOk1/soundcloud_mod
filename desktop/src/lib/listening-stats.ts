import type { HistoryEntry } from './hooks';
import { readSong } from './song-name.ts';

export interface ListeningArtist {
  name: string;
  urn: string | null;
  plays: number;
  minutes: number;
  /** Cover of the track that opened this artist's count, to show a face for the name. */
  cover: string | null;
}

export interface ListeningTrack {
  urn: string;
  cover: string | null;
  title: string;
  artist: string;
  plays: number;
  minutes: number;
}

export interface ListeningStats {
  plays: number;
  minutes: number;
  artists: number;
  topArtists: ListeningArtist[];
  topTracks: ListeningTrack[];
}

const DAY_MS = 86_400_000;

/**
 * Totals and leaders over the listening history. `days` limits the window through `now` (0 = everything),
 * `top` is how many leaders each list keeps. Durations are milliseconds, as in `Track`.
 */
export function summarizeListening(
  entries: HistoryEntry[],
  { now = Date.now(), days = 30, top = 3 }: { now?: number; days?: number; top?: number } = {},
): ListeningStats {
  const cutoff = days > 0 ? now - days * DAY_MS : Number.NEGATIVE_INFINITY;
  const end = days > 0 ? now : Number.POSITIVE_INFINITY;
  const recent = entries.filter((entry) => {
    const playedAt = Date.parse(entry.playedAt);
    return Number.isFinite(playedAt) && playedAt >= cutoff && playedAt <= end;
  });

  const artists = new Map<string, ListeningArtist>();
  const tracks = new Map<string, ListeningTrack>();
  let playedMs = 0;

  for (const entry of recent) {
    const duration = Number.isFinite(entry.duration) && entry.duration > 0 ? entry.duration : 0;
    playedMs += duration;

    const artistKey = (entry.artistUrn || entry.artistName || '').toLowerCase();
    if (artistKey) {
      const artist = artists.get(artistKey) ?? {
        name: entry.artistName,
        urn: entry.artistUrn,
        cover: entry.artworkUrl,
        plays: 0,
        minutes: 0,
      };
      artist.plays += 1;
      artist.minutes += duration;
      artists.set(artistKey, artist);
    }

    const track = tracks.get(entry.scTrackId) ?? {
      urn: entry.scTrackId,
      cover: entry.artworkUrl,
      title: readSong(entry.title, [entry.artistName], false).title,
      artist: entry.artistName,
      plays: 0,
      minutes: 0,
    };
    track.plays += 1;
    track.minutes += duration;
    tracks.set(entry.scTrackId, track);
  }

  const byMinutes = (
    a: { plays: number; minutes: number },
    b: { plays: number; minutes: number },
  ) => b.minutes - a.minutes || b.plays - a.plays;

  return {
    plays: recent.length,
    minutes: Math.round(playedMs / 60_000),
    artists: artists.size,
    topArtists: [...artists.values()].sort(byMinutes).slice(0, top),
    topTracks: [...tracks.values()].sort(byMinutes).slice(0, top),
  };
}

export interface ListeningBar {
  /** Local midnight of the first and of the last day in the bar. */
  from: number;
  to: number;
  minutes: number;
  plays: number;
  /** Different covers of what was played, latest first. */
  covers: string[];
}

export type ListeningPeriod = 'week' | 'month' | 'year' | 'all';
const PERIOD_DAYS: Record<ListeningPeriod, number> = { week: 7, month: 30, year: 365, all: 0 };

/** The answer of `/history/stats`: the server counts the whole history, not the pages loaded here. */
export interface ServerStats {
  unit: 'day' | 'month';
  /** First and last day, `2026-11-24`. */
  from: string;
  to: string;
  totals: { plays: number; listenedMs: number; artists: number };
  previous?: { listenedMs: number } | null;
  topTracks: {
    trackUrn: string;
    title: string;
    artistName: string;
    artworkUrl?: string | null;
    plays: number;
    listenedMs: number;
  }[];
  topArtists: {
    artistName: string;
    artistUrn?: string | null;
    artworkUrl?: string | null;
    plays: number;
    listenedMs: number;
  }[];
  timeline: { date: string; plays: number; listenedMs: number }[];
  /** Weekdays from 1 (Monday) to 7. */
  rhythm: { weekday: number; hour: number; plays: number }[];
}

export interface Listening {
  stats: ListeningStats;
  bars: ListeningBar[];
  /** Plays by weekday from Monday and by hour of the day. */
  week: number[][];
  /** Percent of time more or less than in the period before; null when there is none to compare. */
  change: number | null;
}

const MONTH = 30;
/** No bar shows more covers than this. */
const BAR_COVERS = 9;

const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0);
/** By the calendar, not by 24 hours: a day with a clock change is shorter or longer. */
const daysAfter = (day: number, count: number) => {
  const date = new Date(day);
  return date.setDate(date.getDate() + count);
};

/** Listening time per day, oldest first and ending today; long periods put several days in one bar. */
export function listeningBars(
  entries: HistoryEntry[],
  { now = Date.now(), days = 30, most = 45 }: { now?: number; days?: number; most?: number } = {},
): ListeningBar[] {
  const times = entries
    .map((entry) => ({
      at: Date.parse(entry.playedAt),
      ms: Math.max(0, entry.duration || 0),
      cover: entry.artworkUrl,
    }))
    .filter(({ at }) => at <= now);
  const today = midnight(now);
  // A history of a few days still stands on the ground of a month.
  const month = daysAfter(today, 1 - MONTH);
  const first =
    days > 0 ? daysAfter(today, 1 - days) : midnight(Math.min(month, ...times.map((x) => x.at)));
  const span = Math.round((today - first) / DAY_MS) + 1;
  const step = Math.ceil(span / most);
  const count = Math.ceil(span / step);
  const start = daysAfter(today, 1 - count * step);
  const bars = Array.from({ length: count }, (_, i) => ({
    from: daysAfter(start, i * step),
    to: daysAfter(start, (i + 1) * step - 1),
    minutes: 0,
    plays: 0,
    covers: [] as string[],
  }));
  for (const { at, ms, cover } of times) {
    const bar = bars[Math.floor(Math.round((midnight(at) - start) / DAY_MS) / step)];
    if (!bar) continue;
    bar.minutes += ms / 60_000;
    bar.plays++;
    if (cover && bar.covers.length < BAR_COVERS && !bar.covers.includes(cover)) {
      bar.covers.push(cover);
    }
  }
  return bars;
}

const emptyWeek = () => Array.from({ length: 7 }, () => new Array<number>(24).fill(0));

/** What the loaded entries tell about a period: for the time the server does not answer. */
export function countListening(
  entries: HistoryEntry[],
  period: ListeningPeriod,
  now = Date.now(),
): Listening {
  const days = PERIOD_DAYS[period];
  const week = emptyWeek();
  for (const entry of entries) {
    const at = new Date(entry.playedAt);
    const age = now - at.getTime();
    if (age >= 0 && (days === 0 || age <= days * DAY_MS)) {
      week[(at.getDay() + 6) % 7][at.getHours()]++;
    }
  }
  return {
    stats: summarizeListening(entries, { now, days }),
    bars: listeningBars(entries, { now, days }),
    week,
    change: null,
  };
}

const TOP = 3;
/** More bars than this do not fit the page: the oldest ones go, the totals keep them. */
const MOST_BARS = 45;

/** The day `2026-11-24` begins, by the clock of this computer. */
const dayOf = (date: string) => {
  const [year, month = 1, day = 1] = date.split('-').map(Number);
  return new Date(year, month - 1, day);
};

/** The latest plays that are always loaded, and the most that one request brings. */
export const LATEST_PLAYS = 200;
/** How many plays of a day or a month are enough for the covers of its tower. */
const SAMPLE = 30;

/**
 * The pieces of the history that bring covers for the days or months older than the latest plays.
 * The history goes from the newest to the oldest, so the plays of a day lie behind all later ones.
 * Quiet days next to each other come in one piece.
 */
export function coverPages(timeline: ServerStats['timeline']): { offset: number; limit: number }[] {
  const pages: { offset: number; limit: number }[] = [];
  let later = 0;
  const played = timeline
    .filter(({ plays }) => plays > 0)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, MOST_BARS);
  for (const { plays } of played) {
    const offset = later;
    const end = offset + Math.min(plays, SAMPLE);
    later += plays;
    if (end <= LATEST_PLAYS) continue;
    const last = pages[pages.length - 1];
    if (last && end - last.offset <= LATEST_PLAYS) last.limit = end - last.offset;
    else pages.push({ offset, limit: end - offset });
  }
  return pages;
}

/** The statistics of the server. The covers of the bars come from the entries that are loaded. */
export function readListening(server: ServerStats, entries: HistoryEntry[]): Listening {
  const played = new Map(server.timeline.map((point) => [dayOf(point.date).getTime(), point]));
  const bars: ListeningBar[] = [];
  const end = dayOf(server.to);
  const day = dayOf(server.from);
  if (server.unit === 'month') day.setDate(1);
  while (day <= end) {
    const from = day.getTime();
    if (server.unit === 'month') day.setMonth(day.getMonth() + 1);
    else day.setDate(day.getDate() + 1);
    const point = played.get(from);
    bars.push({
      from,
      to: daysAfter(day.getTime(), -1),
      minutes: (point?.listenedMs ?? 0) / 60_000,
      plays: point?.plays ?? 0,
      covers: [],
    });
  }
  for (const { playedAt, artworkUrl } of entries) {
    const at = midnight(Date.parse(playedAt));
    const bar = bars.find(({ from, to }) => at >= from && at <= to);
    if (!bar || !artworkUrl || bar.covers.length >= BAR_COVERS) continue;
    if (!bar.covers.includes(artworkUrl)) bar.covers.push(artworkUrl);
  }

  const week = emptyWeek();
  for (const { weekday, hour, plays } of server.rhythm) {
    if (week[weekday - 1]?.[hour] !== undefined) week[weekday - 1][hour] += plays;
  }
  const before = server.previous?.listenedMs ?? 0;
  return {
    stats: {
      plays: server.totals.plays,
      minutes: Math.round(server.totals.listenedMs / 60_000),
      artists: server.totals.artists,
      topArtists: server.topArtists.slice(0, TOP).map((artist) => ({
        name: artist.artistName,
        urn: artist.artistUrn ?? null,
        plays: artist.plays,
        minutes: artist.listenedMs,
        cover: artist.artworkUrl ?? null,
      })),
      topTracks: server.topTracks.slice(0, TOP).map((track) => ({
        urn: track.trackUrn,
        cover: track.artworkUrl ?? null,
        title: readSong(track.title, [track.artistName], false).title,
        artist: track.artistName,
        plays: track.plays,
        minutes: track.listenedMs,
      })),
    },
    bars: bars.slice(-MOST_BARS),
    week,
    change:
      before > 0 ? Math.round(((server.totals.listenedMs - before) / before) * 100) || null : null,
  };
}

/** The weekday (from Monday) and the hour with the most plays. */
export function busiestHour(week: number[][]): { day: number; hour: number; plays: number } | null {
  let best = { day: 0, hour: 0, plays: 0 };
  week.forEach((hours, day) => {
    hours.forEach((plays, hour) => {
      if (plays > best.plays) best = { day, hour, plays };
    });
  });
  return best.plays > 0 ? best : null;
}
