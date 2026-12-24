/** Where the sound of a track begins and ends, as the engine measured it. */
export interface TrackEdges {
  musicStartSecs: number;
  musicEndSecs: number;
  fadeOutStartSecs: number;
}

export interface TransitionPlan {
  /** Second of the leaving track at which the next one comes in. */
  at: number;
  /** How long both are heard, in seconds. */
  length: number;
}

/** A song that stops at full volume is cut into by a long overlap: a short one is enough. */
const HARD_END = 2.5;

/**
 * When the next track comes in. `smart` listens to how this one ends: silence at the end is left
 * out, a song that fades away by itself is followed along its own fade, and one that ends on its
 * last beat is only touched at the very end. Without it the overlap is always `secs` long.
 */
export function planTransition(
  duration: number,
  edges: TrackEdges | null,
  secs: number,
  smart: boolean,
): TransitionPlan {
  const plain = { at: Math.max(0, duration - secs), length: secs };
  if (!smart || !edges || edges.musicEndSecs <= 0) return plain;
  const end = Math.min(duration, edges.musicEndSecs);
  const fade = end - Math.min(end, edges.fadeOutStartSecs);
  const length =
    fade < 1 ? Math.min(secs, HARD_END) : Math.min(Math.max(fade, HARD_END), secs * 1.5);
  return { at: Math.max(0, end - length), length };
}

/** Where the next track starts when it opens with silence; 0 for its very beginning. */
export function startOfMusic(edges: TrackEdges | null): number {
  return edges && edges.musicStartSecs > 0.8 ? edges.musicStartSecs - 0.15 : 0;
}
