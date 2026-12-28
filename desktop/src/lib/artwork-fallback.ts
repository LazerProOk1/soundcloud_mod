import { fetch } from '@tauri-apps/plugin-http';
import { useAppStatusStore } from '../stores/app-status';
import { useFoundCoversStore } from '../stores/found-covers';
import type { Track } from '../stores/player';
import { type CatalogSong, coverOf } from './cover-pick';
import { createPace } from './pace';
import { getArtistDisplay, getSong, isArtistKnown } from './track-display';

/** The catalogue answers some twenty questions a minute and refuses the rest. */
const pace = createPace(18, 60_000);
/** Questions a minute kept for the song that plays: the covers of a long list do not hold it up. */
const KEPT_FOR_PLAYING = 6;

const asked = new Map<string, Promise<CatalogSong[]>>();

/** What the Apple Music catalogue has under these names. */
async function search(term: string, spare: number): Promise<CatalogSong[]> {
  for (;;) {
    // Someone else may have asked the same while this one waited.
    const known = asked.get(term);
    if (known) return known;
    const ms = pace.wait(Date.now(), spare);
    if (ms === 0) break;
    await new Promise((resolve) => setTimeout(resolve, ms));
  }
  pace.note(Date.now());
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
 * the catalogue could not be asked. One that is only `listed` lets the song that plays go first.
 */
export async function findMissingArtwork(
  track: Track,
  listed = false,
): Promise<string | null | undefined> {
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
  const spare = listed ? KEPT_FOR_PLAYING : 0;
  try {
    let cover = coverOf(names, await search(`${names.artist} ${title}`, spare));
    // Whoever uploaded the song may have nothing to do with it, and then nothing is found.
    if (!cover && !isArtistKnown(track))
      cover = coverOf({ ...names, artist: undefined }, await search(title, spare));
    keep(track.urn, cover);
    return cover;
  } catch {
    return undefined;
  }
}
