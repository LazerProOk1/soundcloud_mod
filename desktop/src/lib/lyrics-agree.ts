/**
 * Texts of one song from several places. Each was timed by somebody else, to another release and a
 * little early or late, but the lines are the same: the place of one tells the place of all others,
 * and the lengths of all these releases tell how fast this one may run.
 */

interface Line {
  time: number;
  text: string;
}

/** `time * pace + shift` turns the time of a line in one text into its time in another. */
export interface Relation {
  pace: number;
  shift: number;
}

/** The same line is timed this differently by two people. */
const LOOSE_SECS = 0.6;
const MIN_COMMON = 8;
/** A cut or lengthened version agrees only in a part. */
const MOST = 0.6;
/** Longer texts are compared up to here: a table of all words against all words is made. */
const MAX_WORDS = 1_200;

const wordsOf = (lines: Line[]) =>
  lines
    .flatMap(({ time, text }) =>
      (
        text
          .toLowerCase()
          .replace(/ё/g, 'е')
          .match(/[\p{L}\p{N}]+/gu) ?? []
      ).map((word, i) => ({
        word,
        /** Only the first word of a line has a time of its own. */
        time: i === 0 ? time : null,
      })),
    )
    .slice(0, MAX_WORDS);

/** Times of the lines that begin with the same word in both texts, in the order they are sung. */
function commonLines(a: Line[], b: Line[]): [number, number][] {
  const [mine, other] = [wordsOf(a), wordsOf(b)];
  const wide = other.length + 1;
  // The longest run of words both texts have, as every source breaks the lines in its own way.
  const best = new Uint16Array((mine.length + 1) * wide);
  for (let i = mine.length - 1; i >= 0; i--)
    for (let j = other.length - 1; j >= 0; j--)
      best[i * wide + j] =
        mine[i].word === other[j].word
          ? best[(i + 1) * wide + j + 1] + 1
          : Math.max(best[(i + 1) * wide + j], best[i * wide + j + 1]);
  const pairs: [number, number][] = [];
  let [i, j] = [0, 0];
  while (i < mine.length && j < other.length) {
    if (mine[i].word === other[j].word) {
      const [from, to] = [mine[i++].time, other[j++].time];
      if (from !== null && to !== null) pairs.push([from, to]);
    } else if (best[(i + 1) * wide + j] >= best[i * wide + j + 1]) i++;
    else j++;
  }
  return pairs;
}

/** How the times of `a` turn into those of `b`; null when the texts have too little in common. */
export function relate(a: Line[], b: Line[]): Relation | null {
  const pairs = commonLines(a, b);
  if (pairs.length < MIN_COMMON) return null;
  const near = ({ pace, shift }: Relation) =>
    pairs.filter(([from, to]) => Math.abs(from * pace + shift - to) < LOOSE_SECS);
  let found: { by: Relation; near: typeof pairs } | null = null;
  for (const [i, [from, to]] of pairs.entries())
    for (const [later, there] of pairs.slice(i + 1)) {
      const pace = (there - to) / (later - from);
      // Two lines next to each other say nothing about the speed.
      if (later - from < 20 || pace < 0.5 || pace > 2) continue;
      const by = { pace, shift: to - from * pace };
      const agree = near(by);
      if (agree.length > (found?.near.length ?? 0)) found = { by, near: agree };
    }
  if (!found || found.near.length < Math.max(MIN_COMMON, pairs.length * MOST)) return null;
  const mean = (of: (pair: [number, number]) => number) =>
    found.near.reduce((sum, pair) => sum + of(pair), 0) / found.near.length;
  const [from, to] = [mean((pair) => pair[0]), mean((pair) => pair[1])];
  const pace =
    mean((pair) => (pair[0] - from) * (pair[1] - to)) / mean((pair) => (pair[0] - from) ** 2);
  // Timed to one recording: the speed is the same, not nearly the same.
  const own = Math.abs(pace - 1) < 0.004 ? 1 : pace;
  return { pace: own, shift: to - from * own };
}

/** The place of a text whose lines turn by `by` into those of a text that stands at `place`. */
export const placeThrough = (by: Relation, place: Relation): Relation => ({
  pace: by.pace * place.pace,
  shift: by.shift * place.pace + place.shift,
});

/** One set of times and the lengths of the recordings it was given to. */
export interface Version {
  lines: Line[];
  lengths: number[];
}

/** Longer silence after the last line means that the text was given to a wrong recording. */
const MOST_AFTER_SECS = 60;
/** Lengths of one recording differ this much from upload to upload. */
const SAME_SECS = 1.5;
/** Lengths are rounded to a second: this close they are of one recording. */
const SAME_PACE = 0.002;
/** How seldom nothing but the text itself, or the usual pace, is right against what is known. */
const UNTOLD = 1 / 8;
/** One upload in eight runs this much faster than the release, whatever its title says. */
const USUAL_PACE = 0.981;

/** The lengths of recordings a text that ends at `last` can belong to. */
const possible = (lengths: number[], last: number) =>
  lengths.filter((length) => length >= last && length < last + MOST_AFTER_SECS);

/** The length most copies of a text agree on: some of them were given to a wrong recording. */
export function usualLength(lines: Line[], lengths: number[]): number | undefined {
  const real = possible(lengths, lines[lines.length - 1]?.time ?? 0);
  const votes = (length: number) =>
    real.filter((other) => Math.abs(other - length) < SAME_SECS).length;
  return real.sort((a, b) => votes(b) - votes(a))[0];
}

/** A place and how many releases speak for it. */
export interface Told extends Relation {
  votes: number;
}

/** A text for a recording this much longer or shorter belongs to another version of the song. */
const OTHER_VERSION_SECS = 7;
/** Another speed told by one release in five is not a mistake of one of them. */
const RIVAL = 1 / 5;

export const isOtherVersion = (seconds: number, madeFor?: number) =>
  madeFor !== undefined && Math.abs(seconds - madeFor) > OTHER_VERSION_SECS;

/**
 * Whether nobody can tell where the lines of a text for another version are sung: the voice does not
 * (`score`), and the lengths do only when the title says that the whole song was `repaced` and all
 * releases agree on the speed. Without this about one such text in thirty was in its place.
 */
export function isLost(
  fit: { pace: number; score?: number } | null,
  { told, repaced }: { told: Told[]; repaced: boolean },
): boolean {
  if (fit?.score) return false;
  if (!fit || !repaced) return true;
  const most = Math.max(...told.map((one) => one.votes));
  return told.some((one) => Math.abs(one.pace - fit.pace) > 0.05 && one.votes >= most * RIVAL);
}

/**
 * Where a text may belong in a recording this long if that is one of the known releases, sped up or
 * slowed down as a whole. `own` is the length the text came with: it goes before all others.
 */
export function toldPlaces(
  text: Line[],
  versions: Version[],
  seconds: number,
  own?: number,
): Told[] {
  const known = versions.flatMap(({ lines, lengths }) => {
    const real = possible(lengths, lines[lines.length - 1]?.time ?? 0);
    const by = real.length ? relate(text, lines) : null;
    return by ? real.map((length) => ({ by, length, votes: 1 })) : [];
  });
  const itself: Relation = { pace: 1, shift: 0 };
  if (own && own >= (text[text.length - 1]?.time ?? 0))
    known.push({ by: itself, length: own, votes: known.length + 1 });
  const told: Told[] = [];
  const tell = ({ pace, shift }: Relation, votes: number) => {
    if (pace < 0.6 || pace > 1.7) return;
    const near = told.find(
      (one) => Math.abs(one.pace - pace) < 0.003 && Math.abs(one.shift - shift) < 1,
    );
    if (near) near.votes += votes;
    else told.push({ pace: Math.abs(pace - 1) < SAME_PACE ? 1 : pace, shift, votes });
  };
  // The most trusted place is kept as it is, and the ones next to it only speak for it.
  for (const { by, length, votes } of known.sort((a, b) => b.votes - a.votes))
    tell(placeThrough(by, { pace: seconds / length, shift: 0 }), votes);
  const most = Math.max(1, ...told.map((one) => one.votes));
  tell(itself, most * UNTOLD);
  tell({ pace: USUAL_PACE, shift: 0 }, most * UNTOLD);
  return told;
}

interface Made {
  synced: Line[] | null;
  duration?: number;
}

/** Two texts of one recording put nearly every line this close to each other. */
const SAME_LINE_SECS = 1;
const NEARLY_ALL = 0.9;

/**
 * Whether `known` was made for a recording this long and `other` for another version, with a verse
 * more or less: such a text is right up to that verse, and all its lines after it are elsewhere. A
 * version that only ends earlier has its lines in the same places.
 */
export function fitsLength(seconds: number | undefined, known: Made, other: Made): boolean {
  if (!seconds || !known.duration || !known.synced || !other.synced) return false;
  if (isOtherVersion(seconds, known.duration)) return false;
  if (other.duration && !isOtherVersion(seconds, other.duration)) return false;
  const pairs = commonLines(other.synced, known.synced);
  if (pairs.length < MIN_COMMON) return false;
  const by = relate(other.synced, known.synced);
  const near = pairs.filter(
    ([from, to]) => by && Math.abs(from * by.pace + by.shift - to) < SAME_LINE_SECS,
  );
  return near.length < pairs.length * NEARLY_ALL;
}

/** Nobody types the same time twice: lines this close were taken over from another text. */
const TAKEN_SECS = 0.03;
/** Farther than this it is another place of the song. */
const SLIP_SECS = 8;
/** A slip is seen from here on; so far apart may be those who tell of it. */
const SEEN_SECS = 0.8;
/**
 * So many people have to agree. Tried on the texts of 56 songs: a text that had no say in it stood by
 * the new time in nine cases of ten, with two of them only in three of four.
 */
const WITNESSES = 4;
/** More lines than this are not slips, but another arrangement. */
const MOST_SLIPS = 0.15;

const middle = (sorted: number[]) => sorted[sorted.length >> 1];

/** Whether one of two texts was made of the other: nearly all lines are as far apart as the rest. */
function isTaken(a: (number | null)[], b: (number | null)[]): boolean {
  const apart = a.flatMap((time, i) => {
    const other = b[i];
    return time === null || other === null ? [] : [other - time];
  });
  const usual = middle(apart.sort((x, y) => x - y));
  const close = apart.filter((one) => Math.abs(one - usual) < TAKEN_SECS);
  return close.length > apart.length * 0.7;
}

/**
 * Slips of the hand that timed a text: single lines stand early or late while the rest is in its
 * place. Gives the numbers of such lines and the time that everybody else who timed this very
 * recording has for them.
 */
export function findSlips(lines: Line[], versions: Version[], seconds: number): [number, number][] {
  const words = ({ text }: Line) => (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(' ');
  const own = lines.map(words);
  const asked: (number | null)[][] = [lines.map((line) => line.time)];
  for (const version of versions) {
    if (!version.lengths.some((length) => Math.abs(length - seconds) < SAME_SECS)) continue;
    const by = relate(lines, version.lines);
    if (!by) continue;
    const theirs = version.lines.map(words);
    const said = own.map((text, i) => {
      // A refrain tells something only when both texts have it equally often.
      const nth = own.slice(0, i).filter((other) => other === text).length;
      const same = theirs.flatMap((other, at) => (other === text ? [at] : []));
      if (!text || same.length !== own.filter((other) => other === text).length) return null;
      const time = (version.lines[same[nth]].time - by.shift) / by.pace;
      return Math.abs(time - lines[i].time) < SLIP_SECS ? time : null;
    });
    if (!asked.some((one) => isTaken(one, said))) asked.push(said);
  }
  const [, ...others] = asked;
  const found = lines.flatMap(({ time }, i): [number, number][] => {
    const said = others.flatMap((one) => one[i] ?? []).sort((a, b) => a - b);
    if (said.length < WITNESSES || said[said.length - 1] - said[0] > SEEN_SECS) return [];
    return Math.abs(middle(said) - time) > SEEN_SECS ? [[i, middle(said)]] : [];
  });
  const times = putRight(lines, found).map((line) => line.time);
  const isInOrder = times.every((time, i) => !i || time >= times[i - 1]);
  return found.length <= lines.length * MOST_SLIPS && isInOrder ? found : [];
}

export function putRight<T extends Line>(lines: T[], slips: [number, number][] = []): T[] {
  const times = new Map(slips);
  return lines.map((line, i) => ({ ...line, time: times.get(i) ?? line.time }));
}
