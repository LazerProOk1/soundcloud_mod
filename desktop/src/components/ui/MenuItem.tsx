import type { ReactNode } from 'react';

/** A line of a menu that opens from a button. */
export function MenuItem({
  icon,
  onClick,
  children,
  title,
}: {
  icon: ReactNode;
  onClick: () => void;
  children: ReactNode;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className="ui-menu-item flex h-10 w-full items-center gap-3 rounded-[10px] px-2.5 text-left text-[14px] text-white/90 cursor-pointer"
    >
      <span className="flex text-white/60">{icon}</span>
      {children}
    </button>
  );
}
