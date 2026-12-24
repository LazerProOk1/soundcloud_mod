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
/** A recording of the usual length runs at the usual speed, give or take. */
const NEAR_PACE = 0.03;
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

/**
 * Where a text belongs in a recording this long if that is one of the known releases, sped up or
 * slowed down as a whole: the places worth a closer look.
 */
export function toldPlaces(text: Line[], versions: Version[], seconds: number): Relation[] {
  const known = versions.flatMap(({ lines, lengths }) => {
    const real = possible(lengths, lines[lines.length - 1]?.time ?? 0);
    const by = real.length ? relate(text, lines) : null;
    return by ? real.map((length) => ({ by, length })) : [];
  });
  const same = known.filter(({ length }) => Math.abs(length - seconds) < SAME_SECS).length;
  const usual = same > known.length / 2;
  const told: Relation[] = [];
  const places = known.map(({ by, length }) => ({
    pace: (by.pace * seconds) / length,
    shift: (by.shift * seconds) / length,
    speed: seconds / length,
  }));
  for (const { pace, shift, speed } of [
    ...places,
    { pace: USUAL_PACE, shift: 0, speed: USUAL_PACE },
  ])
    if (
      pace > 0.6 &&
      pace < 1.7 &&
      !(usual && Math.abs(speed - 1) > NEAR_PACE) &&
      !told.some((one) => Math.abs(one.pace - pace) < 0.003 && Math.abs(one.shift - shift) < 1)
    )
      told.push({ pace, shift });
  return told;
}
