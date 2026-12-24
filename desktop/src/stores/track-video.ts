import { create } from 'zustand';

interface TrackVideoState {
  /** Kinds that would not play, by track: the next kind is tried instead. */
  failed: Record<string, readonly string[]>;
  /** A video should be seen, and has no picture yet. */
  loading: boolean;
}

export const useTrackVideoStore = create<TrackVideoState>(() => ({ failed: {}, loading: false }));

export function videoFailed(urn: string, kind: string) {
  useTrackVideoStore.setState((s) => ({
    failed: { ...s.failed, [urn]: [...(s.failed[urn] ?? []), kind] },
  }));
}

/** Another try, after the user turned video on again or chose another file. */
export function forgetVideoFails(urn: string) {
  useTrackVideoStore.setState((s) => {
    const { [urn]: _, ...failed } = s.failed;
    return { failed };
  });
}
