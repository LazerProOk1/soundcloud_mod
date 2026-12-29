import type React from 'react';
import { sleeveOf } from '../../lib/sleeve';
import { IceIcon } from './IceIcon';
import './sleeve.css';

/** The larger the picture, the smaller the share of the note. */
const NOTE_SIZE = 'clamp(16px, 12px + 22cqmin, 110px)';

/** Stands in for a missing picture: a note in coloured light, or the first letter of a person. */
export function Sleeve({ name, round }: { name: string; round?: boolean }) {
  const { light, side, deep } = sleeveOf(name);
  const look = {
    '--sleeve-light': light,
    '--sleeve-side': side,
    '--sleeve-deep': deep,
  } as React.CSSProperties;
  // Emoji and signs are no letters: a name made of them stays without one.
  const letter = round && /[\p{L}\p{N}]/u.exec(name)?.[0].toUpperCase();
  return (
    <span aria-hidden="true" className="sleeve" style={look}>
      {round ? (
        letter && <span>{letter}</span>
      ) : (
        <IceIcon name="music" style={{ width: NOTE_SIZE, height: NOTE_SIZE }} />
      )}
    </span>
  );
}
