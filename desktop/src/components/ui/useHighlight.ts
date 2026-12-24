import { type RefObject, useEffect } from 'react';
import { mountHighlight } from '../../ice/index.js';

/**
 * One plate behind the chosen item of a row or a list. It glides when the choice moves:
 * the chosen item is the one with aria-pressed, aria-selected or aria-current.
 */
export function useHighlight(ref: RefObject<HTMLElement | null>, items?: string) {
  useEffect(() => {
    if (!ref.current) return;
    return mountHighlight(ref.current, { mode: 'value', ...(items && { items }) }).destroy;
  }, [ref, items]);
}
