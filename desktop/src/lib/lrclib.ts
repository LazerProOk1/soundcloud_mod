import { fetchWithTimeout } from './api-client';
import { type LyricLine, type LyricsResult, parseLRC, WORDLESS } from './lyrics';
import { usualLength, type Version } from './lyrics-agree';
import { parseLyricsFile } from './lyrics-file';
import { hasWords, pickByDuration, richness, sameTimes, timedLines } from './lyrics-pick';
import { queryClient } from './query-client';
import {
  isSameSong,
  isWordless,
  leadArtist,
  plainTitle,
  type SongNames,
  sameArtist,
  sameTitle,
} from './same-song';
import type { Wanted } from './song-hits';
import { isRepaced } from './track-variants';

const BASE = 'https://lrclib.net/api';

const get = (path: string) =>
  fetchWithTimeout(
    `${BASE}/${path}`,
    { headers: { 'Lrclib-Client': 'SoundCloud-Mod/1.3' }, connectTimeout: 5000 },
    12_000,
  );

interface LrclibTrack {
  id: number;
  trackName: string;
  artistName: string;
  albumName: string | null;
  duration: number;
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
  /** Whether the file below has the time of every word. */
  hasWordSync?: boolean;
  lyricsfile?: string | null;
}

/** Some write it down instead of setting the mark: "[Instrumental Only]". */
const isMarked = ({ instrumental, plainLyrics }: LrclibTrack) =>
  instrumental || /^\W*instrumental(\s\w+)?\W*$/i.test(plainLyrics ?? '');

function timesOf({ syncedLyrics, hasWordSync, lyricsfile }: LrclibTrack): LyricLine[] | null {
  const words = hasWordSync && lyricsfile ? timedLines(parseLyricsFile(lyricsfile)) : null;
  if (words?.some((line) => line.words)) return words;
  return syncedLyrics ? timedLines(parseLRC(syncedLyrics)) : null;
}

function toResult(track: LrclibTrack | null): LyricsResult | null {
  if (!track) return null;
  return {
    plain: track.plainLyrics ?? null,
    synced: timesOf(track),
    source: 'lrclib',
    language: null,
    duration: track.duration > 0 ? track.duration : undefined,
  };
}

/**
 * Exact-match lookup (best for known artist/title/duration). Returns null on miss or error, and
 * `WORDLESS` like `lrclibSearch`.
 */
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
    const res = await get(`get?${params}`);
    if (!res.ok) return null;
    const data = (await res.json()) as LrclibTrack;
    // One entry can be marked by mistake: the others of the song have the last word.
    if (isMarked(data)) return lrclibSearch({ artist, title, seconds: durationSec, sure: true });
    return toResult(data);
  } catch {
    return null;
  }
}

/** One search asks the same thing in several places, and the server allows only so many questions. */
const SAME_SEARCH_MS = 60_000;

/** Rejects when the server gives no answer: that says nothing about the song. */
const request = (params: Record<string, string>): Promise<LrclibTrack[]> =>
  queryClient.fetchQuery({
    queryKey: ['lrclib', params],
    queryFn: async () => {
      const res = await get(`search?${new URLSearchParams(params)}`);
      if (!res.ok) throw new Error(`lrclib answered ${res.status}`);
      // Anyone can add a text there: one entry without names must not end the whole search.
      return ((await res.json()) as LrclibTrack[]).filter((hit) => hit.trackName && hit.artistName);
    },
    staleTime: SAME_SEARCH_MS,
    gcTime: SAME_SEARCH_MS,
    retry: false,
  });

const ask = (artist: string, title: string) =>
  request({ q: `${leadArtist(artist)} ${plainTitle(title)}`.trim() });

const search = (artist: string, title: string) => ask(artist, title).catch(() => []);

type Asked = SongNames & {
  artist: string;
  /** Sped up or slowed down: a text of about this length is of another version, unless it is exact. */
  repaced?: boolean;
};

const namesOf = (hit: LrclibTrack) => ({
  title: hit.trackName,
  artist: hit.artistName,
  seconds: hit.duration,
  instrumental: isMarked(hit),
});

/** Fuzzy search: the synced hit closest in length to the track, or null.
 *  With a known duration, hits more than 20 seconds off are covers, remixes or other songs; they
 *  are used only when nothing closer exists.
 *  `byTitle` leaves the artist out of the search: the name may be spelled otherwise there. The
 *  length then has to agree closely.
 *  A song that is known to have no words gives `WORDLESS`. */
export async function lrclibSearch(asked: Asked, byTitle = false): Promise<LyricsResult | null> {
  const found = await search(byTitle ? '' : asked.artist, asked.title);
  if (isWordless(asked, found.map(namesOf))) return WORDLESS;
  const list = found.filter((hit) => isSameSong(asked, namesOf(hit)));
  const reach = byTitle || asked.repaced ? 4 : 20;
  return toResult(pickByDuration(list, asked.seconds, reach, !byTitle));
}

/** A timed text with the lengths of all recordings it was given to. */
export interface LyricsVersion extends LyricsResult, Version {
  synced: LyricLine[];
}

/** The timed texts of these hits, copies put together. */
function versionsOf(hits: LrclibTrack[]): LyricsVersion[] {
  const versions: LyricsVersion[] = [];
  for (const hit of hits) {
    const text = toResult(hit);
    if (!text?.synced) continue;
    const { synced } = text;
    const copy = versions.find((other) => sameTimes(other.synced, synced));
    if (copy) {
      copy.lengths.push(hit.duration);
      if (!hasWords(copy)) copy.synced = synced;
    } else versions.push({ ...text, synced, lines: synced, lengths: [hit.duration] });
  }
  return versions.map((version) => ({
    ...version,
    duration: usualLength(version.synced, version.lengths),
  }));
}

/**
 * Every timed text of the song there is, the ones made for a recording of this length first.
 * Rejects when the server gives no answer.
 */
export async function lrclibVersions(asked: Asked): Promise<LyricsVersion[]> {
  const off = (hit: LrclibTrack) => Math.abs(hit.duration - (asked.seconds ?? hit.duration));
  const hits = (await ask(asked.artist, asked.title)).filter((hit) =>
    isSameSong(asked, namesOf(hit)),
  );
  return versionsOf(hits.sort((a, b) => off(a) - off(b)));
}

/**
 * All texts by the title, timed or not: `own` are of this song, `others` of songs that are called
 * the same. For a listener who says that what was found is the wrong song.
 */
export async function lrclibByTitle(
  asked: Asked,
): Promise<{ own: LyricsResult[]; others: LyricsResult[] }> {
  const answers = await Promise.all([search('', asked.title), search(asked.artist, asked.title)]);
  const hits = answers.flat().filter((hit) => sameTitle(asked.title, hit.trackName));
  const texts = (own: boolean) => {
    const some = hits.filter((hit) => isSameSong(asked, namesOf(hit)) === own);
    const plain = some.filter((hit) => !hit.syncedLyrics && hit.plainLyrics).map(toResult);
    return [...versionsOf(some), ...plain.filter((text) => text !== null)];
  };
  return { own: texts(true), others: texts(false) };
}

/**
 * Every text under a title as the listener typed it, whoever sings the song. One answer has room for
 * twenty entries, mostly copies of the best known song, so the artist is asked for as well when there
 * is one. Rejects when the server gives no answer at all.
 */
export async function lrclibSongs({ title, artist }: Wanted) {
  const answers = await Promise.allSettled([
    ...(artist ? [request({ q: `${leadArtist(artist)} ${title}` })] : []),
    request({ track_name: title }),
    request({ q: title }),
  ]);
  const hits = answers.flatMap((answer) => (answer.status === 'fulfilled' ? answer.value : []));
  if (answers.every(({ status }) => status === 'rejected')) throw new Error('lrclib is silent');
  const found = new Map<number, ReturnType<typeof songOf>>();
  for (const hit of hits) found.set(hit.id, found.get(hit.id) ?? songOf(hit));
  return [...found.values()].filter((song) => song !== null);
}

function songOf(hit: LrclibTrack) {
  const text = toResult(hit);
  if (!text || !richness(text)) return null;
  const { trackName: title, artistName: artist } = hit;
  return { id: String(hit.id), title, artist, seconds: text.duration, text };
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

/** Length of the release of a song: the middle one of all that are known, as some are live. */
export async function lrclibRelease(artist: string, title: string): Promise<number | undefined> {
  const lengths = (await search(artist, title))
    .filter((hit) => hit.duration > 0 && !isRepaced({ title: hit.trackName }))
    .filter((hit) => isSameSong({ title, artist, sure: true }, namesOf(hit)))
    .map((hit) => hit.duration)
    .sort((a, b) => a - b);
  return lengths[lengths.length >> 1];
}
