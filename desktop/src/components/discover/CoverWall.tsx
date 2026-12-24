import React, { useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import type { CatalogAlbum } from '../../lib/discover';
import { art } from '../../lib/formatters';
import './cover-wall.css';

const COLUMNS = 5;
/** Fewer covers than this would show the same ones side by side. */
export const WALL_MIN = 15;
const FAST = 14;

/** A leaning wall of the catalogue's covers that slowly passes by; with `rush` it runs past. */
export const CoverWall = React.memo(function CoverWall({
  albums,
  rush,
  onPoint,
}: {
  albums: CatalogAlbum[];
  rush: boolean;
  onPoint: (cover: string | null) => void;
}) {
  const wall = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const columns = useMemo(() => {
    const out: CatalogAlbum[][] = Array.from({ length: COLUMNS }, () => []);
    for (const [i, album] of albums.slice(0, COLUMNS * 7).entries()) out[i % COLUMNS].push(album);
    return out;
  }, [albums]);

  useEffect(() => {
    const runs = wall.current?.getAnimations({ subtree: true }) ?? [];
    let rate = runs[0]?.playbackRate ?? 1;
    const goal = rush ? FAST : 1;
    if (runs.length === 0 || rate === goal) return;
    let frame = requestAnimationFrame(function step() {
      rate += (goal - rate) * 0.06;
      if (Math.abs(goal - rate) < 0.05) rate = goal;
      for (const run of runs) run.playbackRate = rate;
      if (rate !== goal) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [rush]);

  return (
    // The same albums stand in the shelves below: the wall is only a picture for a screen reader.
    <div ref={wall} className="cover-wall" data-rush={rush || undefined} aria-hidden="true">
      <div className="cover-wall-plane" onPointerLeave={() => onPoint(null)}>
        {columns.map((column, c) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: columns have no identity but their place
          <div key={c} className="cover-wall-column">
            {/* Twice, so the end of the run looks like its start. */}
            {[0, 1].map((copy) =>
              column.map((album) => (
                <button
                  key={`${copy}-${album.id}`}
                  type="button"
                  tabIndex={-1}
                  onPointerEnter={() => onPoint(album.cover_url ?? null)}
                  onClick={() => navigate(`/album/${encodeURIComponent(album.id)}`)}
                >
                  <img src={art(album.cover_url, 't300x300') ?? ''} alt="" decoding="async" />
                </button>
              )),
            )}
          </div>
        ))}
      </div>
    </div>
  );
});
