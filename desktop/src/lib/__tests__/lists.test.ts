import assert from 'node:assert/strict';
import test from 'node:test';
import type { Track } from '../../stores/player.ts';
import { historyDayName, historyDays } from '../history.ts';
import { listArtists } from '../list-artists.ts';

const track = (urn: string, username: string) =>
  ({
    urn,
    title: urn,
    duration: 1,
    artwork_url: `${urn}.jpg`,
    user: { username, avatar_url: `${username}.png` },
  }) as unknown as Track;

test('history is split into days, latest first', () => {
  const at = (day: number, hour: number) => new Date(2026, 5, day, hour).getTime();
  const days = historyDays(
    [track('a', 'x'), track('c', 'y'), track('b', 'x')],
    new Map([
      ['a', at(10, 23)],
      ['b', at(10, 1)],
      ['c', at(9, 23)],
    ]),
  );
  assert.deepEqual(
    days.map(({ day, tracks }) => [new Date(day).getDate(), tracks.map((tr) => tr.urn)]),
    [
      [10, ['a', 'b']],
      [9, ['c']],
    ],
  );
});

test('days are called today, yesterday, then by their weekday', () => {
  const now = new Date(2026, 5, 10, 0, 30).getTime();
  const name = (day: number) =>
    historyDayName(new Date(2026, 5, day).getTime(), 'en', (key) => key, now);
  assert.equal(name(10), 'library.today');
  assert.equal(name(9), 'library.yesterday');
  assert.equal(name(8), 'Monday');
});

test('artists of a list: most tracks first, singles left out, case ignored', () => {
  const found = listArtists(
    [
      track('1', 'Solo'),
      track('2', 'Duo'),
      track('3', 'Trio'),
      track('4', 'trio'),
      track('5', 'DUO'),
      track('6', 'Trio'),
    ],
    (t) => t.user.username,
  );
  assert.deepEqual(
    found.map((a) => [a.name, a.count, a.picture]),
    [
      ['Trio', 3, 'Trio.png'],
      ['Duo', 2, 'Duo.png'],
    ],
  );
});
