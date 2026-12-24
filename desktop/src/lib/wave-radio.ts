import { isBusy } from './server-busy.ts';

/** A song as YouTube Music names it. */
export interface RadioSong {
  artist: string;
  title: string;
  durationMs: number | null;
}

const songKey = (song: RadioSong) => `${song.artist}|${song.title}`.toLowerCase();

/** One song from every radio in turn, each song once. */
export function mergeRadios(radios: RadioSong[][]): RadioSong[] {
  const songs = new Map<string, RadioSong>();
  const longest = Math.max(0, ...radios.map((radio) => radio.length));
  for (let i = 0; i < longest; i++) {
    for (const radio of radios) {
      if (radio[i] && !songs.has(songKey(radio[i]))) songs.set(songKey(radio[i]), radio[i]);
    }
  }
  return [...songs.values()];
}

/**
 * Looks the songs up on the server, a few at a time, until `enough` are found. A busy server ends the
 * search at once: a hundred refused questions would only push the likes and playlists further back in
 * its queue. The answers stay in `known`, and the next search goes on from there.
 */
export async function findRadio<T>(
  songs: RadioSong[],
  known: Map<string, T | null>,
  find: (song: RadioSong) => Promise<T | null>,
  { enough = 30, atOnce = 6 } = {},
): Promise<{ found: T[]; whole: boolean }> {
  const found = () => songs.flatMap((song) => known.get(songKey(song)) ?? []);
  const left = songs.filter((song) => !known.has(songKey(song)));
  let refused = false;
  const worker = async () => {
    while (!refused && left.length > 0 && found().length < enough) {
      const song = left.shift() as RadioSong;
      try {
        known.set(songKey(song), await find(song));
      } catch (error) {
        if (!isBusy(error)) throw error;
        refused = true;
      }
    }
  };
  await Promise.all(Array.from({ length: atOnce }, worker));
  return { found: found() as T[], whole: !refused };
}
