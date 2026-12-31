import type { Track } from '../stores/player';
import { plainText } from './plain-text.ts';
import { wholeWords, wordsOfKinds } from './version-words.ts';

/**
 * Fan "versions" that flood SoundCloud recommendations: slowed / sped up / nightcore /
 * reverb edits, 8D, bass boosted, phonk-remix reuploads, karaoke and so on.
 * Matched as whole words in the title, the uploader name or the credited artist.
 */
const VARIANT_RE = wholeWords(
  `${wordsOfKinds('pace', 'sound', 'remix', 'wordless', 'karaoke', 'minus')}|${String.raw`tiktok\s*(?:version|remix)|1\s*hour|10\s*hours?`}`,
);

/** Words that only mean "a version" inside brackets: "Song (Cover)" yes, "Cover Me Up" no. */
const BRACKET_RE = /[([][^)\]]*(cover|кавер)[^)\]]*[)\]]|(^|\s)cover\s+by\s/iu;

function haystack(track: Pick<Track, 'title' | 'user' | 'publisher_metadata'>) {
  return [
    track.title ?? '',
    track.user?.username ?? '',
    track.publisher_metadata?.artist ?? '',
  ].join(' \u0001 ');
}

/** Is this a fan version (slowed, sped up, remix, cover…) rather than the original? */
export function isVariant(track: Pick<Track, 'title' | 'user' | 'publisher_metadata'>): boolean {
  return VARIANT_RE.test(haystack(track)) || BRACKET_RE.test(track.title ?? '') || isRepaced(track);
}

const REPACED_RE = wholeWords(
  `${wordsOfKinds('pace')}|${String.raw`speed\s*\+\s*\p{L}+|\p{L}+\s*\+\s*speed`}`,
);

/** "s l o w e d": a word written with spaces between its letters. */
const SPACED_RE = /(^|[^\p{L}\p{N}])(\p{L}(?: \p{L}){3,})(?![\p{L}\p{N}])/gu;

/** Does the title say that the song runs faster or slower than the original? */
export function isRepaced(track: Pick<Track, 'title'>): boolean {
  const title = (track.title ?? '').replace(
    SPACED_RE,
    (_, before, word) => before + word.replace(/ /g, ''),
  );
  return REPACED_RE.test(title);
}

const WORDLESS_RE = wholeWords(wordsOfKinds('wordless', 'beat'));

/** Does the title itself say that nobody sings here? «Минус» says so only in brackets. */
export function isCalledWordless(track: Pick<Track, 'title'>): boolean {
  const title = track.title ?? '';
  return WORDLESS_RE.test(title) || /[([]\s*минус\s*[)\]]/iu.test(title);
}

/** What the tail of a sped up song begins with; a lone "sped" is left when "up" does not follow. */
const PACE_START = String.raw`${wordsOfKinds('pace')}|sped(?![\s-]*up)|speed(?![\s-]*up)|super|ultra|perfect(?:ly)?|re[vw]erb(?:ed)?|grave|bass(?=[\s-]*boost)|tiktok`;
/**
 * What may follow: at the beginning these belong to the name, as in "Hurry Up slowed". No word may
 * fit two pieces of the pattern: a long title would be tried in every way.
 */
const PACE_MORE = String.raw`up|down|bass(?![\s-]*boost)|boost(?:ed)?|version|версия|and|n|[+&,|/-]`;
const PACE_TAIL = new RegExp(
  String.raw`[\s,+&|/-]+(?:${PACE_START})(?:\s+|$)(?:(?:${PACE_START}|${PACE_MORE})(?:\s+|$))*$`,
  'iu',
);

/** "Song slowed + reverb", "Nightcore - Song": the song itself, by which its text is known. */
export function withoutPace(title: string): string {
  const song = title.replace(/^\s*(?:nightcore|daycore)\s*[-–—:|]\s*/iu, '');
  const tail = PACE_TAIL.exec(song);
  return tail && isRepaced({ title: tail[0] }) ? song.slice(0, tail.index).trim() || title : song;
}

/** Title without brackets, "feat." and punctuation — the same song from different uploaders. */
export function songKey(track: Pick<Track, 'title' | 'user' | 'publisher_metadata'>): string {
  let title = (track.title ?? '').toLowerCase();
  // "Artist - Title" uploads: keep only the title part.
  const dash = title.search(/\s[-–—]\s/);
  if (dash > 0) title = title.slice(dash + 3);
  return plainText(title.replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\s(feat|ft|prod)\.?\s.*$/, ' '));
}

type SongLike = Pick<Track, 'title' | 'user' | 'publisher_metadata' | 'duration'>;

function artistOf(track: SongLike): string {
  return (track.publisher_metadata?.artist || track.user?.username || '').toLowerCase().trim();
}

/** Words of the full title, brackets included: "World Cup (Champions)" → world, cup, champions. */
function titleWords(track: SongLike): Set<string> {
  const words = plainText(track.title ?? '').split(' ');
  return new Set(words.filter((w) => w.length >= 5));
}

/**
 * The same song under another title by the same artist: "World Cup (Champions)" and
 * "Champions" by IShowSpeed. Same artist (any case), lengths within 3 s and a shared word of
 * five or more letters. Catches what `songKey` misses because it drops the brackets.
 */
export function sameSong(a: SongLike, b: SongLike): boolean {
  const artist = artistOf(a);
  if (!artist || artist !== artistOf(b)) return false;
  if (!a.duration || !b.duration || Math.abs(a.duration - b.duration) > 3000) return false;
  const words = titleWords(a);
  for (const w of titleWords(b)) if (words.has(w)) return true;
  return false;
}

/** One record per song: keeps the most played upload (usually the official one).
 *  Very short titles ("Intro") are left alone by the key match — too many different songs
 *  share them; `sameSong` then folds retitled uploads of one artist. */
export function dedupeSongs<T extends Track>(tracks: T[]): T[] {
  const plays = (t: T) => t.playback_count ?? 0;
  const best = new Map<string, T>();
  for (const tr of tracks) {
    const key = songKey(tr);
    if (key.length < 6) continue;
    const prev = best.get(key);
    if (!prev || plays(tr) > plays(prev)) best.set(key, tr);
  }
  const keep = new Set(best.values());
  const byKey = tracks.filter((tr) => songKey(tr).length < 6 || keep.has(tr));
  // Second pass: retitled copies (same artist, same length, shared word).
  const out: T[] = [];
  for (const tr of byKey) {
    const i = out.findIndex((o) => sameSong(o, tr));
    if (i < 0) out.push(tr);
    else if (plays(tr) > plays(out[i])) out[i] = tr;
  }
  return out;
}

/** Uploads that say the same and last the same ("Повод" and "ПОВОД") are one row: the most played. */
export function foldUploads<T extends Track>(tracks: T[]): T[] {
  const out: T[] = [];
  const places = new Map<string, number[]>();
  for (const track of tracks) {
    const key = `${isVariant(track)}:${songKey(track)}`;
    const same = places.get(key) ?? [];
    const twin = same.find((i) => Math.abs(out[i].duration - track.duration) <= 4000);
    if (twin === undefined) {
      places.set(key, [...same, out.length]);
      out.push(track);
    } else if ((track.playback_count ?? 0) > (out[twin].playback_count ?? 0)) out[twin] = track;
  }
  return out;
}
