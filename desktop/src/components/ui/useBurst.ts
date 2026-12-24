import { type RefObject, useEffect, useRef } from 'react';
import { burst } from '../../ice/index.js';

/** Dots fly out of the button when `on` turns true: a like that has just been given. */
export function useBurst(ref: RefObject<HTMLElement | null>, on: boolean) {
  const was = useRef(on);
  useEffect(() => {
    if (on && !was.current && ref.current) burst(ref.current, { count: 9, radius: 24 });
    was.current = on;
  }, [on, ref]);
}
