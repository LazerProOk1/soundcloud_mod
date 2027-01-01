import type { Track } from '../stores/player';
import { lettersOf } from './plain-text.ts';

export const isPlaylistUrn = (urn: string) => /^soundcloud:playlists:\d+$/.test(urn);

/** Until SoundCloud has made a playlist, the server lists it under a number of its own. */
export const isBeingMade = (urn: string) => urn.startsWith('new:');

/** A playlist may hold one song twice: its places are told apart by their number. */
export interface Place {
  id: string;
  track: Track;
}

/** An id for each place of a list: the URN and the number of the copy. */
export const numbered = (urns: readonly string[]): string[] => {
  const seen = new Map<string, number>();
  return urns.map((urn) => {
    const n = seen.get(urn) ?? 0;
    seen.set(urn, n + 1);
    return `${urn}#${n}`;
  });
};

export function placesOf(tracks: Track[]): Place[] {
  const ids = numbered(tracks.map((track) => track.urn));
  return tracks.map((track, i) => ({ id: ids[i], track }));
}

/**
 * The list to write: the listener's own order (`mine`, made from `base`) laid over what SoundCloud
 * holds now. A song that `base` did not show (hidden in this country, added from another device)
 * stays after the same neighbour, one that is gone there does not come back.
 */
export function mergeOrder(
  base: readonly string[],
  mine: readonly string[],
  theirs: readonly string[],
): string[] {
  const shown = new Set(numbered(base));
  const current = numbered(theirs);
  const alive = new Set(current);
  const out = numbered(mine).filter((id) => alive.has(id) || !shown.has(id));
  const placed = new Set(out);
  current.forEach((id, i) => {
    if (shown.has(id) || placed.has(id)) return;
    let before = i - 1;
    while (before >= 0 && !placed.has(current[before])) before--;
    out.splice(before < 0 ? 0 : out.indexOf(current[before]) + 1, 0, id);
    placed.add(id);
  });
  return out.map((id) => id.slice(0, id.lastIndexOf('#')));
}

export type PlaylistOrder = 'title' | 'artist' | 'shortest' | 'newest' | 'reverse' | 'shuffle';

export function reorder(
  places: Place[],
  order: PlaylistOrder,
  artistOf: (track: Track) => string,
  random = Math.random,
): Place[] {
  const out = [...places];
  const byText = (text: (track: Track) => string) =>
    out.sort((a, b) => text(a.track).localeCompare(text(b.track), undefined, { numeric: true }));
  switch (order) {
    case 'title':
      return byText((track) => track.title);
    case 'artist':
      return byText(artistOf);
    case 'shortest':
      return out.sort((a, b) => a.track.duration - b.track.duration);
    case 'newest':
      return out.sort(
        (a, b) => Date.parse(b.track.created_at ?? '0') - Date.parse(a.track.created_at ?? '0'),
      );
    case 'reverse':
      return out.reverse();
    case 'shuffle':
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
  }
}

/** Later copies of a song: the same upload, or the same title and artist of the same length. */
export function copiesIn(places: Place[], artistOf: (track: Track) => string): Set<string> {
  const urns = new Set<string>();
  const lengths = new Map<string, number[]>();
  const copies = new Set<string>();
  for (const { id, track } of places) {
    const key = `${lettersOf(track.title)}|${lettersOf(artistOf(track))}`;
    const same = lengths.get(key) ?? [];
    if (urns.has(track.urn) || same.some((ms) => Math.abs(ms - track.duration) <= 3000)) {
      copies.add(id);
      continue;
    }
    urns.add(track.urn);
    lengths.set(key, [...same, track.duration]);
  }
  return copies;
}

/** Moves the picked places together, in their order, to where `to` stands now. */
export function movePlaces(places: Place[], picked: ReadonlySet<string>, to: number): Place[] {
  const moving = places.filter((p) => picked.has(p.id));
  const first = places.findIndex((p) => picked.has(p.id));
  // Moving down, they land after the place under the pointer, as it steps aside.
  const at = places.slice(0, to > first ? to + 1 : to).filter((p) => !picked.has(p.id)).length;
  const rest = places.filter((p) => !picked.has(p.id));
  return [...rest.slice(0, at), ...moving, ...rest.slice(at)];
}

/** What a listener can change in an own playlist. */
export interface PlaylistDraft {
  title: string;
  description: string;
  sharing: 'public' | 'private';
  /** A new cover as a data URL; null keeps the one SoundCloud has. */
  cover: string | null;
  places: Place[];
}

export interface PlaylistChanges {
  added: number;
  removed: number;
  moved: boolean;
  /** The fields that differ. */
  fields: ('title' | 'description' | 'sharing' | 'cover')[];
}

export function changesOf(from: PlaylistDraft, to: PlaylistDraft): PlaylistChanges | null {
  const before = new Set(from.places.map((p) => p.id));
  const after = new Set(to.places.map((p) => p.id));
  const kept = from.places.filter((p) => after.has(p.id));
  const keptNow = to.places.filter((p) => before.has(p.id));
  const changes: PlaylistChanges = {
    added: to.places.length - keptNow.length,
    removed: from.places.length - kept.length,
    // New songs wait at the end until they are dragged up: that is an order too.
    moved:
      kept.some((p, i) => p.id !== keptNow[i].id) ||
      to.places.slice(0, keptNow.length).some((p) => !before.has(p.id)),
    fields: (['title', 'description', 'sharing', 'cover'] as const).filter(
      (field) => from[field] !== to[field],
    ),
  };
  const none = !changes.added && !changes.removed && !changes.moved && !changes.fields.length;
  return none ? null : changes;
}

/** Puts a song at the end, under a place id that no other copy of it has. */
export function withTrack(places: Place[], track: Track): Place[] {
  let n = 0;
  while (places.some((p) => p.id === `${track.urn}#${n}`)) n++;
  return [...places, { id: `${track.urn}#${n}`, track }];
}
