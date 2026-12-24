import { useEffect } from 'react';
import { subscribeAudioFft } from '../../../lib/audio-fft';
import { setSound, takeStage, toBands } from '../../../lib/scene';

/**
 * Puts a cover on the scene behind the window: the ribbon stands behind it while it is shown and takes
 * its shape from the music. The painter nudges the cover back with the bass (`--bass`, `--sway`).
 */
export function useWaveStage(
  cover: HTMLElement | null,
  active: boolean,
  clear: HTMLElement | null = null,
) {
  useEffect(() => (cover ? takeStage(cover, clear) : undefined), [cover, clear]);

  // Only while the wave plays in sight: the analyser costs the audio engine time.
  useEffect(() => {
    if (!active) return;
    let peak = 1e-3;
    const off = subscribeAudioFft((bins) => {
      let low = 0;
      let all = 0;
      for (let i = 0; i < bins.length; i++) {
        all += bins[i];
        if (i < 6) low += bins[i];
      }
      // Quiet and loud tracks move the ribbon alike: measured against a slowly falling peak.
      peak = Math.max(peak * 0.995, all, 1e-3);
      const average = peak / bins.length;
      setSound(
        all / peak,
        Math.min(1, low / 6 / average / 3),
        toBands(bins).map((v) => Math.min(1, v / average / 3)),
      );
    });
    return () => {
      off();
      setSound(0, 0, []);
    };
  }, [active]);
}
