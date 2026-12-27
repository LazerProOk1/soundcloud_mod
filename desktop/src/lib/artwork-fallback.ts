import { fetch } from '@tauri-apps/plugin-http';
import { useAppStatusStore } from '../stores/app-status';
import type { Track } from '../stores/player';
import { type CatalogSong, coverOf } from './cover-pick';
import { getArtistDisplay, getSong, isArtistKnown } from './track-display';

// ponytail: in-memory only, so a missing cover is looked up again after a restart.
const asked = new Map<string, Promise<CatalogSong[]>>();

/** What the Apple Music catalogue has under these names. */
function search(term: string): Promise<CatalogSong[]> {
  const known = asked.get(term);
  if (known) return known;
  const answer = fetch(
    `https://itunes.apple.com/search?entity=song&limit=10&term=${encodeURIComponent(term)}`,
    { method: 'GET', connectTimeout: 5000 },
  ).then(async (res) => {
    if (!res.ok) throw new Error(`the catalogue answered ${res.status}`);
    return ((await res.json()) as { results: CatalogSong[] }).results;
  });
  asked.set(term, answer);
  answer.catch(() => asked.delete(term));
  return answer;
}

/** A cover from the Apple Music catalogue for a track uploaded without one, or null. */
export async function findMissingArtwork(track: Track): Promise<string | null> {
  if (track.artwork_url || useAppStatusStore.getState().offlineBypass) return null;
  const { artist, title } = getSong(track);
  const names = {
    title,
    artist: artist ?? getArtistDisplay(track).primary,
    seconds: track.duration / 1000,
  };
  try {
    const cover = coverOf(names, await search(`${names.artist} ${title}`));
    // Whoever uploaded the song may have nothing to do with it, and then nothing is found.
    if (cover || isArtistKnown(track)) return cover;
    return coverOf({ ...names, artist: undefined }, await search(title));
  } catch {
    return null;
  }
}
