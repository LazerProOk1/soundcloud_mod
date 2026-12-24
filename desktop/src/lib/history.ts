import type { Track } from '../stores/player';
import type { HistoryEntry } from './hooks';

/** A history entry as a track for the player and the lists. */
export function historyEntryToTrack(entry: HistoryEntry): Track {
  return {
    id: 0,
    urn: entry.scTrackId,
    title: entry.title,
    duration: entry.duration,
    artwork_url: entry.artworkUrl,
    user: {
      id: 0,
      urn: entry.artistUrn || '',
      username: entry.artistName,
      avatar_url: '',
      permalink_url: '',
    },
  };
}

export interface HistoryDay {
  /** Local midnight. */
  day: number;
  tracks: Track[];
}

const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0);

/** Splits a list into the days its tracks were played on. `playedAt` is in milliseconds by urn. */
export function historyDays(tracks: Track[], playedAt: ReadonlyMap<string, number>): HistoryDay[] {
  const days = new Map<number, HistoryDay>();
  for (const track of tracks) {
    const day = midnight(playedAt.get(track.urn) ?? 0);
    const found = days.get(day);
    if (found) found.tracks.push(track);
    else days.set(day, { day, tracks: [track] });
  }
  return [...days.values()].sort((a, b) => b.day - a.day);
}

/** "Today", "Yesterday" or the weekday in the language of the app. */
export function historyDayName(
  day: number,
  locale: string,
  t: (key: string) => string,
  now = Date.now(),
): string {
  const today = midnight(now);
  if (day >= today) return t('library.today');
  if (day >= new Date(today).setDate(new Date(today).getDate() - 1)) return t('library.yesterday');
  const name = new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(day);
  return name.charAt(0).toUpperCase() + name.slice(1);
}
