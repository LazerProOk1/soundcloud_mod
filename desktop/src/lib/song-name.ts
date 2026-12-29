/**
 * Finds the song in the title of an upload. People write "Artist - Song", "Artist-Song",
 * "Song - Artist SLOWED", name everybody who sings, and add "(Official Video)" for the search.
 */

import { withoutPace } from './track-variants.ts';

export interface SongName {
  title: string;
  /** Who sings according to the title; null when the title does not say. */
  artist: string | null;
}

/** Letters that look the same in two alphabets, and signs that stand for letters. */
const TWINS: Record<string, string> = {
  а: 'a',
  в: 'b',
  е: 'e',
  ё: 'e',
  к: 'k',
  м: 'm',
  н: 'h',
  о: 'o',
  р: 'p',
  с: 'c',
  т: 't',
  у: 'y',
  х: 'x',
  і: 'i',
  $: 's',
  '@': 'a',
};

/** Words of a name, alike for "Toxi$" and "Toxis", "𝐃ante" and "Dante". */
const wordsOf = (name: string): string[] =>
  name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[авеёкмнорстухі$@]/g, (letter) => TWINS[letter])
    .replace(/(\p{L})[.'’](?=\p{L})/gu, '$1')
    .match(/[\p{L}\p{N}]+/gu) ?? [];

const VERSION =
  /\b(slowed|sped|speed|reverb|remix|edit|cover|mix|version|instrumental|acoustic|live|demo|bootleg|mashup|nightcore|8d|extended|flip|vip|remaster(?:ed)?|part|pt|vol)\b|ремикс|кавер|минус|версия|часть/iu;
/** "SLOWED", "sped up + reverb": nothing but the way a song was altered. */
const ONLY_VERSION =
  /^[\s([{]*(?:(?:super|ultra|slowed|sped|speed|up|reverb|remix|instrumental|cover|edit|live|and|n|[+&,])[\s)\]}]*)+$/i;

const JUNK =
  /\s*[([{【]\s*(?:official\s*)?(?:(?:music|lyrics?|hd|4k)\s*)*(?:video(?:\s*clip)?|audio|visuali[sz]er|clip|lyrics?|official|hd|hq|4k|explicit|out now|free\s*(?:dl|download)|ncs release|премьера[^)\]}】]*|(?:официальный\s*)?клип[^)\]}】]*|текст(?:\s*песни)?)(?:\s*(?:hd|hq|4k))?\s*[)\]}】]/giu;

/** The whole piece only tells how the song was altered: "Hardstyle Remix", "Perfectly Slowed". */
const isVersion = (piece: string, words: number) =>
  VERSION.test(piece) && wordsOf(piece).length <= words;

/** "𝐄𝐧 𝐍𝐮𝐢𝐭", "Ｆｕｌｌ": letters taken from the maths and wide sets, as plain ones. */
const plainLetters = (title: string) =>
  title.replace(/[\u{1D400}-\u{1D7FF}\uFF01-\uFF5E\u24B6-\u24E9]/gu, (letter) =>
    letter.normalize('NFKC'),
  );

function tidy(title: string): string {
  let clean = plainLetters(title)
    .replace(/\.(?:mp3|wav|flac|m4a|ogg)\b/gi, '')
    .replace(JUNK, '')
    // Tags at the end; a title made of one tag stays.
    .replace(/(\S)(?:\s+#[\p{L}\p{N}_]+)+\s*$/u, '$1');
  if (!/\s/.test(clean.trim())) clean = clean.replace(/_/g, ' ');
  // "Song / True Version / the same in Russian": the other spellings are there for the search.
  const [first, second, ...more] = clean.split(/\s+\/\s+/);
  if (second && isVersion(second, 3)) clean = `${first} (${second})`;
  else if (more.length > 0) clean = first;
  return clean.replace(/\s+/g, ' ').trim() || title.trim();
}

const TOGETHER = /\s*(?:,|&|\+|\/|\s[xх×]\s|\bfeat\.?\s|\bft\.?\s|\sи\s|\sand\s)\s*/iu;
/** A dash between words; one glued to both only counts next to a name that is known. */
const DASH = /\s+[-–—‒―]+\s+|\s+[-–—‒―]+|[-–—‒―]+\s+|\s+\/\/\s+/;
const GLUED = /[-–—]/;

/**
 * @param names everybody the track could be by: the artist the server found, the label's note, the
 * uploader. The first ones are trusted more.
 * @param sure the artist is known for certain: a title that names somebody else is left alone.
 */
export function readSong(raw: string, names: string[], sure: boolean): SongName {
  const known = names
    .flatMap((name) => [name.replace(/\s*[([].*$/, ''), ...name.split(TOGETHER)])
    .map((name) => wordsOf(name))
    .filter((words) => words.length > 0);
  const named = (part: string) =>
    part.split(TOGETHER).some((one) => {
      const words = wordsOf(one);
      return known.some((name) => name.every((word) => words.includes(word)) && words.length < 6);
    });
  const exactly = (part: string) => {
    const joined = wordsOf(part).join('');
    return known.some((name) => name.join('') === joined);
  };

  let title = tidy(raw);
  let artist: string | null = null;
  // Twice at most: "Лепс - Григорий Лепс - Рюмка водки на столе".
  for (let round = 0; round < 2; round++) {
    const cut = DASH.exec(title);
    if (!cut) break;
    const left = title.slice(0, cut.index).trim();
    const right = title.slice(cut.index + cut[0].length).trim();
    if (!left || !right) break;
    const tail =
      /^(.*?)((?:\s*[([]?\b(?:super|ultra|slowed|sped|speed|up|reverb|remix)\b[)\]]?)+)$/i.exec(
        right,
      );
    const who = tail && ONLY_VERSION.test(tail[2]) ? tail[1].trim() : right;
    if (isVersion(right, 2) && !exactly(who))
      return { title: `${left} (${right.replace(/[()[\]]/g, '')})`, artist };
    if (named(left)) {
      artist ??= left;
      title = right;
      continue;
    }
    if (artist) break;
    // The other way round: "Song - Artist", "Song - Artist SLOWED".
    if (exactly(who)) {
      const version =
        who === right
          ? ''
          : right
              .slice(who.length)
              .replace(/[()[\]]/g, '')
              .trim();
      return { title: version ? `${left} (${version})` : left, artist: who };
    }
    const remixed = /[([]([^()[\]]*)[)\]]\s*$/.exec(right)?.[1] ?? '';
    const byRemixer = VERSION.test(remixed) && named(remixed);
    if ((!sure || byRemixer) && !VERSION.test(left) && left.length < 60)
      return { title: right, artist: left };
    break;
  }
  if (!artist) {
    // Without spaces it may be a part of a word.
    const at = title.search(GLUED);
    if (at > 0 && exactly(title.slice(0, at)) && title.slice(at + 1).trim())
      return { title: title.slice(at + 1).trim(), artist: title.slice(0, at).trim() };
  }
  return { title, artist };
}

/** "-english ver.-", "- Japanese Version". */
const VERSION_TAIL = /\s+[-–—~]\s*(?:\p{L}+\s+){1,2}ver(?:sion|\.)?\s*[-–—~]?\s*$/iu;

/**
 * A title without what uploads add to it and no server knows: "(2000 лет войны)", "[Radio Edit]",
 * "<grave + speed>", "| Viral Phonk", little pictures, "slowed + reverb". Brackets at the beginning
 * belong to the song: "(Keep Feeling) Fascination".
 */
export function bareTitle(title: string): string {
  let bare = title
    .split(/\s[|┃]+\s|┃/)[0]
    .replace(/[\p{Extended_Pictographic}\p{So}\p{Cf}\p{Co}]|\u20e3|\ufe0e|\ufe0f/gu, ' ')
    .replace(/<[^<>]*>|\{[^{}]*\}|「[^「」]*」|《[^《》]*》/g, ' ');
  for (let i = 0; i < 3; i++) {
    const less = bare.replace(/\s*[([（【][^)\]）】]{0,60}[)\]）】]\s*$/, '').trim();
    if (!less) break;
    bare = less;
  }
  bare = withoutPace(bare.trim()).replace(VERSION_TAIL, '').replace(/\s+/g, ' ');
  return /[\p{L}\p{N}]/u.test(bare) ? bare : title.trim();
}

/**
 * "Artist-Song" with nothing around the dash. It may be one word as well ("Blink-182"), so this is
 * only another name to look the song up by.
 */
export function gluedNames(title: string): { artist: string; title: string } | null {
  const [artist, song, ...more] = title.split(GLUED).map((part) => part.trim());
  const isName = (part = '') => (part.match(/\p{L}/gu)?.length ?? 0) > 1;
  return isName(artist) && isName(song) && !more.length ? { artist, title: song } : null;
}

/** Several performers are named: a single known name would hide the others. */
export const severalSing = (artist: string) =>
  artist.split(TOGETHER).filter((one) => one.trim()).length > 1;
