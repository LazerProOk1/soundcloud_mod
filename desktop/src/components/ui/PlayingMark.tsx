import React, { useEffect, useMemo, useRef } from 'react';
import { useArtworkColor } from '../../hooks/useArtworkColor';
import { getCurrentTime, subscribe } from '../../lib/audio';
import { coverLight, coverVars } from '../../lib/cover-light';
import { durLong } from '../../lib/formatters';
import { followSound, MARK_BARS } from '../../lib/sound-levels';
import './playing-mark.css';

/** What plays, as a tiny wave that moves with its sound. Paused, it lies down to dots. */
export const PlayingMark = React.memo(function PlayingMark({ playing }: { playing: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => (playing && ref.current ? followSound(ref.current) : undefined), [playing]);
  return (
    <span ref={ref} className="playing-mark" data-playing={playing} aria-hidden="true">
      {Array.from({ length: MARK_BARS }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a capsule is its place
        <i key={i} />
      ))}
    </span>
  );
});

/** The row that plays is lit by its own cover, as if the cover glowed. */
export const NowLight = React.memo(function NowLight({ cover }: { cover: string | null }) {
  const colors = useArtworkColor(cover);
  const light = useMemo(() => (colors ? coverVars(coverLight(colors)) : undefined), [colors]);
  return <span className="now-light" aria-hidden="true" style={light} />;
});

/** Where the song is: stands in place of the length while the track plays. */
export const NowTime = React.memo(function NowTime() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const show = () => {
      const time = durLong(getCurrentTime() * 1000);
      if (ref.current && ref.current.textContent !== time) ref.current.textContent = time;
    };
    show();
    return subscribe(show);
  }, []);
  return <span ref={ref} className="text-white" />;
});
