import { useEffect, useMemo } from 'react';
import { useArtworkColor } from '../../hooks/useArtworkColor';
import { type CoverLight, coverLight } from '../../lib/cover-light';
import { setTrackLight } from '../../lib/scene';

/** Reads the light of the playing cover and gives it to everything that paints with it. */
export function useTrackLight(artwork: string | null): CoverLight {
  const colors = useArtworkColor(artwork);
  const light = useMemo(() => coverLight(colors), [colors]);
  // While the colours of a new cover are still being read, the old light stays.
  useEffect(() => {
    if (colors || !artwork) setTrackLight(light);
  }, [colors, artwork, light]);
  return light;
}
