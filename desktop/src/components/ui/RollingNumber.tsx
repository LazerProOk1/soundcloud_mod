import { useEffect, useRef } from 'react';
import { rollTo } from '../../ice/index.js';

/** A number whose digits roll to their new value. */
export function RollingNumber({ value, className = '' }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (ref.current) rollTo(ref.current, value);
  }, [value]);
  return <span ref={ref} className={className} />;
}
