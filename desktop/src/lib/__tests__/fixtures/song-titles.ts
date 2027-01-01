/**
 * One table of titles for every module that reads them. The word lists of these modules were written
 * apart and drift apart: a word added to one of them has to be looked at in the others.
 */
export type MarkKind = 'pace' | 'remix' | 'cover' | 'sound' | 'wordless';

/** What uploads write next to the name of a song when it is not the original recording. */
export const MARKS: { mark: string; kind: MarkKind }[] = [
  ...['slowed', 'Slowed + Reverb', 'super slowed', 'sped up', 'Speed Up', 'spedup', 'Nightcore'],
  ...['Daycore', 'замедлено', 'замедленная версия', 'ускорено', 'ускоренная версия'],
]
  .map((mark) => ({ mark, kind: 'pace' as MarkKind }))
  .concat(
    ['Remix', 'Phonk Remix', 'RMX', 'Bootleg', 'Mashup', 'ремикс', 'мэшап'].map((mark) => ({
      mark,
      kind: 'remix',
    })),
    ['Cover', 'cover version', 'кавер', 'кавер-версия'].map((mark) => ({ mark, kind: 'cover' })),
    ['8D Audio', 'Bass Boosted'].map((mark) => ({ mark, kind: 'sound' })),
    ['Instrumental', 'Karaoke', 'Type Beat', 'инструментал', 'минусовка', 'караоке'].map(
      (mark) => ({ mark, kind: 'wordless' }),
    ),
  );

/** Names of songs that only look like a mark: a word inside another word, or the other meaning. */
export const INNOCENT = [
  'Cover Me Up',
  'Undercover',
  'Discover',
  'Recovery',
  'Каверна',
  'Speedway',
  'Speed of Light',
  'Slow Down',
  'Slow Hands',
  'Fast Car',
  'Reverberation',
  'Ускорение',
  'Democracy',
  'Alive',
  'Минус один',
  'Instrumentality',
  'Beat It',
  'Your Type',
  'Up and Down',
];

/** Titles that break careless code. */
export const ODD = [
  '',
  ' ',
  '-',
  ' - ',
  '—',
  '()',
  '[]',
  '(((',
  ')))',
  '(Song',
  'Song)',
  '|',
  '…',
  '???',
  '🔥',
  '🔥 🔥',
  '👨‍👩‍👧‍👦',
  '\ud83d',
  'e\u0301',
  '\u0000',
  '\u200b',
  '\u202eevig',
  'قلبي',
  '夜に駆ける',
  '$&',
  '$1',
  '\\',
  '.*',
  'constructor',
  '__proto__',
];

/** Longer than any title: a pattern that goes back over the text again and again would hang. */
export const LONG = ['a', ' ', '(', '[', ')', '- ', ' - a', '(a) ', 'slowed ', 'ё', '🔥', 'feat. ']
  .map((piece) => piece.repeat(Math.ceil(2_000 / piece.length)))
  .concat(`${'a '.repeat(1_000)}(`, `${'('.repeat(1_000)}a${')'.repeat(1_000)}`);
