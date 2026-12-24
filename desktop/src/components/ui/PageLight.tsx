import React, { useEffect, useMemo, useRef } from 'react';
import { useArtworkColor } from '../../hooks/useArtworkColor';
import { coverLight, coverVars } from '../../lib/cover-light';
import { setPageLight } from '../../lib/scene';

/**
 * The light of a page's own cover: the whole window takes it while the page is open. Drawn here, on
 * the top of the page, only where the window has no light of its own (the plain style, a wallpaper).
 */
export const PageLight = React.memo(function PageLight({ cover }: { cover?: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const colors = useArtworkColor(cover ?? null);
  const light = useMemo(() => coverLight(colors), [colors]);

  useEffect(() => {
    const box = ref.current?.parentElement?.getBoundingClientRect();
    if (!colors || !box) return;
    setPageLight(light, { x: box.left + Math.min(180, box.width * 0.2), y: box.top + 170 });
    return () => setPageLight(null);
  }, [colors, light]);

  return <div ref={ref} aria-hidden="true" className="page-light" style={coverVars(light)} />;
});
