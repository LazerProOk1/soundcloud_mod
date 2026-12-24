import { useEffect, useRef } from 'react';
import { rollTo } from '../../ice/index.js';

/** A number whose digits roll to their new value. */
export function RollingNumber({ value, className = '' }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    rollTo(el, value);
    // A column is as wide as the hidden digit in it, a zero at first: a one would stand in a hole.
    const digits = el.firstElementChild?.textContent?.replace(/\D/g, '') ?? '';
    el.querySelectorAll('.ice-digit > b').forEach((digit, i) => {
      digit.textContent = digits[i];
    });
  }, [value]);
  return <span ref={ref} className={`rolling-number ${className}`} />;
}
