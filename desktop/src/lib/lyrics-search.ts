/** The listener's own search for a text: a title is enough, and the voice helps to choose. */
import type { Track } from '../stores/player';
import { lrclibSongs } from './lrclib';
import { type LyricsResult, searchLyricsManual } from './lyrics';
import { searchNames } from './lyrics-fetch';
import { richness } from './lyrics-pick';
import { MOST_NAMESAKES, placeOf } from './lyrics-tune';
import { findWordLyrics } from './lyricsplus';
import { queryClient } from './query-client';
import { inOrder, type Song, songsOf, type Wanted, withText } from './song-hits';
import { isRepaced } from './track-variants';

export type FoundSong = Song<LyricsResult>;

/** The word server runs on donations: it is asked about this many songs of a search. */
const MOST_ASKED = 3;

/** Every question is asked once, however often a word is typed and deleted. */
const once = <T>(what: string, { title, artist, seconds }: Wanted, ask: () => Promise<T>) =>
  queryClient.fetchQuery({
    queryKey: ['lyrics', what, title.toLowerCase(), artist.toLowerCase(), seconds],
    queryFn: ask,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 30 * 60 * 1000,
    retry: false,
  });

/** The same song with the time of every word, if the word server has it. */
export async function wordsOf(song: Omit<FoundSong, 'text'>): Promise<FoundSong | null> {
  const { title, artist, seconds } = song;
  const text = await once('by-word', { title, artist, seconds }, () =>
    findWordLyrics({ title, artist, seconds, sure: true }),
  ).catch(() => null);
  return text?.synced ? { ...song, text } : null;
}

/**
 * Looks for the typed words. `found` hears about the songs of the quickest server, and again when the
 * voice was listened to or another server has answered. Rejects when no server gives an answer.
 */
export async function searchSongs(
  track: Track,
  typed: { title: string; artist: string },
  found: (songs: FoundSong[]) => void,
  signal: AbortSignal,
): Promise<void> {
  const { searchArtist, sure } = searchNames(track);
  const { title } = typed;
  const artist = typed.artist || (sure ? searchArtist : '');
  // The text of a sped up song was made for a longer one.
  const seconds = track.duration > 0 && !isRepaced(track) ? track.duration / 1000 : undefined;
  const wanted = { title, artist, seconds };
  let silent = false;
  const hits = await once('songs', { title, artist }, () => lrclibSongs(wanted)).catch(() => {
    silent = true;
    return [];
  });
  signal.throwIfAborted();
  let songs = songsOf(hits, wanted);
  const tell = (next: FoundSong[]) => {
    signal.throwIfAborted();
    songs = inOrder(next, wanted);
    found(songs);
  };
  tell(songs);

  const asked = new Set<LyricsResult>();
  /** The voice is asked about every text once, and all answers are shown at the same time. */
  const listen = async () => {
    const heard = await Promise.all(
      songs
        .slice(0, MOST_NAMESAKES)
        .filter(({ text, place }) => place === undefined && !asked.has(text) && asked.add(text))
        .map(async ({ text, own }) => ({
          text,
          place: await placeOf(track, text, own).catch(() => null),
        })),
    );
    if (!heard.length) return;
    tell(
      songs.map((song) => {
        const now = heard.find(({ text }) => text === song.text);
        return now ? { ...song, place: now.place } : song;
      }),
    );
  };
  const add = async (answer: Promise<FoundSong | null>) => {
    const song = await answer;
    if (!song) return;
    tell(withText(songs, song));
    await listen();
  };
  const known = songs.slice(0, MOST_ASKED).map(wordsOf);
  // What lrclib does not have the others may, but they only answer to an artist.
  const others = artist
    ? [
        ...(songs.some(({ own }) => own) ? [] : [wordsOf({ id: 'words', ...wanted, own: true })]),
        searchLyricsManual(artist, title, seconds && seconds * 1000).then((text) =>
          text && richness(text)
            ? { id: 'server', title, artist, seconds: text.duration, own: true, text }
            : null,
        ),
      ]
    : [];
  await Promise.all([listen(), ...[...known, ...others].map(add)]);
  if (silent && !songs.length) throw new Error('no text server gives an answer');
}
