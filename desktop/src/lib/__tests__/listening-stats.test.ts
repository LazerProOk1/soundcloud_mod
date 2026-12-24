import assert from 'node:assert/strict';
import test from 'node:test';
import type { HistoryEntry } from '../hooks.ts';
import {
  busiestHour,
  countListening,
  coverPages,
  listeningBars,
  readListening,
  type ServerStats,
  summarizeListening,
} from '../listening-stats.ts';

const HOUR = 3_600_000;
const NOW = Date.parse('2026-11-26T12:00:00.000Z');

function entry(overrides: Partial<HistoryEntry>): HistoryEntry {
  return {
    id: 'id',
    scTrackId: 'soundcloud:tracks:1',
    title: 'Track',
    artistName: 'Artist',
    artistUrn: 'soundcloud:users:1',
    artworkUrl: null,
    duration: 180_000,
    playedAt: new Date(NOW - HOUR).toISOString(),
    ...overrides,
  };
}

test('counts plays, minutes and unique artists inside the window', () => {
  const stats = summarizeListening(
    [
      entry({ duration: 210_000 }),
      entry({ duration: 90_000, scTrackId: 'soundcloud:tracks:2' }),
      entry({ artistName: 'Other', artistUrn: 'soundcloud:users:2', duration: 60_000 }),
    ],
    { now: NOW },
  );

  assert.equal(stats.plays, 3);
  assert.equal(stats.minutes, 6);
  assert.equal(stats.artists, 2);
});

test('drops plays older than the window and keeps everything when days is 0', () => {
  const old = entry({
    playedAt: new Date(NOW - 40 * 24 * HOUR).toISOString(),
    artistUrn: 'soundcloud:users:9',
    artistName: 'Old',
  });

  assert.equal(summarizeListening([entry({}), old], { now: NOW, days: 30 }).plays, 1);
  assert.equal(summarizeListening([entry({}), old], { now: NOW, days: 0 }).plays, 2);
});

test('ranks artists and tracks by time listened, not by play count', () => {
  const stats = summarizeListening(
    [
      entry({ artistName: 'A', artistUrn: 'u-a', duration: 60_000 }),
      entry({ artistName: 'A', artistUrn: 'u-a', duration: 60_000 }),
      entry({
        artistName: 'B',
        artistUrn: 'u-b',
        duration: 200_000,
        scTrackId: 'soundcloud:tracks:2',
      }),
    ],
    { now: NOW, top: 1 },
  );

  assert.deepEqual(
    stats.topArtists.map((artist) => artist.name),
    ['B'],
  );
  assert.deepEqual(
    stats.topTracks.map((track) => track.urn),
    ['soundcloud:tracks:2'],
  );
});

test('ignores entries without a readable date', () => {
  const broken = entry({ playedAt: 'not a date' });
  assert.equal(summarizeListening([broken], { now: NOW }).plays, 0);
});

test('puts listening time on its days, ending today', () => {
  const day = (n: number) => new Date(NOW - n * 24 * HOUR).toISOString();
  const bars = listeningBars(
    [
      entry({ duration: 60_000, playedAt: day(0) }),
      entry({ duration: 120_000, playedAt: day(0) }),
      entry({ duration: 300_000, playedAt: day(2) }),
      entry({ duration: 600_000, playedAt: day(40) }),
      entry({ playedAt: 'broken' }),
    ],
    { now: NOW, days: 7 },
  );

  assert.deepEqual(
    bars.map((bar) => bar.minutes),
    [0, 0, 0, 0, 5, 0, 3],
  );
});

test('joins days when a period is longer than the bars that fit', () => {
  const old = entry({ playedAt: new Date(NOW - 99 * 24 * HOUR).toISOString(), duration: 60_000 });
  const bars = listeningBars([entry({}), old], { now: NOW, days: 0, most: 25 });

  assert.equal(bars.length, 25);
  assert.equal(bars[0].minutes, 1);
  assert.equal(bars[24].minutes, 3);
  assert.ok(bars[1].from > bars[0].to);
});

test('everything heard in one day is one tower of many, not one as wide as the page', () => {
  const bars = listeningBars([entry({})], { now: NOW, days: 0 });

  assert.equal(bars.length, 30);
  assert.deepEqual(
    bars.map((bar) => bar.plays > 0),
    [...Array(29).fill(false), true],
  );
});

const server: ServerStats = {
  unit: 'day',
  from: '2026-11-24',
  to: '2026-11-26',
  totals: { plays: 40, listenedMs: 7_200_000, artists: 12 },
  previous: { listenedMs: 3_600_000 },
  topTracks: [
    { trackUrn: 't1', title: 'Artist - Song', artistName: 'Artist', plays: 9, listenedMs: 900_000 },
  ],
  topArtists: [{ artistName: 'Artist', artistUrn: 'u1', plays: 9, listenedMs: 900_000 }],
  timeline: [{ date: '2026-11-25', plays: 40, listenedMs: 7_200_000 }],
  rhythm: [
    { weekday: 5, hour: 22, plays: 7 },
    { weekday: 1, hour: 9, plays: 2 },
    { weekday: 9, hour: 2, plays: 100 },
  ],
};

test('reads what the server counted: every day has a bar, its covers come from the entries', () => {
  const at = new Date(2026, 10, 25, 20).toISOString();
  const read = readListening(server, [entry({ playedAt: at, artworkUrl: 'cover' })]);
  assert.deepEqual(
    read.bars.map(({ minutes, covers }) => [minutes, covers]),
    [
      [0, []],
      [120, ['cover']],
      [0, []],
    ],
  );
  assert.equal(read.stats.minutes, 120);
  assert.equal(read.stats.topTracks[0].title, 'Song');
  assert.equal(read.change, 100);
  assert.deepEqual(busiestHour(read.week), { day: 4, hour: 22, plays: 7 });
});

test('a year has a bar for every month, whole months long', () => {
  const read = readListening(
    { ...server, unit: 'month', from: '2026-01-15', to: '2026-03-02', previous: null },
    [],
  );
  assert.deepEqual(
    read.bars.map(({ from, to }) => [new Date(from).getMonth(), new Date(to).getDate()]),
    [
      [0, 31],
      [1, 28],
      [2, 31],
    ],
  );
  assert.equal(read.change, null);
});

test('covers of older days come from where these days lie in the history', () => {
  const day = (date: string, plays: number) => ({ date, plays, listenedMs: 0 });
  // A busy day hides all others behind it: the quiet ones come in one piece.
  assert.deepEqual(
    coverPages([
      day('2026-12-01', 70),
      day('2026-12-05', 0),
      day('2026-12-20', 4),
      day('2026-12-24', 450),
    ]),
    [{ offset: 450, limit: 34 }],
  );
  // Busy months are far from each other.
  assert.deepEqual(
    coverPages([day('2026-10-01', 900), day('2026-11-01', 800), day('2026-12-01', 500)]),
    [
      { offset: 500, limit: 30 },
      { offset: 1300, limit: 30 },
    ],
  );
  assert.deepEqual(coverPages([day('2026-12-23', 90), day('2026-12-24', 60)]), []);
});

test('without the server the week is counted from the entries', () => {
  // A Friday, by the clock of the computer.
  const friday = new Date(2026, 10, 27, 22, 30);
  const { week, stats } = countListening(
    [entry({ playedAt: friday.toISOString() })],
    'week',
    friday.getTime() + HOUR,
  );
  assert.equal(stats.plays, 1);
  assert.deepEqual(busiestHour(week), { day: 4, hour: 22, plays: 1 });
  assert.equal(busiestHour(countListening([], 'all').week), null);
});
