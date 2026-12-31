import { plainText } from './plain-text.ts';

/**
 * Search in a list that is already here. A row is found by a piece of one of its texts as it is
 * written, or when each word of the query begins a word in them: the artist and the title together.
 */
export function listSearch(query: string): (...texts: (string | null | undefined)[]) => boolean {
  const exact = query.trim().toLowerCase();
  const words = plainText(query).split(' ').filter(Boolean);
  const phrase = words.join(' ');
  return (...texts) => {
    if (texts.some((text) => text?.toLowerCase().includes(exact))) return true;
    if (words.length === 0) return false;
    const row = ` ${texts.map((text) => plainText(text ?? '')).join(' ')}`;
    return row.includes(phrase) || words.every((word) => row.includes(` ${word}`));
  };
}
