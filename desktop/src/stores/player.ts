import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { StreamFormat } from '../lib/stream-format';
import { quietStorage } from '../lib/tauri-storage';
import type { TrackVideo } from '../lib/video-pick';

export interface EnrichmentArtist {
  id: string;
  name: string;
  avatar_url?: string;
  sc_user_id?: string;
  source: string;
  confidence: number;
  verified: boolean;
}

export interface EnrichmentParticipant {
  artist: EnrichmentArtist;
  role: string;
  confidence: number;
}

export interface EnrichmentAlbum {
  id: string;
  title: string;
  year?: number;
  cover_url?: string;
  type: string;
  primary_artist?: EnrichmentArtist;
}

export type TrackAvailability = 'indexed' | 'wanted' | 'not_found';

export interface TrackEnrichment {
  state: string;
  source?: string;
  confidence?: number;
  upload_kind: string;
  availability?: TrackAvailability;
  primary_artist?: EnrichmentArtist;
  participants?: EnrichmentParticipant[];
  album?: EnrichmentAlbum;
  release_year?: number;
  release_date?: string;
  release_source?: string;
  isrc?: string;
}

export interface Track {
  id: number;
  urn: string;
  title: string;
  duration: number;
  artwork_url: string | null;
  permalink_url?: string;
  waveform_url?: string;
  genre?: string;
  tag_list?: string;
  description?: string;
  created_at?: string;
  comment_count?: number;
  playback_count?: number;
  likes_count?: number;
  favoritings_count?: number;
  reposts_count?: number;
  user_favorite?: boolean;
  access?: 'playable' | 'preview' | 'blocked';
  sharing?: 'public' | 'private';
  publisher_metadata?: {
    artist?: string | null;
    album_title?: string | null;
    upc_or_ean?: string | null;
    isrc?: string | null;
    explicit?: boolean;
    contains_music?: boolean;
  } | null;
  user: {
    id: number;
    urn: string;
    username: string;
    avatar_url: string;
    permalink_url: string;
  };
  enrichment?: TrackEnrichment;
  videos?: TrackVideo[];
}

type RepeatMode = 'off' | 'one' | 'all';

export const PLAYBACK_RATE_MIN = 0.5;
export const PLAYBACK_RATE_MAX = 2.0;
export const PLAYBACK_RATE_STEP = 0.05;
export const PLAYBACK_RATE_DEFAULT = 1.0;

export const PITCH_SEMITONES_MIN = -12;
export const PITCH_SEMITONES_MAX = 12;
export const PITCH_SEMITONES_STEP = 0.5;

export type PitchControlMode = 'auto' | 'manual';

export function clampPlaybackRate(rate: number): number {
  if (!Number.isFinite(rate)) return PLAYBACK_RATE_DEFAULT;
  return Math.round(Math.max(PLAYBACK_RATE_MIN, Math.min(PLAYBACK_RATE_MAX, rate)) * 100) / 100;
}

export function clampPitchSemitones(semi: number): number {
  if (!Number.isFinite(semi)) return 0;
  return Math.round(Math.max(PITCH_SEMITONES_MIN, Math.min(PITCH_SEMITONES_MAX, semi)) * 2) / 2;
}

/** Pitch the player should treat as effective:
 *  - in 'auto' mode it's the semitone equivalent of the playback rate (rate ↔ pitch coupled)
 *  - in 'manual' mode it's the user-driven slider value
 */
export function getEffectivePitchSemitones(
  rate: number,
  mode: PitchControlMode,
  manual: number,
): number {
  if (mode === 'auto') {
    const safe = Math.max(0.01, rate);
    return clampPitchSemitones((Math.log(safe) / Math.log(2)) * 12);
  }
  return clampPitchSemitones(manual);
}

function shuffleArray<T>(arr: T[]): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

/** The place of a song in a list, of the very copy that was clicked where it can be told. */
function placeOf(list: Track[], track: Track, at = -1): number {
  if (list[at] === track) return at;
  const same = list.indexOf(track);
  return same >= 0 ? same : list.findIndex((t) => t.urn === track.urn);
}

interface PlayerState {
  currentTrack: Track | null;
  queue: Track[];
  originalQueue: Track[] | null;
  queueIndex: number;
  /** The queue is My Wave. Its order is its own, so shuffling waits for the next list. */
  wave: boolean;
  /** Counts how often the queue went on to its next row. A row that was picked does not count. */
  steps: number;
  isPlaying: boolean;
  volume: number;
  volumeBeforeMute: number;
  shuffle: boolean;
  repeat: RepeatMode;
  /** Download progress 0-1 when loading from API, null when not downloading */
  downloadProgress: number | null;
  /** True while fetching/decoding audio for the active track */
  isBuffering: boolean;
  /** The format of the file that plays; null until it is known. */
  stream: StreamFormat | null;

  /** `at`: the row that was clicked, for a list where one song stands twice. */
  play: (track: Track, queue?: Track[], at?: number) => void;
  playWave: (track: Track, queue: Track[]) => void;
  playFromQueue: (index: number) => void;
  pause: () => void;
  resume: () => void;
  togglePlay: () => void;
  next: () => void;
  prev: () => void;
  setVolume: (v: number) => void;
  playbackRate: number;
  setPlaybackRate: (rate: number) => void;
  resetPlaybackRate: () => void;
  pitchSemitones: number;
  pitchControlMode: PitchControlMode;
  setPitchSemitones: (value: number) => void;
  resetPitchSemitones: () => void;
  setPitchControlMode: (mode: PitchControlMode) => void;
  setQueue: (queue: Track[]) => void;
  addToQueue: (tracks: Track[]) => void;
  addToQueueNext: (tracks: Track[]) => void;
  removeFromQueue: (index: number) => void;
  moveInQueue: (from: number, to: number) => void;
  clearQueue: () => void;
  clearUpcoming: () => void;
  toggleShuffle: () => void;
  toggleRepeat: () => void;
  setCurrentTrackAccess: (access: Track['access']) => void;
  replaceTrackMetadata: (track: Track) => void;
  setStream: (stream: StreamFormat | null) => void;
  setBuffering: (v: boolean) => void;
}

/** Gives a row that repeats an object one of its own: copies of a song are told apart by it. */
function ownRows(tracks: Track[], queue: Track[] = []): Track[] {
  const seen = new Set(queue);
  return tracks.map((track) => {
    const row = seen.has(track) ? { ...track } : track;
    seen.add(row);
    return row;
  });
}

/** Where the song of a queue row stands in `list`, -1 = nowhere. It can be in both twice. */
function sameCopy(list: Track[], queue: Track[], index: number): number {
  const track = queue[index];
  if (!track) return -1;
  const shared = list.includes(track);
  // Lists read from disk share no objects: of such copies the second here is the second there.
  const alike = (t: Track, other: Track[]) =>
    shared ? t === track : t.urn === track.urn && !other.includes(t);
  let before = queue.slice(0, index).filter((t) => alike(t, list)).length;
  return list.findIndex((t) => alike(t, queue) && before-- === 0);
}

export const usePlayerStore = create<PlayerState>()(
  persist(
    (set, get) => ({
      currentTrack: null,
      queue: [],
      originalQueue: null,
      queueIndex: -1,
      wave: false,
      steps: 0,
      isPlaying: false,
      volume: 50,
      volumeBeforeMute: 50,
      shuffle: false,
      repeat: 'off',
      downloadProgress: null,
      isBuffering: false,
      stream: null,
      playbackRate: PLAYBACK_RATE_DEFAULT,
      pitchSemitones: 0,
      pitchControlMode: 'auto',

      play: (track, queue, at) => {
        if (queue) {
          const { shuffle } = get();
          const realIdx = Math.max(0, placeOf(queue, track, at));

          if (shuffle) {
            const original = ownRows(queue);
            const row = original[realIdx] ?? track;
            const rest = original.filter((t) => t !== row);
            shuffleArray(rest);
            set({
              currentTrack: track,
              queue: [row, ...rest],
              queueIndex: 0,
              isPlaying: true,
              originalQueue: original,
              wave: false,
            });
          } else {
            set({
              currentTrack: track,
              queue,
              queueIndex: realIdx,
              isPlaying: true,
              originalQueue: null,
              wave: false,
            });
          }
        } else {
          const { queue: currentQueue, originalQueue } = get();
          const [row] = ownRows([track], currentQueue);
          set({
            currentTrack: track,
            queue: [...currentQueue, row],
            queueIndex: currentQueue.length,
            isPlaying: true,
            originalQueue: originalQueue && [...originalQueue, row],
          });
        }
      },

      playWave: (track, queue) =>
        set({
          currentTrack: track,
          queue,
          queueIndex: Math.max(0, placeOf(queue, track)),
          isPlaying: true,
          originalQueue: null,
          wave: true,
        }),

      playFromQueue: (index) => {
        const { queue } = get();
        if (index < 0 || index >= queue.length) return;
        set({
          currentTrack: queue[index],
          queueIndex: index,
          isPlaying: true,
        });
      },

      pause: () => set({ isPlaying: false }),
      resume: () => set({ isPlaying: true }),

      togglePlay: () => {
        const { isPlaying, currentTrack } = get();
        if (currentTrack) set({ isPlaying: !isPlaying });
      },

      next: () => {
        const { queue, queueIndex, repeat, steps } = get();
        if (queue.length === 0) return;

        let nextIdx = queueIndex + 1;

        if (nextIdx >= queue.length) {
          if (repeat === 'all') nextIdx = 0;
          else {
            set({ isPlaying: false });
            return;
          }
        }

        set({
          currentTrack: queue[nextIdx],
          queueIndex: nextIdx,
          steps: steps + 1,
          isPlaying: true,
        });
      },

      prev: () => {
        const { queue, queueIndex } = get();
        const prevIdx = Math.max(0, queueIndex - 1);
        const track = queue[prevIdx];
        if (!track) return;
        set({
          currentTrack: track,
          queueIndex: prevIdx,
          isPlaying: true,
        });
      },

      setVolume: (v) => {
        const clamped = Math.round(Math.max(0, Math.min(200, v)));
        const prev = get().volume;
        set({
          volume: clamped,
          ...(clamped === 0 && prev > 0 ? { volumeBeforeMute: prev } : {}),
        });
      },

      setPlaybackRate: (rate) => set({ playbackRate: clampPlaybackRate(rate) }),
      resetPlaybackRate: () => set({ playbackRate: PLAYBACK_RATE_DEFAULT }),
      setPitchSemitones: (value) => set({ pitchSemitones: clampPitchSemitones(value) }),
      resetPitchSemitones: () => set({ pitchSemitones: 0 }),
      setPitchControlMode: (mode) => set({ pitchControlMode: mode }),

      setQueue: (queue) =>
        set((s) => {
          const idx = s.currentTrack ? queue.findIndex((t) => t.urn === s.currentTrack!.urn) : -1;
          if (s.shuffle && idx >= 0) {
            // Shuffle everything after current track
            const after = [...queue.slice(0, idx), ...queue.slice(idx + 1)];
            shuffleArray(after);
            return {
              queue: [queue[idx], ...after],
              queueIndex: 0,
              originalQueue: [...queue],
            };
          }
          return {
            queue,
            queueIndex: idx >= 0 ? idx : s.queueIndex,
            originalQueue: s.shuffle ? [...queue] : null,
          };
        }),

      addToQueue: (tracks) =>
        set((s) => {
          const rows = ownRows(tracks, s.queue);
          if (s.shuffle && !s.wave && s.queueIndex >= 0) {
            // Insert new tracks at random positions after current index
            const queue = [...s.queue];
            for (const track of rows) {
              const pos =
                s.queueIndex + 1 + Math.floor(Math.random() * (queue.length - s.queueIndex));
              queue.splice(pos, 0, track);
            }
            return {
              queue,
              originalQueue: s.originalQueue ? [...s.originalQueue, ...rows] : null,
            };
          }
          return {
            queue: [...s.queue, ...rows],
            originalQueue: s.originalQueue ? [...s.originalQueue, ...rows] : null,
          };
        }),

      addToQueueNext: (tracks) =>
        set((s) => {
          const rows = ownRows(tracks, s.queue);
          const queue = [...s.queue];
          const insertIndex = s.queueIndex >= 0 ? s.queueIndex + 1 : 0;
          queue.splice(insertIndex, 0, ...rows);
          return {
            queue,
            originalQueue: s.originalQueue ? [...s.originalQueue, ...rows] : null,
          };
        }),

      removeFromQueue: (index) =>
        set((s) => {
          const queue = s.queue.filter((_, i) => i !== index);
          // Without the playing track the queue goes on from the one after it, not past that.
          const queueIndex = index <= s.queueIndex ? s.queueIndex - 1 : s.queueIndex;
          const gone = s.originalQueue ? sameCopy(s.originalQueue, s.queue, index) : -1;
          const originalQueue = s.originalQueue?.filter((_, i) => i !== gone) ?? null;
          return { queue, queueIndex, originalQueue };
        }),

      moveInQueue: (from, to) =>
        set((s) => {
          // The queue can get shorter while a row is dragged.
          if (!s.queue[from] || !s.queue[to]) return s;
          const queue = [...s.queue];
          const [item] = queue.splice(from, 1);
          queue.splice(to, 0, item);
          let queueIndex = s.queueIndex;
          if (s.queueIndex === from) queueIndex = to;
          else if (from < s.queueIndex && to >= s.queueIndex) queueIndex--;
          else if (from > s.queueIndex && to <= s.queueIndex) queueIndex++;
          return { queue, queueIndex };
        }),

      clearQueue: () => set({ queue: [], queueIndex: -1, originalQueue: null }),

      clearUpcoming: () =>
        set((s) => {
          if (s.queueIndex < 0 || s.queue.length === 0) {
            return { queue: [], queueIndex: -1, originalQueue: null };
          }
          const kept = s.queue.slice(0, s.queueIndex + 1);
          // Only the played prefix survives, in the order it was heard. Filtering by
          // URN could bring back another occurrence or move played songs into Up Next.
          return { queue: kept, originalQueue: s.shuffle && !s.wave ? kept : null };
        }),

      toggleShuffle: () => {
        const { shuffle, queue, queueIndex, currentTrack, wave } = get();
        if (wave) set({ shuffle: !shuffle });
        else if (!shuffle) {
          // ON: save original order, shuffle everything after current track
          const original = ownRows(queue);
          const after = original.slice(queueIndex + 1);
          shuffleArray(after);
          set({
            shuffle: true,
            originalQueue: original,
            queue: [...original.slice(0, queueIndex + 1), ...after],
          });
        } else {
          // OFF: restore original order
          const { originalQueue } = get();
          if (originalQueue && currentTrack) {
            set({
              shuffle: false,
              queue: originalQueue,
              // By its row: looked for by the song, the first copy would be found.
              queueIndex: sameCopy(originalQueue, queue, queueIndex),
              originalQueue: null,
            });
          } else {
            set({ shuffle: false, originalQueue: null });
          }
        }
      },

      toggleRepeat: () =>
        set((s) => ({
          repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off',
        })),

      setCurrentTrackAccess: (access) =>
        set((s) => (s.currentTrack ? { currentTrack: { ...s.currentTrack, access } } : {})),

      replaceTrackMetadata: (track) =>
        set((s) => {
          // Short-circuit: if no queue member matches, avoid creating new array references
          // which would trigger cascading re-renders of all queue consumers.
          const queueHasTrack = s.queue.some((t) => t.urn === track.urn);
          const origHasTrack = s.originalQueue?.some((t) => t.urn === track.urn) ?? false;
          const currentMatches = s.currentTrack?.urn === track.urn;

          if (!queueHasTrack && !origHasTrack && !currentMatches) return s;

          // A row is the same object in both lists and has to stay so: see `sameCopy`.
          const merged = new Map<Track, Track>();
          const mergeTrack = (item: Track) => {
            if (item.urn !== track.urn) return item;
            const row = merged.get(item) ?? { ...item, ...track };
            merged.set(item, row);
            return row;
          };

          return {
            currentTrack: currentMatches ? { ...s.currentTrack!, ...track } : s.currentTrack,
            queue: queueHasTrack ? s.queue.map(mergeTrack) : s.queue,
            originalQueue: origHasTrack ? s.originalQueue!.map(mergeTrack) : s.originalQueue,
          };
        }),

      setStream: (stream) => set({ stream }),

      setBuffering: (isBuffering) =>
        set((state) => (state.isBuffering === isBuffering ? state : { isBuffering })),
    }),
    {
      name: 'sc-player',
      storage: quietStorage(),
      version: 3,
      partialize: (state) => ({
        volume: state.volume,
        volumeBeforeMute: state.volumeBeforeMute,
        currentTrack: state.currentTrack,
        queue: state.queue,
        originalQueue: state.originalQueue,
        queueIndex: state.queueIndex,
        wave: state.wave,
        shuffle: state.shuffle,
        repeat: state.repeat,
        playbackRate: state.playbackRate,
        pitchSemitones: state.pitchSemitones,
        pitchControlMode: state.pitchControlMode,
      }),
    },
  ),
);
