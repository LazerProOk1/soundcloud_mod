import type React from 'react';
import { useEffect, useRef } from 'react';
import { mountHold } from '../../ice/index.js';
import { Button } from './Button';

interface Props extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
  icon?: React.ReactNode;
  /** Shown over the label after a short press. */
  hint: string;
  onHold: () => void;
}

/** For what cannot be undone: the button acts after it was held, a stray click only shows the hint. */
export function HoldButton({ hint, onHold, ...rest }: Props) {
  const box = useRef<HTMLSpanElement>(null);
  const act = useRef(onHold);
  act.current = onHold;

  useEffect(() => {
    const button = box.current?.querySelector('button');
    if (!button) return;
    const hold = mountHold(button, { hint });
    const run = () => act.current();
    button.addEventListener('ice-hold', run);
    return () => {
      hold.destroy();
      button.removeEventListener('ice-hold', run);
    };
  }, [hint]);

  return (
    <span ref={box} className="inline-flex">
      <Button kind="quiet" data-ice-hold="" {...rest} />
    </span>
  );
}
