import { fetch } from '@tauri-apps/plugin-http';
import { type LyricLine, type LyricsResult, parseLRC } from './lyrics';
import { pickByDuration, sameTimes, timedLines } from './lyrics-pick';
import { isSameSong, leadArtist, plainTitle, type SongNames, sameArtist } from './same-song';
import { isRepaced } from './track-variants';

const BASE = 'https://lrclib.net/api';

interface LrclibTrack {
  id: number;
  trackName: string;
  artistName: string;
  albumName: string | null;
  duration: number;
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
}

function toResult(track: LrclibTrack | null): LyricsResult | null {
  if (!track) return null;
  return {
    plain: track.plainLyrics ?? null,
    synced: track.syncedLyrics ? timedLines(parseLRC(track.syncedLyrics)) : null,
    source: 'lrclib',
    language: null,
    duration: track.duration > 0 ? track.duration : undefined,
  };
}

/** Exact-match lookup (best for known artist/title/duration). Returns null on miss or error. */
export async function lrclibGet(
  artist: string,
  title: string,
  durationSec?: number,
): Promise<LyricsResult | null> {
  try {
    const params = new URLSearchParams({ artist_name: artist, track_name: title });
    if (durationSec != null && durationSec > 0) {
      params.set('duration', String(Math.round(durationSec)));
    }
    const res = await fetch(`${BASE}/get?${params}`, {
      method: 'GET',
      headers: { 'Lrclib-Client': 'SoundCloud-Mod/1.3' },
      connectTimeout: 5000,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as LrclibTrack;
    return toResult(data);
  } catch {
    return null;
  }
}

async function search(artist: string, title: string): Promise<LrclibTrack[]> {
  try {
    const q = `${leadArtist(artist)} ${plainTitle(title)}`.trim();
    const res = await fetch(`${BASE}/search?q=${encodeURIComponent(q)}`, {
      method: 'GET',
      headers: { 'Lrclib-Client': 'SoundCloud-Mod/1.3' },
      connectTimeout: 5000,
    });
    const hits = res.ok ? ((await res.json()) as LrclibTrack[]) : [];
    // Anyone can add a text there: one entry without names must not end the whole search.
    return hits.filter((hit) => hit.trackName && hit.artistName);
  } catch {
    return [];
  }
}

type Asked = SongNames & {
  artist: string;
  /** Sped up or slowed down: a text of about this length is of another version, unless it is exact. */
  repaced?: boolean;
};

const namesOf = (hit: LrclibTrack): SongNames => ({
  title: hit.trackName,
  artist: hit.artistName,
  seconds: hit.duration,
});

/** Fuzzy search: the synced hit closest in length to the track, or null.
 *  With a known duration, hits more than 20 seconds off are covers, remixes or other songs; they
 *  are used only when nothing closer exists.
 *  `byTitle` leaves the artist out of the search: the name may be spelled otherwise there. The
 *  length then has to agree closely. */
export async function lrclibSearch(asked: Asked, byTitle = false): Promise<LyricsResult | null> {
  const found = await search(byTitle ? '' : asked.artist, asked.title);
  const list = found.filter((hit) => isSameSong(asked, namesOf(hit)));
  const reach = byTitle || asked.repaced ? 4 : 20;
  return toResult(pickByDuration(list, asked.seconds, reach, !byTitle));
}

/** Every timed text of the song there is, the ones made for a recording of this length first. */
export async function lrclibVersions(asked: Asked): Promise<LyricsResult[]> {
  const off = (hit: LrclibTrack) => Math.abs(hit.duration - (asked.seconds ?? hit.duration));
  const texts = (await search(asked.artist, asked.title))
    .filter((hit) => hit.syncedLyrics && isSameSong(asked, namesOf(hit)))
    .sort((a, b) => off(a) - off(b))
    .map(toResult)
    .filter((text): text is LyricsResult => !!text?.synced);
  const copy = (a: LyricsResult, b: LyricsResult) => sameTimes(a.synced ?? [], b.synced ?? []);
  return texts
    .filter((text, i) => !texts.slice(0, i).some((other) => copy(text, other)))
    .slice(0, 6);
}

/** What the same song is called elsewhere: uploads carry names that no other server knows. */
export async function lrclibNames(asked: Asked): Promise<SongNames[]> {
  const { artist, title, seconds = 0 } = asked;
  const near = (hit: SongNames) => Math.abs((hit.seconds ?? 0) - seconds) < 8;
  const both = await Promise.all([search(artist, title), search('', title)]);
  const known = new Set([`${title}|${artist}`.toLowerCase()]);
  return both
    .flat()
    .map(namesOf)
    .filter((hit) => isSameSong(asked, hit) && (near(hit) || sameArtist(artist, hit.artist)))
    .map((hit) => ({ ...hit, title: plainTitle(hit.title) }))
    .sort((a, b) => a.title.length - b.title.length)
    .filter((hit) => {
      const id = `${hit.title}|${hit.artist}`.toLowerCase();
      return !known.has(id) && known.add(id);
    })
    .slice(0, 2);
}

/** Length of the recording that a text found elsewhere was timed to; undefined when not known. */
export async function lrclibLength(
  artist: string,
  title: string,
  lines: LyricLine[],
): Promise<number | undefined> {
  const list = await search(artist, title);
  return list.find((hit) => hit.syncedLyrics && sameTimes(parseLRC(hit.syncedLyrics), lines))
    ?.duration;
}

/** Length of the release of a song: the middle one of all that are known, as some are live. */
export async function lrclibRelease(artist: string, title: string): Promise<number | undefined> {
  const lengths = (await search(artist, title))
    .filter((hit) => hit.duration > 0 && !isRepaced({ title: hit.trackName }))
    .filter((hit) => isSameSong({ title, artist, sure: true }, namesOf(hit)))
    .map((hit) => hit.duration)
    .sort((a, b) => a - b);
  return lengths[lengths.length >> 1];
}
