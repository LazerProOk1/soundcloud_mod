import { create } from 'zustand';
import type { PlaylistDraft } from '../lib/playlist-list';

interface Editing {
  /** What SoundCloud has; null until the page has it. */
  from: PlaylistDraft | null;
  now: PlaylistDraft | null;
  /** Every song is in. Until then the words and the cover can be changed, the songs cannot. */
  songs: boolean;
  /** Steps back; `by` names the field that was typed in, so a word is one step. */
  past: { draft: PlaylistDraft; by?: string }[];
}

interface State {
  /** Playlists being edited. A draft stays while the listener looks at other pages. */
  open: Record<string, Editing>;
  edit: (urn: string) => void;
  start: (urn: string, from: PlaylistDraft, songs: boolean) => void;
  change: (urn: string, patch: Partial<PlaylistDraft>, by?: string) => void;
  undo: (urn: string) => void;
  /** A part of the draft has reached SoundCloud. */
  settle: (urn: string, part: Partial<PlaylistDraft>) => void;
  close: (urn: string) => void;
}

const MAX_STEPS = 60;

export const usePlaylistDraftStore = create<State>()((set) => {
  const update = (urn: string, fn: (it: Editing) => Partial<Editing> | null) =>
    set(({ open }) => {
      const patch = open[urn] && fn(open[urn]);
      return patch ? { open: { ...open, [urn]: { ...open[urn], ...patch } } } : {};
    });
  return {
    open: {},
    edit: (urn) =>
      set(({ open }) =>
        open[urn]
          ? {}
          : { open: { ...open, [urn]: { from: null, now: null, songs: false, past: [] } } },
      ),
    start: (urn, loaded, songs) =>
      update(urn, ({ from, now, songs: had, past }) => {
        if (had) return null;
        if (!from || !now || from === now) return { from: loaded, now: loaded, songs };
        if (!songs) return null;
        const withSongs = (draft: PlaylistDraft) => ({ ...draft, places: loaded.places });
        return {
          from: withSongs(from),
          now: withSongs(now),
          songs,
          past: past.map((step) => ({ ...step, draft: withSongs(step.draft) })),
        };
      }),
    change: (urn, patch, by) =>
      update(urn, ({ now, past }) => {
        if (!now) return null;
        const typing = !!by && past.length > 0 && past[past.length - 1].by === by;
        return {
          now: { ...now, ...patch },
          past: typing ? past : [...past.slice(1 - MAX_STEPS), { draft: now, by }],
        };
      }),
    undo: (urn) =>
      update(urn, ({ past }) =>
        past.length ? { now: past[past.length - 1].draft, past: past.slice(0, -1) } : null,
      ),
    settle: (urn, part) =>
      update(urn, ({ from, now }) =>
        from && now
          ? {
              from: { ...from, ...part },
              now: part.cover === null ? { ...now, cover: null } : now,
              past: [],
            }
          : null,
      ),
    close: (urn) =>
      set(({ open }) => {
        const { [urn]: _, ...rest } = open;
        return { open: rest };
      }),
  };
});
