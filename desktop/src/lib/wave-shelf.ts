import { BaseDirectory, readTextFile, writeTextFile } from '@tauri-apps/plugin-fs';
import type { ClusterData } from '../components/music/cluster/types';
import type { Track } from '../stores/player';

/**
 * The last wave of the listener and of the artists visited lately, on disk. The server takes up to
 * fifteen seconds to gather a new one; until then this one is shown and plays at once.
 */
const PATH = 'waves.json';
const BASE = { baseDir: BaseDirectory.AppData };
const WAVES = 8;
const TRACKS = 40;

export type Shelf = Record<string, { at: number; data: ClusterData }>;

/** Long texts are of no use to a wave and take most of the room. */
const slim = (track: Track): Track => ({ ...track, description: undefined });

export function shelve(shelf: Shelf, key: string, data: ClusterData, at: number): Shelf {
  const tracks = data.allTracks.slice(0, TRACKS).map(slim);
  const kept = new Map(tracks.map((track) => [track.urn, track]));
  const clusters = data.clusters
    .map((cluster) => ({
      ...cluster,
      tracks: cluster.tracks.flatMap((x) => kept.get(x.urn) ?? []),
    }))
    .filter((cluster) => cluster.tracks.length > 0);
  const all: Shelf = { ...shelf, [key]: { at, data: { clusters, allTracks: tracks } } };
  const newest = Object.entries(all).sort((a, b) => b[1].at - a[1].at);
  return Object.fromEntries(newest.slice(0, WAVES));
}

let loaded: Promise<Shelf> | null = null;
const load = () => {
  loaded ??= readTextFile(PATH, BASE)
    .then((text) => JSON.parse(text) as Shelf)
    .catch(() => ({}));
  return loaded;
};

export async function lastWave(key: string): Promise<ClusterData | null> {
  return (await load())[key]?.data ?? null;
}

export async function keepWave(key: string, data: ClusterData): Promise<void> {
  const next = shelve(await load(), key, data, Date.now());
  loaded = Promise.resolve(next);
  await writeTextFile(PATH, JSON.stringify(next), BASE).catch(() => {});
}
