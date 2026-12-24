import type React from 'react';
import { sleeveOf } from '../../lib/sleeve';
import './sleeve.css';

/** Printed in place of a missing cover: the grooves of a record and the first letter of the name. */
export function Sleeve({ name, round }: { name: string; round?: boolean }) {
  const { light, deep, x, y } = sleeveOf(name);
  const look = {
    '--sleeve-light': light,
    '--sleeve-deep': deep,
    '--sleeve-at': `${x}% ${y}%`,
  } as React.CSSProperties;
  // Emoji and signs are no letters: a name made of them stays without one.
  const letter = /[\p{L}\p{N}]/u.exec(name)?.[0].toUpperCase();
  return (
    <span aria-hidden="true" className={`sleeve ${round ? 'is-round' : ''}`} style={look}>
      {letter && <span>{letter}</span>}
    </span>
  );
}
