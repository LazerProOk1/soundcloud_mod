import { pickByDuration } from './lyrics-pick.ts';
import { type SongNames, sameArtist, sameTitle } from './same-song.ts';

/** A song of the Apple Music catalogue. */
export interface CatalogSong {
  trackName?: string;
  artistName?: string;
  trackTimeMillis?: number;
  artworkUrl100?: string;
}

/**
 * The cover of the song among those the catalogue answered with. Its length has to be nearly the
 * same, so that a different song is not shown; a cut or a remake of a song is known by its names.
 */
export function coverOf(asked: SongNames, found: CatalogSong[]): string | null {
  const songs = found
    .filter((song) => song.artworkUrl100)
    .map((song) => ({ ...song, duration: (song.trackTimeMillis ?? 0) / 1000, syncedLyrics: '' }));
  const near = (list: typeof songs) => pickByDuration(list, asked.seconds, 10, false);
  const named = songs.filter((song) => sameTitle(asked.title, song.trackName ?? ''));
  const hit =
    near(named) ??
    named.find((song) => sameArtist(asked.artist, song.artistName)) ??
    (asked.artist ? near(songs) : null);
  return hit?.artworkUrl100?.replace('100x100bb', '600x600bb') ?? null;
}
