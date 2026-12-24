import React, { useLayoutEffect, useRef } from 'react';
import { type IconName, playIcon, swapIcon } from '../../ice/index.js';
import type { ExtraIconName } from '../../lib/ice-extra';
import '../../lib/ice-extra';

export type AppIconName = IconName | ExtraIconName;

/**
 * An icon of the kit. It moves when its button is pointed at (`mountIcons` in main.tsx), and a new
 * `name` flows out of the old drawing (play into pause, volume into mute). `solid` fills it; turning
 * solid plays its motion once, like a heart that has just been liked. The kit draws inside, React
 * only keeps the name.
 */
export const IceIcon = React.memo(function IceIcon({
  name,
  size = 18,
  solid = false,
  live = false,
  className = '',
  style,
}: {
  name: AppIconName;
  size?: number;
  solid?: boolean;
  /** Keeps moving on its own, for something that goes on right now. */
  live?: boolean;
  className?: string;
  style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLElement>(null);
  const wasSolid = useRef(solid);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || (el.dataset.iceDrawn === name && el.firstElementChild)) return;
    // Nothing is seen flowing in a hidden block, and WebKit throws when its shapes are measured.
    // Only a swap asks: measuring every new icon laid the whole page out again and again.
    if (el.firstElementChild && !el.getClientRects().length) el.replaceChildren();
    swapIcon(el, name as IconName);
  }, [name]);
  useLayoutEffect(() => {
    if (solid && !wasSolid.current && ref.current) playIcon(ref.current);
    wasSolid.current = solid;
  }, [solid]);
  return (
    <i
      ref={ref}
      aria-hidden
      data-ice-icon={name}
      data-ice-live={live ? '' : undefined}
      className={`inline-flex shrink-0 ${solid ? 'ice-solid' : ''} ${className}`}
      style={{ width: size, height: size, ...style }}
    />
  );
});
