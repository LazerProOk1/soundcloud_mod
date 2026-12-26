import { useAppStatusStore } from '../stores/app-status';
import { useAuthStore } from '../stores/auth';
import type { Track } from '../stores/player';
import { trackedInvoke as invoke } from './diagnostics';
import {
  changeList,
  getOfflineLikedTracks,
  getOfflineList,
  rememberLikedTracks,
  rememberList,
} from './offline-index';
import { type SiteLike, type TakenBack, withoutTakenBack } from './own-list';

const TAKEN_BACK = 'likes-taken-back';
const ONLY_SITE = 'likes-only-site';

/**
 * The likes of the listener read from SoundCloud itself, past the server, which hears of new ones
 * late. Needs no sign-in, but the site has to open on this computer.
 */
export async function readSiteLikes(ownerUrn: string): Promise<Track[]> {
  if (useAppStatusStore.getState().offlineBypass) throw new Error('Offline mode');
  const likes = await invoke<SiteLike<Track>[]>('site_likes', { userUrn: ownerUrn });
  if (ownerUrn !== useAuthStore.getState().ownerUrn) throw new Error('Another account');
  const { tracks } = withoutTakenBack(likes, await getOfflineList<TakenBack>(TAKEN_BACK));
  void changeList<TakenBack>(TAKEN_BACK, (now) => withoutTakenBack(likes, now).left);
  return tracks;
}

/** Until SoundCloud hears of an unlike, its page still has the song: it must not come back. */
export function noteTakenBack(urn: string, takenBack: boolean) {
  void changeList<TakenBack>(TAKEN_BACK, (now) => [
    ...now.filter((it) => it.urn !== urn),
    ...(takenBack ? [{ urn, at: Date.now() }] : []),
  ]);
}

export async function readKeptLikes() {
  const [tracks, onlySite, takenBack] = await Promise.all([
    getOfflineLikedTracks(),
    getOfflineList<string>(ONLY_SITE),
    getOfflineList<TakenBack>(TAKEN_BACK),
  ]);
  const gone = new Set(takenBack.map((it) => it.urn));
  return { items: tracks.filter((track) => !gone.has(track.urn)), onlySite };
}

export function keepLikes(tracks: Track[], onlySite: string[]) {
  void rememberLikedTracks(tracks);
  void rememberList(ONLY_SITE, onlySite);
}
