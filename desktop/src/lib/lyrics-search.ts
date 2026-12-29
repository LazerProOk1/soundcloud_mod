/** The listener's own search for a text: a title is enough, and the voice helps to choose. */
import type { Track } from '../stores/player';
import { getCacheInfo } from './cache';
import { lrclibSongs } from './lrclib';
import { type LyricsResult, searchLyricsManual } from './lyrics';
import { searchNames } from './lyrics-fetch';
import { richness } from './lyrics-pick';
import { MOST_NAMESAKES, placeOf } from './lyrics-tune';
import { findWordLyrics } from './lyricsplus';
import { queryClient } from './query-client';
import { songsByWords } from './song-by-words';
import { inOrder, type Song, songsOf, type Wanted, withText } from './song-hits';
import { isRepaced } from './track-variants';
import { askVoice } from './voice-ask';
import { isVoiceOn } from './voice-files';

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

/** The songs whose words are heard in the track, for a listener who has the model. */
const songsByEar = (track: Track) =>
  queryClient.fetchQuery({
    queryKey: ['lyrics', 'by-ear', track.urn],
    queryFn: async () => {
      const file = isVoiceOn() ? await getCacheInfo(track.urn) : null;
      if (!file) throw new Error('there is nothing to listen to');
      return songsByWords((await askVoice(file.path, [])).phrases);
    },
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 30 * 60 * 1000,
    retry: false,
  });

/**
 * Looks for the typed words, and with `byEar` for those that are heard in the track. `found` hears
 * about the songs of the quickest server, and again when the voice was listened to or another server
 * has answered. Rejects when no server gives an answer.
 */
export async function searchSongs(
  track: Track,
  typed: { title: string; artist: string },
  found: (songs: FoundSong[]) => void,
  signal: AbortSignal,
  byEar = false,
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
  const heard = byEar ? songsByEar(track).catch(() => []) : Promise.resolve([]);
  const addHeard = async () => {
    const found = (await heard).map((song, i) => ({ ...song, id: `heard-${i}`, own: true }));
    if (!found.length) return;
    tell(found.reduce<FoundSong[]>(withText, songs));
    await listen();
  };
  await Promise.all([listen(), addHeard(), ...[...known, ...others].map(add)]);
  if (silent && !songs.length) throw new Error('no text server gives an answer');
}
