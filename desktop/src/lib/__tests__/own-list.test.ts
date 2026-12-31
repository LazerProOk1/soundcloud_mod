import assert from 'node:assert/strict';
import { test } from 'node:test';
import { joinOwnList, withoutTakenBack } from '../own-list.ts';

const songs = (names: string, from = 'site') => [...names].map((urn) => ({ urn, from }));
const names = (items: { urn: string }[]) => items.map((item) => item.urn).join('');
const join = (known: Partial<Parameters<typeof joinOwnList>[0]>) => {
  const { items, onlySite } = joinOwnList({
    server: [],
    whole: true,
    site: null,
    kept: [],
    onlySite: [],
    ...known,
  });
  return [names(items), onlySite.join('')];
};

test('new likes of the site are added, ones the server has forgotten do not come back', () => {
  // "c" and "e" were unliked in the app, and SoundCloud never heard of it.
  const likes = { site: songs('abcde'), serverLeads: true };
  assert.deepEqual(join({ ...likes, server: songs('bd') }), ['abd', 'a']);
  assert.deepEqual(join(likes), ['abcde', 'abcde']);
  // The server knows little of playlists: whatever the site has is shown.
  assert.deepEqual(join({ server: songs('bd'), site: songs('abcde') }), ['abcde', 'ace']);
});

test('the end of a long list, which the server leaves out, comes from the site', () => {
  const site = Array.from({ length: 1400 }, (_, i) => ({ urn: `${i}`, from: 'site' }));
  const read = (server: typeof site) =>
    joinOwnList({ server, whole: true, site, kept: [], onlySite: [], serverLeads: true });
  assert.equal(read(site.slice(3, 1003)).items.length, 1400);
  // The list of the server is one shorter right after an unlike.
  const { items, onlySite } = read(site.slice(3, 1003).filter((song) => song.urn !== '500'));
  assert.equal(items.length, 1399);
  assert.equal(onlySite.length, 400);
});

test('a long list read from the site once stays whole where the site is closed', () => {
  const all = Array.from({ length: 1405 }, (_, i) => ({ urn: `${i}` }));
  let copy = { items: all.slice(5), onlySite: all.slice(1005).map((song) => song.urn) };
  // Five new likes, one at a time: each pushes the last song out of what the server gives.
  for (let first = 4; first >= 0; first--) {
    copy = joinOwnList({
      server: all.slice(first, first + 1000),
      whole: true,
      site: null,
      kept: copy.items,
      onlySite: copy.onlySite,
    });
  }
  assert.deepEqual(copy.items, all);
  // A short list has no such end: what the server has no more was removed on another device.
  const short = { server: songs('ab'), kept: songs('abc') };
  assert.deepEqual(join(short), ['ab', '']);
});

test('a new like stands first although SoundCloud never hears of it', () => {
  const likes = { site: songs('abcd'), serverLeads: true };
  // "c" was liked anew in the app: it must not take "x" and "y" down to its old place.
  assert.deepEqual(join({ ...likes, server: songs('xyczabd') }), ['xyczabd', '']);
  // Likes made on the site are news, and stay where they were shown when others come after them.
  const news = { ...likes, site: songs('nabcd') };
  assert.deepEqual(join({ ...news, server: songs('xcabd') }), ['nxcabd', 'n']);
  const kept = songs('nxcabd');
  assert.deepEqual(join({ ...news, server: songs('yxcabd'), kept, onlySite: ['n'] }), [
    'ynxcabd',
    'n',
  ]);
});

test('a like made in the app stays while the site does not know it', () => {
  assert.deepEqual(join({ server: songs('xbyd'), site: songs('abd') }), ['axbyd', 'a']);
  assert.deepEqual(join({ server: songs('bz'), site: songs('ab') }), ['abz', 'a']);
});

test('where the site does not open, the server alone is shown as before', () => {
  assert.deepEqual(join({ server: songs('abc') }), ['abc', '']);
  // "x" was unliked on another device.
  assert.deepEqual(join({ server: songs('abc'), kept: songs('xabc') }), ['abc', '']);
});

test('likes once read from the site outlive a shorter answer of the server', () => {
  const kept = songs('nabcyz');
  assert.deepEqual(join({ server: songs('abc'), kept, onlySite: ['n', 'y', 'z'] }), [
    'nabcyz',
    'nyz',
  ]);
  // The server has caught up with "n", then the listener unliked it elsewhere.
  assert.deepEqual(join({ server: songs('nabc'), kept, onlySite: ['n', 'y'] }), ['nabcy', 'y']);
  assert.deepEqual(join({ server: songs('abc'), kept, onlySite: ['y'] }), ['abcy', 'y']);
});

test('while the server is still answering, nothing that was shown goes away', () => {
  const kept = songs('abcd');
  assert.deepEqual(join({ server: songs('na'), whole: false, kept, onlySite: ['d'] }), [
    'nabcd',
    'd',
  ]);
  assert.deepEqual(join({ whole: false, kept }), ['abcd', '']);
  // The first page has "c" at the top now: it was liked anew.
  assert.deepEqual(join({ server: songs('ca'), whole: false, kept }), ['cabd', '']);
  // What only the site has is noted, or it would be gone once the server is done and the site shut.
  assert.deepEqual(join({ whole: false, kept, site: songs('nab') }), ['nabcd', 'n']);
});

test('a song comes once, and from the server when it has it', () => {
  const { items } = joinOwnList({
    server: [...songs('ab', 'server'), ...songs('b', 'server')],
    whole: true,
    site: songs('cab'),
    kept: [],
    onlySite: [],
  });
  assert.deepEqual(
    items.map((track) => track.urn + track.from),
    ['csite', 'aserver', 'bserver'],
  );
});

test('an unlike in the app holds until SoundCloud knows it, a newer like on the site wins', () => {
  const like = (urn: string, day: number) => ({
    at: `2026-12-${String(day).padStart(2, '0')}T10:00:00Z`,
    item: { urn },
  });
  const at = Date.parse('2026-12-10T10:00:00Z');
  const { items, left } = withoutTakenBack(
    [like('again', 12), like('gone', 9), like('other', 8)],
    [
      { urn: 'gone', at },
      { urn: 'again', at },
      { urn: 'forgotten', at },
    ],
  );
  assert.equal(names(items), 'againother');
  assert.deepEqual(left, [{ urn: 'gone', at }]);
});

/** The same numbers every time, so that a failure can be repeated. */
function dice(seed: number) {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

/** Every mix of what a server, the site and the device may know of ten songs. */
function* worlds({ mixed = false } = {}) {
  for (let seed = 1; seed <= 2000; seed++) {
    const roll = dice(seed);
    const some = (from: string) => {
      const known = songs('abcdefghij', from).filter(() => roll() < 0.6);
      return mixed ? known.sort(() => roll() - 0.5) : known;
    };
    const kept = some('device');
    const known = {
      server: some('server'),
      whole: roll() < 0.6,
      site: roll() < 0.5 ? some('site') : null,
      kept,
      onlySite: kept.filter(() => roll() < 0.3).map((song) => song.urn),
      serverLeads: roll() < 0.5,
    };
    yield { known, told: `seed ${seed}: ${JSON.stringify(known)}` };
  }
}

test('whatever is known, a song comes once, and nothing of the server is left out', () => {
  // The order of the server and of the site need not agree.
  for (const { known, told } of [...worlds(), ...worlds({ mixed: true })]) {
    const { items, onlySite } = joinOwnList(known);
    const urns = items.map((item) => item.urn);
    assert.equal(new Set(urns).size, urns.length, told);
    for (const { urn } of known.server) assert.ok(urns.includes(urn), told);
    // While the server is still answering, nothing that was shown goes away.
    if (!known.whole) for (const { urn } of known.kept) assert.ok(urns.includes(urn), told);
    // Nothing comes from nowhere.
    const all = [...known.server, ...(known.site ?? []), ...known.kept].map((item) => item.urn);
    for (const urn of urns) assert.ok(all.includes(urn), told);
    // What the server has is told by its own object, and is never "only on the site".
    for (const item of items) {
      const given = known.server.find((it) => it.urn === item.urn);
      if (given) assert.equal(item, given, told);
    }
    for (const urn of onlySite) {
      assert.ok(urns.includes(urn), told);
      assert.ok(!known.server.some((it) => it.urn === urn), told);
    }
  }
});

test('a list that is read again without news stays as it was', () => {
  for (const { known, told } of worlds()) {
    const first = joinOwnList(known);
    const again = joinOwnList({ ...known, kept: first.items, onlySite: first.onlySite });
    // Until the server is done, songs that no two lists have in common may still find their place.
    const shown = (items: { urn: string }[]) =>
      known.whole ? names(items) : [...names(items)].sort().join('');
    assert.equal(shown(again.items), shown(first.items), told);
    assert.deepEqual([...again.onlySite].sort(), [...first.onlySite].sort(), told);
  }
});

test('a new like is seen at once, whichever of the two hears of it', () => {
  for (const { known, told } of worlds()) {
    const { items, onlySite } = joinOwnList(known);
    const kept = { kept: items, onlySite };
    const liked = { urn: 'new', from: 'news' };
    const server = joinOwnList({ ...known, ...kept, server: [liked, ...known.server] });
    assert.ok(names(server.items).includes('new'), told);
    if (!known.site) continue;
    const site = joinOwnList({ ...known, ...kept, site: [liked, ...known.site] });
    assert.equal(names(site.items).slice(0, 3), 'new', told);
  }
});

test('a song taken back is hidden only while the site is older than that', () => {
  const at = Date.parse('2026-05-05T12:00:00Z');
  const entry = (urn: string, date: string | null) => ({ at: date, item: { urn } });
  const back = [{ urn: 'a', at, address: 'https://soundcloud.invalid/a' }];
  const read = (date: string | null) => {
    const { items, left } = withoutTakenBack([entry('a', date), entry('b', null)], back);
    return [names(items), left.length];
  };
  assert.deepEqual(read('2026-05-05T11:59:59Z'), ['b', 1]);
  assert.deepEqual(read('2026-05-05T12:00:00Z'), ['b', 1]);
  assert.deepEqual(read('2026-05-05T12:00:01Z'), ['ab', 0]);
  // The site may not say when it was: then it is not news.
  assert.deepEqual(read(null), ['b', 1]);
  // The site has forgotten it: there is nothing to wait for.
  assert.deepEqual(withoutTakenBack([entry('b', null)], back), { items: [{ urn: 'b' }], left: [] });
  assert.deepEqual(withoutTakenBack([], back), { items: [], left: [] });
});
