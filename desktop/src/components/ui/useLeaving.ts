import { useLayoutEffect, useRef, useState } from 'react';

/**
 * Keeps a pop-up on the page until its closing animation has played. Put `props` on the element
 * that moves; without an animation (reduced motion) it goes at once.
 */
export function useLeaving<T extends HTMLElement>(open: boolean) {
  const ref = useRef<T>(null);
  const [left, setLeft] = useState(!open);
  if (open && left) setLeft(false);

  useLayoutEffect(() => {
    if (open || left) return;
    let reopened = false;
    const running = ref.current?.getAnimations() ?? [];
    void Promise.allSettled(running.map((animation) => animation.finished)).then(() => {
      if (!reopened) setLeft(true);
    });
    return () => {
      reopened = true;
    };
  }, [open, left]);

  return { there: open || !left, props: { ref, 'data-state': open ? 'open' : 'closed' } as const };
}
