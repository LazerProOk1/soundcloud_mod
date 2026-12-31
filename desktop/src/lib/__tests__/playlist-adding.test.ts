/**
 * A song gets into an own playlist in two ways: from a window of the app and by a global shortcut.
 * SoundCloud drops every track that a write does not name, so both have to keep the same promises.
 */
import assert from 'node:assert/strict';
import { after, before, beforeEach } from 'node:test';
import type { Track } from '../../stores/player.ts';
import { type Asked, accountUrn, app, later, Refusal, settled, startApp } from './fixtures/app.ts';
import { withKnownBugs } from './fixtures/known-bugs.ts';

const LIST = 'soundcloud:playlists:8';
const urn = (id: number) => `soundcloud:tracks:${id}`;
const range = (n: number) => Array.from({ length: n }, (_, i) => urn(i + 1));

/** The playlist as SoundCloud has it. */
const cloud = {
  owner: accountUrn('anna'),
  tracks: [] as string[],
  /** Tracks that are closed in this country: a request has to ask for them by name. */
  closed: new Set<string>(),
  /** The server has read only so many of them, and says so. */
  known: null as number | null,
  version: 1,
  /** Called before an answer; it may change the playlist, refuse or wait. */
  meanwhile: (_asked: Asked): unknown => undefined,
  /** The part of an answer that is spoiled. */
  spoil: {} as { header?: object; page?: object },
  answer: async (asked: Asked) => {
    await cloud.meanwhile(asked);
    const { pathname, searchParams } = new URL(asked.path, 'https://cloud.invalid');
    const [, kind, id, part] = pathname.split('/').map(decodeURIComponent);
    assert.deepEqual([kind, id], ['playlists', LIST]);
    if (asked.method === 'PUT') {
      const { playlist } = asked.body as { playlist: { tracks: { urn: string }[] } };
      cloud.tracks = playlist.tracks.map((track) => track.urn);
      cloud.version++;
      return {};
    }
    const listed = cloud.tracks.slice(0, cloud.known ?? cloud.tracks.length);
    if (!part)
      return {
        urn: LIST,
        title: 'Mine',
        user: { urn: cloud.owner },
        track_count: listed.length,
        last_modified: `version ${cloud.version}`,
        ...cloud.spoil.header,
      };
    const all = searchParams.get('access')?.includes('blocked');
    const shown = listed.filter((it) => all || !cloud.closed.has(it));
    const [page, limit] = [Number(searchParams.get('page')), Number(searchParams.get('limit'))];
    return {
      collection: shown.slice(page * limit, (page + 1) * limit).map((it) => ({ urn: it })),
      page,
      page_size: limit,
      has_more: (page + 1) * limit < shown.length,
      sync: cloud.known === null ? null : { status: 'refreshing', lastCompletedAt: null },
      ...cloud.spoil.page,
    };
  },
};

let running: Awaited<ReturnType<typeof startApp>>;
let append: typeof import('../playlist-append.ts').appendToOwnedPlaylist;
let shortcuts: typeof import('../global-shortcut-runtime.ts');
let player: typeof import('../../stores/player.ts').usePlayerStore;
let press = () => {};

before(async () => {
  Object.assign(globalThis, { document: { hasFocus: () => false, addEventListener: () => {} } });
  app.invoke = async (command, args) => {
    if (command === 'register_playback_shortcut') {
      const { pressed } = args as { pressed: { onmessage: () => void } };
      press = () => pressed.onmessage();
    }
    return command === 'begin_playback_shortcuts';
  };
  running = await startApp();
  ({ appendToOwnedPlaylist: append } = await running.load<typeof import('../playlist-append.ts')>(
    '/src/lib/playlist-append.ts',
  ));
  shortcuts = await running.load('/src/lib/global-shortcut-runtime.ts');
  ({ usePlayerStore: player } =
    await running.load<typeof import('../../stores/player.ts')>('/src/stores/player.ts'));
  await shortcuts.restoreGlobalShortcuts();
  await shortcuts.setGlobalShortcut('playlist', 'Ctrl+Alt+P');
});
after(async () => {
  await running?.close();
});
beforeEach(async () => {
  await running.signIn('anna');
  Object.assign(cloud, {
    owner: accountUrn('anna'),
    tracks: [],
    closed: new Set(),
    known: null,
    version: 1,
    meanwhile: () => undefined,
    spoil: {},
  });
  app.answer = cloud.answer;
  app.toasts = [];
  shortcuts.setShortcutDestination({
    urn: LIST,
    title: 'Mine',
    user: { urn: cloud.owner },
  } as never);
});

type Outcome = 'added' | 'already there' | 'failed';
/** Every way to add a song; `rejected` tells that nothing was promised to be written. */
const WAYS: Record<string, (song: string) => Promise<Outcome>> = {
  window: (song) =>
    append(LIST, [song]).then(
      (done) => (done === 'added' ? 'added' : 'already there'),
      () => 'failed',
    ),
  shortcut: async (song) => {
    player.setState({ currentTrack: { urn: song, title: song } as Track });
    const shown = app.toasts.length;
    press();
    for (let i = 0; i < 200 && app.toasts.length === shown; i++) await settled();
    const said: Record<string, Outcome> = {
      'success: shortcuts.added': 'added',
      'success: shortcuts.alreadyAdded': 'already there',
      'error: shortcuts.actionFailed': 'failed',
      'error: shortcuts.playlistMissing': 'failed',
    };
    return said[app.toasts[shown]] ?? assert.fail(`said: ${app.toasts[shown]}`);
  },
};

const check = withKnownBugs({
  'addToDestination does not ask for closed tracks and never adds to a playlist that has one': [
    'shortcut: tracks that are closed here stay in the playlist',
  ],
  'addToDestination does not look whether the server has read the whole playlist, and cuts it': [
    'shortcut: a playlist the server has not read to its end is left alone',
  ],
  'addToDestination does not know the limit of 500 tracks': [
    'shortcut: 500 tracks are the most there can be',
  ],
  'addToDestination does not take part in the lock of playlist-append.ts': [
    'two ways at once: no song is lost',
  ],
});

for (const [way, add] of Object.entries(WAYS)) {
  for (const n of [0, 1, 199, 200, 201, 400, 499])
    check(`${way}: a song goes to the end of ${n} tracks`, async () => {
      cloud.tracks = range(n);
      assert.equal(await add(urn(999)), 'added');
      assert.deepEqual(cloud.tracks, [...range(n), urn(999)]);
      assert.equal(app.writes().length, 1);
    });

  check(`${way}: a song that is there is not added, wherever it stands`, async () => {
    for (const place of [1, 200, 201, 250]) {
      cloud.tracks = range(250);
      assert.equal(await add(urn(place)), 'already there');
    }
    assert.deepEqual(app.writes(), []);
  });

  check(`${way}: copies that the listener keeps stay, in their order`, async () => {
    cloud.tracks = [urn(3), urn(1), urn(3), urn(2), urn(1)];
    assert.equal(await add(urn(9)), 'added');
    assert.deepEqual(cloud.tracks, [urn(3), urn(1), urn(3), urn(2), urn(1), urn(9)]);
  });

  check(`${way}: tracks that are closed here stay in the playlist`, async () => {
    cloud.tracks = range(5);
    cloud.closed = new Set([urn(2), urn(5)]);
    assert.equal(await add(urn(9)), 'added');
    assert.deepEqual(cloud.tracks, [...range(5), urn(9)]);
  });

  check(`${way}: a playlist the server has not read to its end is left alone`, async () => {
    cloud.tracks = range(30);
    cloud.known = 10;
    assert.equal(await add(urn(99)), 'failed');
    assert.deepEqual(cloud.tracks, range(30));
  });

  check(`${way}: 500 tracks are the most there can be`, async () => {
    cloud.tracks = range(500);
    assert.equal(await add(urn(999)), 'failed');
    assert.deepEqual(app.writes(), []);
    assert.equal(await add(urn(500)), 'already there');
  });

  for (const [change, edit] of [
    ['a track is added', () => cloud.tracks.push(urn(77))],
    ['a track is removed', () => cloud.tracks.pop()],
    ['the order is changed', () => cloud.tracks.reverse()],
  ] as const)
    for (const moment of ['page=0', 'page=1'])
      check(`${way}: ${change} elsewhere after ${moment}: nothing is written`, async () => {
        cloud.tracks = range(230);
        let done = false;
        cloud.meanwhile = ({ path }) => {
          // The change comes when the page has been given: before the next request.
          if (done) return;
          if (app.asked.some((it) => it.path.includes(moment)) && !path.includes(moment)) {
            done = true;
            edit();
            cloud.version++;
          }
        };
        assert.equal(await add(urn(999)), 'failed');
        assert.ok(done);
        assert.deepEqual(app.writes(), []);
      });

  for (const [spoiled, spoil] of [
    ['another playlist', { header: { urn: 'soundcloud:playlists:9' } }],
    ['the playlist of somebody else', { header: { user: { urn: accountUrn('boris') } } }],
    ['no owner', { header: { user: undefined } }],
    ['no number of tracks', { header: { track_count: null } }],
    ['a negative number of tracks', { header: { track_count: -1 } }],
    ['more tracks than are given', { header: { track_count: 4 } }],
    ['fewer tracks than are given', { header: { track_count: 2 } }],
    ['no time of the last change', { header: { last_modified: null } }],
    ['another page', { page: { page: 7 } }],
    ['no word about more pages', { page: { has_more: undefined } }],
    ['pages without an end', { page: { has_more: true } }],
    ['no list', { page: { collection: null } }],
    ['a hole in the list', { page: { collection: [{ urn: urn(1) }, null, { urn: urn(3) }] } }],
    [
      'a user in the list',
      { page: { collection: [{ urn: urn(1) }, { urn: urn(2) }, { urn: 'x' }] } },
    ],
  ] as const)
    check(`${way}: an answer with ${spoiled} writes nothing`, async () => {
      cloud.tracks = range(3);
      cloud.spoil = spoil;
      assert.equal(await add(urn(9)), 'failed');
      assert.deepEqual(app.writes(), []);
    });

  for (const at of ['header', 'page', 'second header'])
    check(`${way}: a ${at} that does not come writes nothing`, async () => {
      cloud.tracks = range(3);
      let headers = 0;
      cloud.meanwhile = ({ path }) => {
        const now = path.includes('/tracks') ? 'page' : headers++ ? 'second header' : 'header';
        if (now === at) throw new Refusal(500);
      };
      assert.equal(await add(urn(9)), 'failed');
      assert.deepEqual(app.writes(), []);
    });

  check(`${way}: a write that fails is not sent a second time`, async () => {
    cloud.tracks = range(3);
    cloud.meanwhile = ({ method }) => {
      if (method === 'PUT') throw new Error('Timeout');
    };
    assert.equal(await add(urn(9)), 'failed');
    assert.equal(app.writes().length, 1);
    // And the playlist can be written again.
    cloud.meanwhile = () => undefined;
    assert.equal(await add(urn(9)), 'added');
  });

  check(`${way}: nothing is written when the account changes on the way`, async () => {
    cloud.tracks = range(3);
    const gate = later();
    cloud.meanwhile = ({ path }) => (path.includes('/tracks') ? gate.promise : undefined);
    const adding = add(urn(9)).catch(() => 'failed');
    await settled();
    app.toasts = [];
    await running.signIn('boris');
    gate.resolve(undefined);
    await settled();
    // The shortcut says nothing about it to the new account.
    if (way === 'window') assert.equal(await adding, 'failed');
    else assert.deepEqual(app.toasts, []);
    assert.deepEqual(app.writes(), []);
    assert.deepEqual(cloud.tracks, range(3));
  });
}

check('window: several songs at once, each once and only the new ones', async () => {
  cloud.tracks = range(498);
  await append(LIST, [urn(1), urn(600), urn(600), urn(601)]);
  assert.deepEqual(cloud.tracks.slice(-3), [urn(498), urn(600), urn(601)]);
  // One more than there is room for: none of them is added.
  cloud.tracks = range(499);
  await assert.rejects(append(LIST, [urn(700), urn(701)]), { reason: 'capacity' });
  assert.equal(cloud.tracks.length, 499);
});

check('window: what is not a track or a playlist never reaches the server', async () => {
  for (const songs of [[], ['soundcloud:users:1'], [urn(1), ''], ['soundcloud:tracks:1x']])
    await assert.rejects(append(LIST, songs), { reason: 'unverified' });
  for (const list of ['', 'soundcloud:system-playlists:1', `${LIST}/../9`, 'soundcloud:playlists:'])
    await assert.rejects(append(list, [urn(1)]), { reason: 'unverified' });
  assert.deepEqual(app.asked, []);
});

check('shortcut: pressed twice, it adds the song once', async () => {
  cloud.tracks = range(3);
  const adding = WAYS.shortcut(urn(9));
  press();
  assert.equal(await adding, 'added');
  await settled();
  assert.deepEqual(cloud.tracks, [...range(3), urn(9)]);
  assert.equal(app.writes().length, 1);
});

check('shortcut: the song of the moment of the press is added, not the next one', async () => {
  cloud.tracks = range(3);
  const gate = later();
  cloud.meanwhile = () => gate.promise;
  const adding = WAYS.shortcut(urn(9));
  player.setState({ currentTrack: { urn: urn(10) } as Track });
  gate.resolve(undefined);
  await adding;
  assert.deepEqual(cloud.tracks, [...range(3), urn(9)]);
});

check('shortcut: another playlist chosen on the way stops the write to the first', async () => {
  cloud.tracks = range(3);
  const gate = later();
  cloud.meanwhile = ({ path }) => (path.includes('/tracks') ? gate.promise : undefined);
  const adding = WAYS.shortcut(urn(9));
  await settled();
  shortcuts.setShortcutDestination(null);
  gate.resolve(undefined);
  assert.equal(await adding, 'failed');
  assert.deepEqual(app.writes(), []);
});

check('shortcut: a playlist chosen by one account is not there for another', async () => {
  await running.signIn('boris');
  assert.equal(await WAYS.shortcut(urn(9)), 'failed');
  assert.deepEqual(app.asked, []);
});

check('two ways at once: no song is lost', async () => {
  cloud.tracks = range(3);
  const gate = later();
  cloud.meanwhile = ({ method }) => (method === 'PUT' ? gate.promise : undefined);
  const both = [WAYS.window(urn(8)), WAYS.shortcut(urn(9))];
  await settled();
  gate.resolve(undefined);
  const said = await Promise.all(both);
  // One of them may refuse, but what was called added has to be there.
  const promised = [urn(8), urn(9)].filter((_, i) => said[i] === 'added');
  assert.ok(promised.length > 0);
  for (const song of [...range(3), ...promised]) assert.ok(cloud.tracks.includes(song), song);
});

check.done();
