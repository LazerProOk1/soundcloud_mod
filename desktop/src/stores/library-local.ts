import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { type BlockedArtist, withoutArtist } from '../lib/blocked-artists';
import { tauriStorage } from '../lib/tauri-storage';
import type { Track } from './player';

/** Without an owner: kept before accounts were told apart, or before the profile was known. */
export type KeptDislike = Track & { ownerUrn?: string };

/**
 * Library state kept on this device only (the backend has no API for it):
 * the list of disliked tracks, the artists not to play and a custom order for liked tracks.
 */
interface LibraryLocalState {
  disliked: KeptDislike[];
  likesTop: string[];
  likesBottom: string[];
  /** Never played unasked; they stay in the search and on their own pages. */
  blockedArtists: BlockedArtist[];
  rememberDislike: (track: Track, disliked: boolean, ownerUrn: string | null) => void;
  moveLiked: (urn: string, where: 'top' | 'bottom') => void;
  resetLikesOrder: () => void;
  blockArtist: (artist: BlockedArtist) => void;
  unblockArtist: (ids: string[]) => void;
}

const MAX_DISLIKED = 2000;

function slim(track: Track): Track {
  // Keep only what the rows need, so the persisted file stays small.
  const { urn, title, artwork_url, duration, user, permalink_url, publisher_metadata } = track;
  return { urn, title, artwork_url, duration, user, permalink_url, publisher_metadata } as Track;
}

const ownedBy = (track: KeptDislike, ownerUrn: string | null) =>
  !track.ownerUrn || track.ownerUrn === ownerUrn;

/** The kept dislikes of one account. */
export const dislikesOf = (kept: KeptDislike[], ownerUrn: string | null): KeptDislike[] =>
  kept.filter((track) => ownedBy(track, ownerUrn));

export const useLibraryLocalStore = create<LibraryLocalState>()(
  persist(
    (set) => ({
      disliked: [],
      likesTop: [],
      likesBottom: [],
      blockedArtists: [],
      rememberDislike: (track, disliked, ownerUrn) =>
        set((s) => {
          const rest = s.disliked.filter((t) => t.urn !== track.urn || !ownedBy(t, ownerUrn));
          if (!disliked) return { disliked: rest };
          const kept = ownerUrn ? { ...slim(track), ownerUrn } : slim(track);
          return { disliked: [kept, ...rest].slice(0, MAX_DISLIKED) };
        }),
      moveLiked: (urn, where) =>
        set((s) => {
          const top = s.likesTop.filter((u) => u !== urn);
          const bottom = s.likesBottom.filter((u) => u !== urn);
          return where === 'top'
            ? { likesTop: [urn, ...top], likesBottom: bottom }
            : { likesTop: top, likesBottom: [...bottom, urn] };
        }),
      resetLikesOrder: () => set({ likesTop: [], likesBottom: [] }),
      blockArtist: (artist) =>
        set((s) => ({ blockedArtists: [artist, ...withoutArtist(s.blockedArtists, artist.ids)] })),
      unblockArtist: (ids) =>
        set((s) => ({ blockedArtists: withoutArtist(s.blockedArtists, ids) })),
    }),
    {
      name: 'sc-library-local',
      storage: createJSONStorage(() => tauriStorage),
    },
  ),
);

/** Applies the user's "move to top / bottom" order on top of the server order. */
export function orderLikes(tracks: Track[], top: string[], bottom: string[]): Track[] {
  if (top.length === 0 && bottom.length === 0) return tracks;
  const rank = new Map<string, number>();
  top.forEach((u, i) => {
    rank.set(u, i - top.length);
  });
  bottom.forEach((u, i) => {
    rank.set(u, tracks.length + i);
  });
  return tracks
    .map((t, i) => ({ t, r: rank.get(t.urn) ?? i }))
    .sort((a, b) => a.r - b.r)
    .map((x) => x.t);
}
