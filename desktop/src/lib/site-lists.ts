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
import { type SiteEntry, type TakenBack, withoutTakenBack } from './own-list';
import { isBeingMade } from './playlist-list';

/** The lists of the listener that everybody sees on an open profile. */
export type SiteList = 'likes' | 'playlists' | 'liked-playlists' | 'followings';

const takenBackOf = (list: SiteList) => `${list}-taken-back`;
const onlySiteOf = (list: SiteList) => `${list}-only-site`;
const REACHED = 'likes-reached';

/** Every change of a playlist re-reads the lists around it: the site need not hear of each one. */
const REST_MS = 60_000;
const lastRead = new Map<string, { at: number; entries: Promise<SiteEntry<never>[]> }>();

function askSite<T>(list: SiteList, userUrn: string): Promise<SiteEntry<T>[]> {
  const key = `${list} ${userUrn}`;
  const last = lastRead.get(key);
  if (last && list !== 'likes' && Date.now() - last.at < REST_MS) return last.entries;
  const entries = invoke<SiteEntry<never>[]>('site_list', { userUrn, list });
  lastRead.set(key, { at: Date.now(), entries });
  entries.catch(() => lastRead.delete(key));
  return entries;
}

/**
 * A list of the listener read from SoundCloud itself, past the server, which hears of changes late.
 * Needs no sign-in, but the site has to open on this computer. Private playlists are not there.
 */
export async function readSiteList<T extends { urn: string }>(
  list: SiteList,
  ownerUrn: string,
): Promise<T[]> {
  if (useAppStatusStore.getState().offlineBypass) throw new Error('Offline mode');
  const entries = await askSite<T>(list, ownerUrn);
  if (ownerUrn !== useAuthStore.getState().ownerUrn) throw new Error('Another account');
  if (list === 'likes') await noteReached(entries.map(({ item }) => item.urn));
  const name = takenBackOf(list);
  const { items } = withoutTakenBack(entries, await getOfflineList<TakenBack>(name));
  void changeList<TakenBack>(name, (now) => withoutTakenBack(entries, now).left);
  return items;
}

/**
 * The urns of all songs of an open playlist, read past the server. Fails for a private one, and where
 * the site does not open.
 */
export async function readSitePlaylist(playlistUrn: string): Promise<string[]> {
  if (useAppStatusStore.getState().offlineBypass) throw new Error('Offline mode');
  return invoke<string[]>('site_playlist', { playlistUrn });
}

/** Until SoundCloud hears of a removal, its page still has the item: it must not come back. */
export function noteTakenBack(list: SiteList, urn: string, takenBack: boolean, address?: string) {
  void changeList<TakenBack>(takenBackOf(list), (now) => [
    ...now.filter((it) => it.urn !== urn),
    ...(takenBack ? [{ urn, at: Date.now(), address }] : []),
  ]);
}

export const likesTakenBack = () => getOfflineList<TakenBack>(takenBackOf('likes'));

/** Songs whose like SoundCloud has got at some time, wherever it was put. */
export const likesReached = () => getOfflineList<string>(REACHED);

export const noteReached = (urns: string[], reached = true) =>
  changeList<string>(REACHED, (now) => {
    const all = new Set(now);
    for (const urn of urns) reached ? all.add(urn) : all.delete(urn);
    return [...all];
  });

/** Where the device keeps a list of the listener. */
export interface KeptCopy<T> {
  read: () => Promise<{ items: T[]; onlySite: string[] }>;
  write: (items: T[], onlySite: string[]) => void;
}

const keptCopy = <T extends { urn: string }>(
  list: SiteList,
  readItems: () => Promise<T[]>,
  writeItems: (items: T[]) => unknown,
): KeptCopy<T> => ({
  read: async () => {
    const [items, onlySite, takenBack] = await Promise.all([
      readItems(),
      getOfflineList<string>(onlySiteOf(list)),
      getOfflineList<TakenBack>(takenBackOf(list)),
    ]);
    const gone = new Set(takenBack.map((it) => it.urn));
    return { items: items.filter((item) => !gone.has(item.urn)), onlySite };
  },
  write: (items, onlySite) => {
    // The number of a playlist that is still being made is gone as soon as it has a real one.
    void writeItems(items.filter((item) => !isBeingMade(item.urn)));
    void rememberList(onlySiteOf(list), onlySite);
  },
});

export const keptLikes = keptCopy<Track>('likes', getOfflineLikedTracks, rememberLikedTracks);

export const keptList = <T extends { urn: string }>(list: SiteList) =>
  keptCopy<T>(
    list,
    () => getOfflineList<T>(list),
    (items) => rememberList(list, items),
  );
