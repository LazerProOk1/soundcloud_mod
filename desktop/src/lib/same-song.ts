/** Whether what a text server found is the song that was asked for. */

import { isCalledWordless } from './track-variants.ts';

export interface SongNames {
  title: string;
  /** One name or several: "A & B", "A feat. B". */
  artist?: string;
  /** Length of the recording. */
  seconds?: number;
  /** The artist is known, not merely whoever uploaded the track. */
  sure?: boolean;
}

const LATIN: Record<string, string> = Object.fromEntries(
  'а:a б:b в:v г:g д:d е:e ё:e ж:zh з:z и:i й:y к:k л:l м:m н:n о:o п:p р:r с:s т:t у:u ф:f х:h ц:ts ч:ch ш:sh щ:sch ъ: ы:y ь: э:e ю:yu я:ya'
    .split(' ')
    .map((pair) => pair.split(':') as [string, string]),
);

/** Letters and digits only, in Latin, so that "Судно" and "Sudno" are one title. */
const key = (text: string) =>
  text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[а-яё]/g, (letter) => LATIN[letter])
    .replace(/[^\p{L}\p{N}]+/gu, '');

/** A title without what uploads and re-releases add to it: "Song (Live) - Remastered 2011". */
export const plainTitle = (title: string) =>
  title
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/\s(feat|ft|prod)\b.*$/iu, '')
    .replace(/\s(текст песни|lyrics)\s*$/iu, '')
    .replace(/\s[-–—]\s.*\b(remaster(ed)?|version|edit|mix|live|mono|stereo)\b.*$/iu, '')
    .replace(/\s+/g, ' ')
    .trim() || title;

/** "Song - Artist": some uploads and servers name the artist after the song. */
export function withoutArtist(title: string, artist?: string): string {
  const [, song, tail] = /^(.*\S)\s+[-–—]\s+(.+)$/u.exec(title) ?? [];
  const known = names(artist);
  const named = names(tail);
  return named.length && named.every((name) => known.includes(name)) ? song : title;
}

/** What two spellings of one title have in common. */
export const titleKey = (title: string) => key(plainTitle(title));

/** One title, or one inside the other: "Song" and "Song 2". */
export function sameTitle(asked: string, found: string): boolean {
  const [a, b] = [titleKey(asked), titleKey(found)];
  return !!a && !!b && (a.includes(b) || b.includes(a));
}

const TOGETHER = /[,;&/•+]|\s(?:feat\.?|ft\.?|x|х|vs\.?|and|и)\s/iu;

/** The first of several performers: a search for all of them at once finds nothing. */
export const leadArtist = (artist: string) => artist.split(TOGETHER)[0].trim() || artist;

const names = (artist = '') =>
  artist
    .split(TOGETHER)
    // "Молли" is written both "Molli" and "Molly".
    .map((name) => key(name).replace(/y/g, 'i'))
    .filter((name) => name.length > 1);

/** How many letters have to be changed, added or left out to make one word of the other. */
function lettersApart(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (const [i, letter] of [...a].entries()) {
    const next = [i + 1];
    for (let j = 0; j < b.length; j++)
      next.push(Math.min(row[j] + Number(letter !== b[j]), row[j + 1] + 1, next[j] + 1));
    row = next;
  }
  return row[b.length];
}

/** A name in Latin letters roughly as it sounds: "Max" is "Maks", "Christie" ends like "Kristi". */
const sound = (name: string) =>
  name
    .replace(/x/g, 'ks')
    .replace(/ph/g, 'f')
    .replace(/([kt])h/g, (_, letter) => (letter === 'k' ? 'h' : 't'))
    .replace(/c(?!h)/g, 'k')
    .replace(/(.)\1/g, '$1')
    .replace(/e$/, '');

const inCyrillic = (text = '') => /\p{Script=Cyrillic}/u.test(text);

export function sameArtist(asked?: string, found?: string): boolean {
  const theirs = names(found);
  // Artists spell their names abroad in their own way: "Скриптонит" is "Scriptonite" there.
  const abroad = inCyrillic(asked) !== inCyrillic(found);
  // "Баста" and "Каста" are two artists.
  const alike = (a: string, b: string) =>
    a[0] === b[0] && lettersApart(a, b) <= Math.min(a.length, b.length) / 4;
  return names(asked).some((a) =>
    theirs.some(
      (b) =>
        a === b ||
        (Math.min(a.length, b.length) > 3 && (a.includes(b) || b.includes(a))) ||
        (abroad && alike(sound(a), sound(b))),
    ),
  );
}

/**
 * Whether the entries of a text server say that nobody sings in the song. Here and there an entry
 * has a wrong mark or somebody else's text, so nearly all have to agree. One that is called an
 * instrumental version says nothing about the song it was made from.
 */
export function isWordless(
  asked: SongNames,
  found: (SongNames & { instrumental: boolean })[],
): boolean {
  const own = found.filter(
    (hit) =>
      isSameSong(asked, hit) && sameArtist(asked.artist, hit.artist) && !isCalledWordless(hit),
  );
  const marked = own.filter((hit) => hit.instrumental).length;
  return marked > 0 && marked >= own.length * 0.8;
}

/** The songs of several searches in one list: first the one that most of them name early. */
export function mostNamed<T extends SongNames>(answers: T[][]): T[] {
  const songs = new Map<string, { song: T; worth: number }>();
  for (const answer of answers) {
    for (const [i, song] of answer.entries()) {
      const id = `${titleKey(song.title)}|${names(song.artist)[0]}`;
      const known = songs.get(id) ?? { song, worth: 0 };
      songs.set(id, { ...known, worth: known.worth + 1 / (i + 1) });
    }
  }
  return [...songs.values()].sort((a, b) => b.worth - a.worth).map(({ song }) => song);
}

/** Titles this long are hardly ever shared by two songs. */
const TELLING = 14;

/**
 * Servers answer with the closest song they know. "Million" is not "Million Miles Away", and one
 * short title belongs to dozens of songs, so the artist has to agree as well. The length stands in
 * for the artist only while nobody knows who sings: "Nobody" is sung at three minutes by many.
 */
export function isSameSong(asked: SongNames, found: SongNames): boolean {
  const [a, b] = [asked, found].map(({ title, artist }) =>
    key(withoutArtist(plainTitle(title), artist)),
  );
  if (!a || !b) return false;
  const apart =
    asked.seconds && found.seconds ? Math.abs(asked.seconds - found.seconds) : undefined;
  const near = (secs: number) => apart !== undefined && apart <= secs;
  const artist = sameArtist(asked.artist, found.artist);
  if (a === b) return artist || a.length >= TELLING || (!asked.sure && near(2));
  // "Song 1" and "Song" of one artist: only the length tells them from "Song 2".
  if (a.includes(b) || b.includes(a)) return artist && near(5);
  // A title in another script or language.
  const latin = (title: string) => /\p{Script=Latin}/u.test(title);
  return latin(asked.title) !== latin(found.title) && near(2) && artist;
}
