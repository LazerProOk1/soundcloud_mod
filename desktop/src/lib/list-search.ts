/**
 * Text the way people type it into a search box: small letters, «е» for «ё», no accents, no
 * apostrophes, and a space for any other sign.
 */
function plain(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize('NFD')
      // «й» is «и» with a mark too, but it is a letter of its own.
      .replace(/(.)[\u0300-\u036f]+/gu, (all, letter) => (letter === 'и' ? all : letter))
      .normalize('NFC')
      .replace(/['’‘ʼ`´]/g, '')
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
      .trim()
  );
}

/**
 * Search in a list that is already here. A row is found by a piece of one of its texts as it is
 * written, or when each word of the query begins a word in them: the artist and the title together.
 */
export function listSearch(query: string): (...texts: (string | null | undefined)[]) => boolean {
  const exact = query.trim().toLowerCase();
  const words = plain(query).split(' ').filter(Boolean);
  const phrase = words.join(' ');
  return (...texts) => {
    if (texts.some((text) => text?.toLowerCase().includes(exact))) return true;
    if (words.length === 0) return false;
    const row = ` ${texts.map((text) => plain(text ?? '')).join(' ')}`;
    return row.includes(phrase) || words.every((word) => row.includes(` ${word}`));
  };
}
