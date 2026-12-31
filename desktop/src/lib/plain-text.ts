/**
 * Text as it is compared: small letters, «е» for «ё», no accents, no apostrophes, and a space for any
 * other sign. The same letter may come as one sign or as two, depending on who typed it.
 */
export function plainText(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize('NFD')
      // «й» is «и» with a mark too, but it is a letter of its own.
      .replace(/(.)([\u0300-\u036f]+)/gu, (_, letter, marks) =>
        letter === 'и' && marks.includes('\u0306') ? 'й' : letter,
      )
      .normalize('NFC')
      .replace(/['’‘ʼ`´]/g, '')
      // What turns a sign into a little picture counts as a mark of a letter and would stay unseen.
      .replace(/[\ufe0e\ufe0f\u20e3]/g, ' ')
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
      .trim()
  );
}

/** The same without spaces: "Quiet Rooms" and "quiet-rooms" are spelled alike. */
export const lettersOf = (text: string) => plainText(text).replace(/ /g, '');
