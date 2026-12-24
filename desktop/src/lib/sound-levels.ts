/** The loudness of a few bands for the small marks that show what plays: one listener for them all. */
import { subscribeAudioFft } from './audio-fft';
import { type Levels, quietLevels, stepLevels } from './sound-bands';

/** Capsules of one mark. */
export const MARK_BARS = 4;

const marks = new Set<HTMLElement>();
let levels: Levels = quietLevels(MARK_BARS);
let stop: (() => void) | null = null;

/** Moves the children of `mark` with the music until the returned function is called. */
export function followSound(mark: HTMLElement): () => void {
  marks.add(mark);
  stop ??= subscribeAudioFft((bins) => {
    levels = stepLevels(levels, bins);
    for (const el of marks) {
      el.dataset.heard = '';
      for (let i = 0; i < el.children.length; i++)
        (el.children[i] as HTMLElement).style.transform = `scaleY(${levels.now[i].toFixed(3)})`;
    }
  });
  return () => {
    marks.delete(mark);
    delete mark.dataset.heard;
    for (const bar of mark.children) (bar as HTMLElement).style.transform = '';
    if (marks.size) return;
    stop?.();
    stop = null;
    levels = quietLevels(MARK_BARS);
  };
}
