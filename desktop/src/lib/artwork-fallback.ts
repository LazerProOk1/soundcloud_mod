import { fetch } from '@tauri-apps/plugin-http';
import { useAppStatusStore } from '../stores/app-status';
import { useFoundCoversStore } from '../stores/found-covers';
import type { Track } from '../stores/player';
import { type CatalogSong, coverOf } from './cover-pick';
import { getArtistDisplay, getSong, isArtistKnown } from './track-display';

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

/**
 * A cover from the Apple Music catalogue for a track uploaded without one, or null; undefined when
 * the catalogue could not be asked.
 */
export async function findMissingArtwork(track: Track): Promise<string | null | undefined> {
  if (track.artwork_url) return null;
  const { covers, keep } = useFoundCoversStore.getState();
  const known = covers[track.urn];
  if (known) return known;
  if (useAppStatusStore.getState().offlineBypass) return undefined;
  const { artist, title } = getSong(track);
  const names = {
    title,
    artist: artist ?? getArtistDisplay(track).primary,
    seconds: track.duration / 1000,
  };
  try {
    let cover = coverOf(names, await search(`${names.artist} ${title}`));
    // Whoever uploaded the song may have nothing to do with it, and then nothing is found.
    if (!cover && !isArtistKnown(track))
      cover = coverOf({ ...names, artist: undefined }, await search(title));
    keep(track.urn, cover);
    return cover;
  } catch {
    return undefined;
  }
}
