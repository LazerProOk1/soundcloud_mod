/** Puts together what text servers know under a title: one row for a song, not one for every copy. */
import {
  isTranscribed,
  type Place,
  placedAfter,
  richness,
  sameWords,
  type Timed,
  trusted,
} from './lyrics-pick.ts';
import { sameArtist, sameTitle } from './same-song.ts';

/** What the listener looks for, and what is known of the recording that plays. */
export interface Wanted {
  title: string;
  /** Empty when nobody knows it: the title alone is enough. */
  artist: string;
  seconds?: number;
}

export interface Song<T extends Timed = Timed> {
  id: string;
  title: string;
  artist: string;
  seconds?: number;
  text: T;
  /** By the wanted artist: a song that only has the same name may agree with the voice by chance. */
  own: boolean;
  /** Where the voice puts the text; undefined until it was listened to. */
  place?: Place | null;
}

/** Copies of a song differ in length by less than this, other versions of it by more. */
const SAME_LENGTH_SECS = 4;

/** Two titles that are spelled alike, whatever stands in brackets. */
const plain = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
/** A name that is not typed to the end is a name already. */
const byArtist = (wanted: string, artist: string) =>
  !!wanted && (sameArtist(wanted, artist) || plain(artist).includes(plain(wanted)));

const off = ({ seconds: wanted }: Wanted, { seconds }: { seconds?: number }) =>
  wanted && seconds ? Math.abs(wanted - seconds) : Number.POSITIVE_INFINITY;

/** The likeliest song first: by the voice and the artist, then by its times, its name and its length. */
export function inOrder<T extends Timed>(songs: Song<T>[], wanted: Wanted): Song<T>[] {
  const rank = (song: Song<T>) => [
    -Number(song.own) - (song.place ? trusted({ text: song.text, place: song.place }) : 0),
    -Number(song.own),
    Number(isTranscribed(song.text, wanted.title)),
    -Math.min(2, richness(song.text)),
    -Number(plain(song.title) === plain(wanted.title)),
    Math.min(off(wanted, song), 1e6),
  ];
  return songs
    .map((song) => ({ song, rank: rank(song) }))
    .sort((a, b) => a.rank.map((value, i) => value - b.rank[i]).find((by) => by) ?? 0)
    .map(({ song }) => song);
}

/** The songs behind the entries of a server. Of the copies of one, the closest in length stays. */
export function songsOf<T extends Timed>(
  hits: Omit<Song<T>, 'own' | 'place'>[],
  wanted: Wanted,
): Song<T>[] {
  // A server answers with the closest it has: what is called otherwise is for when nothing else is.
  const named = hits.filter((hit) => sameTitle(wanted.title, hit.title));
  const all = (named.length ? named : hits).map((hit) => ({
    ...hit,
    own: byArtist(wanted.artist, hit.artist),
  }));
  const songs: Song<T>[] = [];
  for (const hit of inOrder(all, wanted)) {
    const copy = songs.some(
      (song) =>
        (plain(song.artist) === plain(hit.artist) || sameArtist(song.artist, hit.artist)) &&
        (plain(song.title) === plain(hit.title) ||
          (sameTitle(song.title, hit.title) &&
            Math.abs((song.seconds ?? 0) - (hit.seconds ?? 0)) < SAME_LENGTH_SECS)),
    );
    if (!copy) songs.push(hit);
  }
  return songs;
}

/** Adds a text another server has: to the song whose words these are, or as one more song. */
export function withText<T extends Timed>(songs: Song<T>[], found: Song<T>): Song<T>[] {
  const alike = songs.filter((song) => sameWords(song.text, found.text));
  const same = alike.find(({ id }) => id === found.id) ?? alike[0];
  // The song it was asked for may stand there already, with other words.
  if (!same) return [...songs, { ...found, id: `${found.id}+` }];
  if (richness(found.text) <= richness(same.text)) return songs;
  const place = same.place && placedAfter({ text: same.text, place: same.place }, found.text);
  const better = { ...same, text: found.text, place: place ?? undefined };
  return songs.map((song) => (song === same ? better : song));
}
