import type React from 'react';

interface Props extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** `main`: the one white action of a screen. `plain`: the rest. `quiet`: no fill until pointed at. */
  kind?: 'main' | 'plain' | 'quiet';
  /** The icon stands before the label; without a label the button is round. */
  icon?: React.ReactNode;
}

/** The kit's button: a light runs along its edge after the pointer, its icon moves, the press springs. */
export function Button({ kind = 'plain', icon, children, className = '', ...rest }: Props) {
  const shape = children ? 'cursor-pointer' : 'ice-round w-[var(--control)] p-0 cursor-pointer';
  return (
    <button
      type="button"
      {...rest}
      data-main={kind === 'main' ? '' : undefined}
      className={`${kind === 'quiet' ? 'ice-quiet' : 'ice-button'} ${shape} ${className}`}
    >
      {icon}
      {children}
    </button>
  );
}
