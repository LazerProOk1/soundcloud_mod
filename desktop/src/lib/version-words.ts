/**
 * What uploads write next to the name of a song when it is not the original recording. The wave, the
 * import, the lyrics and the reader of titles take the words from here, so that none of them misses
 * what another one knows. Which kinds matter is up to each of them.
 */
const WORDS = {
  /** "Ускорение" is a noun and may be a name. */
  pace: String.raw`(?:super|ultra)?slowed|sped[\s-]*up|speed[\s-]*up|nightcore|daycore|(?:замедл|ускор)[её]н(?:н\p{L}*|[аоы])?`,
  sound: String.raw`reverb(?:ed)?|8d(?:\s*audio)?|bass[\s-]*boost(?:ed)?`,
  remix: String.raw`remix(?:es|ed)?|rmx|mashup|bootleg|ремикс\p{L}*|м[эе]шап\p{L}*`,
  cover: 'cover|кавер(?:ы|а|ов)?',
  wordless: String.raw`instrumentals?|инструментал\p{L}*|минусовк\p{L}*`,
  karaoke: 'karaoke|караоке',
  /** "Минус один" is a name. */
  minus: String.raw`минус(?!\s+(?:\d|один))`,
  beat: String.raw`type\s+beat`,
  /** Recorded or cut in another way, often by the artist. */
  take: 'edit|flip|mix(?:ed)?|live|acoustic|demo',
};

/** The words of these kinds as a piece of a pattern with the flags `iu`. */
export const wordsOfKinds = (...kinds: (keyof typeof WORDS)[]) =>
  kinds.map((it) => WORDS[it]).join('|');

export const ALL_WORDS = Object.values(WORDS).join('|');

/** Finds the words where they stand by themselves; `\b` knows only Latin letters. */
export const wholeWords = (words: string) =>
  new RegExp(String.raw`(?:^|[^\p{L}\p{N}])(?:${words})(?=[^\p{L}\p{N}]|$)`, 'iu');
