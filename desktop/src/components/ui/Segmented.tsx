import type React from 'react';
import { useRef } from 'react';
import { useHighlight } from './useHighlight';

/** A choice of one: a raised plate glides to the chosen option. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  /** `title` names an option that is only an icon. */
  options: { id: T; label: string; icon?: React.ReactNode; title?: string }[];
  onChange: (v: T) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useHighlight(ref);
  return (
    <div ref={ref} className="segmented inline-flex flex-wrap gap-0.5 rounded-[12px] p-[3px]">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          aria-pressed={value === o.id}
          title={o.title}
          aria-label={o.title}
          className={`flex h-[30px] items-center gap-2 rounded-[9px] px-3.5 text-[13px] font-medium transition-colors cursor-pointer ${
            value === o.id ? 'text-white' : 'text-white/55 hover:text-white'
          }`}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}
