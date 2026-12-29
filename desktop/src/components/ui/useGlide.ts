import { type RefObject, useLayoutEffect, useRef } from 'react';

/**
 * Takes an element from where it stood to its new place, and from its old size to the new one,
 * whenever `place` changes. Only a transform moves: nothing on the way is laid out again.
 */
export function useGlide(ref: RefObject<HTMLElement | null>, place: unknown) {
  const was = useRef<{ place: unknown; box: DOMRect | undefined }>({ place, box: undefined });
  // Measured now, while the page still stands as it was.
  if (was.current.place !== place)
    was.current = { place, box: ref.current?.getBoundingClientRect() };

  // biome-ignore lint/correctness/useExhaustiveDependencies: `place` is what it moves for
  useLayoutEffect(() => {
    const el = ref.current;
    const { box } = was.current;
    was.current.box = undefined;
    if (!el || !box?.width || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const animation of el.getAnimations()) animation.cancel();
    const now = el.getBoundingClientRect();
    const scale = box.width / now.width;
    const from = `translate(${box.left - now.left}px, ${box.top - now.top}px) scale(${scale})`;
    el.animate(
      [
        { transform: from, transformOrigin: '0 0' },
        { transform: 'none', transformOrigin: '0 0' },
      ],
      { duration: 700, easing: 'cubic-bezier(0.22, 1, 0.3, 1)' },
    );
  }, [place, ref]);
}
