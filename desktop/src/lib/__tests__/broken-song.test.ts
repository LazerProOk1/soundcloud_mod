import assert from 'node:assert/strict';
import { after, before, beforeEach, type TestContext, test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import type { Track } from '../../stores/player.ts';

// The real player and queue; only the native side and the disk are replaced.
const song = (id: number) =>
  ({
    id,
    urn: `soundcloud:tracks:${id}`,
    title: `Song ${id}`,
    duration: 60_000,
    user: {},
  }) as Track;
const native = {
  listeners: new Map<string, (event: { payload: unknown }) => void>(),
  asked: [] as [command: string, args: unknown][],
  answers: {
    audio_load_file: { duration_secs: 60 },
    track_remove_cached: true,
    track_get_cache_info: { path: '/song', bytes: 1, codec: null, source: null, secs: null },
  } as Record<string, unknown>,
  session: null as string | null,
  /** What the server and the catalogue of covers answer about the song that plays. */
  fresh: null as unknown,
  cover: null as unknown,
};
const modules: Record<string, string> = {
  '@tauri-apps/api/event':
    'export const listen=async(name,cb)=>{t.listeners.set(name,cb);return()=>{}},emit=async()=>{}',
  './diagnostics':
    'export const trackAsync=(_,p)=>p,logHttpFailure=()=>{},logHttpError=()=>{},trackedInvoke=async(command,args)=>{t.asked.push([command,args]);const a=t.answers[command];if(a instanceof Error)throw a;return a??null}',
  './api':
    'export * from "/src/lib/api.ts";export const getSessionId=()=>t.session,api=async()=>t.fresh',
  './artwork-fallback': 'export const findMissingArtwork=async()=>t.cover',
};
const storage = fileURLToPath(
  new URL('../../../tests/independent/volatile-storage.ts', import.meta.url),
);
let server: Awaited<ReturnType<typeof createServer>>;
let player: typeof import('../../stores/player.ts').usePlayerStore;
let seek: typeof import('../audio.ts').seek;
let getCurrentTime: typeof import('../audio.ts').getCurrentTime;
let settings: typeof import('../../stores/settings.ts').useSettingsStore;
let useAppStatusStore: typeof import('../../stores/app-status.ts').useAppStatusStore;
let library: typeof import('../../stores/library-local.ts').useLibraryLocalStore;

before(async () => {
  Object.assign(globalThis, {
    __brokenSong: native,
    window: { __TAURI_INTERNALS__: { invoke: async () => null }, addEventListener: () => {} },
    fetch: () => Promise.reject(Error('No network in tests')),
    Image: class {},
  });
  server = await createServer({
    configFile: false,
    logLevel: 'silent',
    appType: 'custom',
    define: { __APP_VERSION__: '"test"' },
    ssr: { noExternal: [/^@tauri-apps/] },
    server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true },
    plugins: [
      {
        name: 'native-side',
        enforce: 'pre',
        resolveId: (id) =>
          id.endsWith('/tauri-storage')
            ? storage
            : Object.hasOwn(modules, id)
              ? `\0native:${id}`
              : null,
        load: (id) =>
          id.startsWith('\0native:')
            ? `const t=globalThis.__brokenSong;\n${modules[id.slice(8)]}`
            : null,
      },
    ],
  });
  (await server.ssrLoadModule('/src/lib/proxy.ts')).proxyKnown();
  ({ usePlayerStore: player } = await server.ssrLoadModule('/src/stores/player.ts'));
  ({ useSettingsStore: settings } = await server.ssrLoadModule('/src/stores/settings.ts'));
  ({ useAppStatusStore } = await server.ssrLoadModule('/src/stores/app-status.ts'));
  ({ useLibraryLocalStore: library } = await server.ssrLoadModule('/src/stores/library-local.ts'));
  ({ seek, getCurrentTime } = await server.ssrLoadModule('/src/lib/audio.ts'));
});
after(() => server?.close());

const ended = (broke: boolean) => native.listeners.get('audio:ended')!({ payload: broke });
const playing = () => player.getState().currentTrack?.id;
const loaded = async () => {
  while (!player.getState().isBuffering) await setTimeout(5);
  while (player.getState().isBuffering) await setTimeout(5);
};

/** The first of two new songs plays, and the listener has just moved to its middle. */
let first = 1;
beforeEach(async () => {
  first += 2;
  player.setState(player.getInitialState(), true);
  useAppStatusStore.setState({ navigatorOnline: true });
  player.getState().play(song(first), [song(first), song(first + 1)]);
  await loaded();
  seek(30);
  native.asked.length = 0;
});

test('an end that comes too early after a seek is not believed', () => {
  ended(false);
  assert.equal(playing(), first);
  assert.deepEqual(native.asked, []);
});

test('a broken file is downloaded again and goes on from the same place', async () => {
  ended(true);
  await loaded();
  const urn = song(first).urn;
  const steps = native.asked.filter(([command]) =>
    ['track_remove_cached', 'audio_load_file', 'audio_seek'].includes(command),
  );
  assert.deepEqual(steps, [
    ['track_remove_cached', { urn }],
    ['audio_load_file', { path: '/song', cacheKey: urn, startPaused: false }],
    ['audio_seek', { position: 30 }],
  ]);
  assert.equal(playing(), first);
});

test('a file that is broken again is left for the next song, even on repeat', async () => {
  player.setState({ repeat: 'one' });
  ended(true);
  await loaded();
  ended(true);
  assert.equal(playing(), first + 1);
  assert.equal(player.getState().isPlaying, true);
});

/** Three songs of one album; the first one is ten seconds from its end. */
async function albumNearItsEnd(id: number) {
  const songs = [id, id + 1, id + 2].map(
    (n) =>
      ({ ...song(n), publisher_metadata: { album_title: 'Album' }, user: { urn: 'a' } }) as Track,
  );
  player.getState().play(songs[0], songs);
  await loaded();
  native.asked.length = 0;
  await tickAt(50);
  return songs;
}
const tickAt = async (payload: number) => {
  native.listeners.get('audio:tick')!({ payload });
  await setTimeout(20);
};
const advanced = (key: string) =>
  native.listeners.get('audio:advanced')!({ payload: { key, duration_secs: 61 } });
const askedFor = (...commands: string[]) =>
  native.asked.filter(([command]) => commands.includes(command));

test('an album goes on with the song that was opened ahead', async () => {
  const songs = await albumNearItsEnd(700);
  await tickAt(50.1);
  assert.deepEqual(askedFor('audio_set_next'), [
    ['audio_set_next', { path: '/song', cacheKey: songs[1].urn }],
  ]);
  advanced(songs[1].urn);
  assert.equal(playing(), 701);
  assert.equal(player.getState().isBuffering, false);
  assert.ok(getCurrentTime() < 0.1);
  await tickAt(51);
  assert.equal(askedFor('audio_set_next').length, 2, 'the third one is opened too');
  assert.deepEqual(askedFor('audio_load_file', 'audio_stop', 'audio_pause'), []);
});

test('a song that is not to follow is taken back', async () => {
  const songs = await albumNearItsEnd(710);

  player.setState({ repeat: 'one' });
  await tickAt(50.1);
  assert.equal(askedFor('audio_clear_next').length, 1);
  player.setState({ repeat: 'off' });
  await tickAt(50.2);
  assert.equal(askedFor('audio_set_next').length, 2);
  // Too late to take it back: the song that was put in between plays all the same.
  player.getState().addToQueueNext([song(719)]);
  advanced(songs[1].urn);
  await loaded();
  assert.equal(playing(), 719);
  assert.equal(askedFor('audio_stop').length > 0, true);
  assert.equal(askedFor('audio_load_file').length, 1);
});

test('only songs of one album, and without a transition between them, are joined', async () => {
  seek(0);
  await tickAt(50);
  assert.deepEqual(askedFor('audio_set_next'), []);
  settings.setState({ crossfadeKeepAlbums: false });
  await albumNearItsEnd(730);
  settings.setState({ crossfadeKeepAlbums: true });
  assert.deepEqual(askedFor('audio_set_next'), []);
});

/** The next song is not on the disk and plays while it downloads. Returns what lets it begin. */
function streams(t: TestContext) {
  const { answers } = native;
  const { track_get_cache_info: saved } = answers;
  const stream = Promise.withResolvers<unknown>();
  answers.track_get_cache_info = null;
  answers.track_ensure_cached = new Promise(() => {});
  answers.audio_load_stream = stream.promise;
  t.after(() => {
    answers.track_get_cache_info = saved;
    delete answers.track_ensure_cached;
    delete answers.audio_load_stream;
  });
  return () => stream.resolve({ streaming: true, duration_secs: 60 });
}

test('the time stands while a song loads, so the lyrics do not run over silence', async (t) => {
  const begins = streams(t);
  player.getState().play(song(800), [song(800)]);
  await setTimeout(150);
  assert.equal(getCurrentTime(), 0);
  begins();
  await loaded();
  assert.ok(getCurrentTime() < 0.1);
});

test('the bar of a download is gone once the song plays, whatever is reported later', async (t) => {
  const begins = streams(t);
  const { urn } = song(801);
  const report = (progress: number) =>
    native.listeners.get('track:download-progress')!({ payload: { urn, progress } });
  const shown = () => player.getState().downloadProgress;
  player.getState().play(song(801), [song(801)]);
  while (shown() === null) await setTimeout(5);
  report(0.4);
  assert.equal(shown(), 0.4);
  begins();
  await loaded();
  report(0.96);
  assert.equal(shown(), null);
});

test('the clock runs evenly although the engine tells its place in steps', (t) => {
  const from = performance.now();
  let passed = 0;
  t.mock.method(performance, 'now', () => from + passed);
  const tell = (payload: number) => native.listeners.get('audio:tick')?.({ payload });
  // The sound goes to the sound card 43 ms at a time.
  const place = () => 30 + (Math.floor(passed / 43) * 43) / 1000;
  let last = getCurrentTime();
  let quickest = 0;
  for (passed = 5; passed <= 4000; passed += 5) {
    if (passed % 55 === 0) tell(place());
    const now = getCurrentTime();
    assert.ok(now > last, `${last} -> ${now} after ${passed} ms`);
    quickest = Math.max(quickest, now - last);
    last = now;
  }
  assert.ok(Math.abs(last - place()) < 0.045);
  assert.ok(quickest < 0.006);

  // The engine stands: so does the clock, a moment later.
  passed += 400;
  const stood = getCurrentTime();
  assert.ok(stood - last < 0.2);
  passed += 1000;
  assert.equal(getCurrentTime(), stood);

  tell(50);
  assert.equal(getCurrentTime(), 50);
});

test('without the internet a broken file is kept and the next song plays', () => {
  useAppStatusStore.setState({ navigatorOnline: false });
  ended(true);
  assert.equal(playing(), first + 1);
  assert.ok(!native.asked.some(([command]) => command === 'track_remove_cached'));
});

for (const [name, status] of [
  ['in the offline mode', { offlineBypass: true }],
  ['without the internet', { navigatorOnline: false }],
] as const) {
  test(`a file that did not open ${name} stays on the disk, and the next song plays`, async () => {
    const { answers } = native;
    const opens = answers.audio_load_file;
    useAppStatusStore.setState(status);
    answers.audio_load_file = Error('Failed to read /song: Input/output error');
    const [bad, good] = [song(900), song(901)];
    player.getState().play(bad, [bad, good]);
    while (playing() !== good.id) await setTimeout(5);
    answers.audio_load_file = opens;
    await loaded();
    assert.ok(!native.asked.some(([command]) => command === 'track_remove_cached'));
    useAppStatusStore.setState({ offlineBypass: false, navigatorOnline: true });
  });
}

for (const own of [null, 'https://covers.invalid/own.jpg']) {
  test(`a cover found late leaves the newer title and length, ${own ? 'and the own cover' : 'and is shown'}`, async () => {
    const found = 'https://covers.invalid/found.jpg';
    const cover = Promise.withResolvers<string>();
    const preview = { ...song(own ? 910 : 911), title: 'Preview', duration: 30_000 };
    native.session = 'fixture';
    native.fresh = { ...preview, title: 'Full', duration: 173_400, artwork_url: own };
    native.cover = cover.promise;
    player.getState().play(preview, [preview]);
    const shown = () => player.getState().currentTrack;
    while (shown()?.title !== 'Full') await setTimeout(5);
    cover.resolve(found);
    await setTimeout(50);
    native.session = native.fresh = native.cover = null;
    assert.equal(shown()?.title, 'Full');
    assert.equal(shown()?.duration, 173_400);
    assert.equal(shown()?.artwork_url, own ?? found);
  });
}

test('the sound an artist has exchanged is downloaded anew before it plays', async () => {
  const { answers } = native;
  const kept = answers.track_get_cache_info as object;
  // The storage kept forty seconds of a song that lasts a minute now.
  answers.track_get_cache_info = { ...kept, source: 'storage', secs: 40 };
  const other = song(first + 1);
  player.getState().play(other, [other]);
  await loaded();
  answers.track_get_cache_info = kept;
  const steps = native.asked.filter(([command]) =>
    ['track_remove_cached', 'audio_load_file'].includes(command),
  );
  assert.deepEqual(steps[0], ['track_remove_cached', { urn: other.urn }]);
});

/** These songs play from the first one on; nobody has moved to another place in it. */
async function listen(...songs: Track[]) {
  player.getState().play(songs[0], songs);
  await loaded();
  native.asked.length = 0;
}

test('a song that is over gives way to the next, and after the last one come related songs', async () => {
  await listen(song(920), song(921));
  ended(false);
  assert.equal(playing(), 921);
  await loaded();
  native.fresh = { collection: [song(921), song(922)] };
  ended(false);
  while (playing() !== 922) await setTimeout(5);
  native.fresh = null;
  assert.equal(player.getState().isPlaying, true);
});

test('a song on repeat begins anew, and the queue stays where it is', async () => {
  await listen(song(925), song(926));
  player.setState({ repeat: 'one' });
  ended(false);
  await loaded();
  assert.equal(playing(), 925);
  assert.equal(askedFor('audio_load_file').length, 1);
});

test('a jump to the last second of a song ends in the next one', async () => {
  await listen(song(930), song(931));
  seek(1000);
  // Not past the end: the engine would call the song over at once.
  assert.deepEqual(askedFor('audio_seek'), [['audio_seek', { position: 59.85 }]]);
  ended(false);
  assert.equal(playing(), 930, 'the end came together with the jump: it is looked at once more');
  while (playing() !== 931) await setTimeout(20);
});

test('a song that no source has is passed over, and the music stops at the last one', async (t) => {
  const { answers } = native;
  const { track_get_cache_info: saved } = answers;
  Object.assign(answers, {
    track_get_cache_info: null,
    track_ensure_cached: Error('HTTP 404'),
    track_cache_from_fallback: Error('Nothing was found'),
  });
  t.after(() => {
    answers.track_get_cache_info = saved;
    delete answers.track_ensure_cached;
    delete answers.track_cache_from_fallback;
  });
  settings.setState({
    musicSources: [
      { id: 'soundcloud', enabled: true },
      { id: 'youtube', enabled: true },
    ],
  });
  const sourcesOf = (urn: string) =>
    askedFor('track_ensure_cached', 'track_cache_from_fallback')
      .filter(([, args]) => (args as { urn: string }).urn === urn)
      .map(([command]) => command);
  const [gone, last] = [song(940), song(941)];
  native.asked.length = 0;
  player.getState().play(gone, [gone, last]);
  while (player.getState().isPlaying) await setTimeout(5);
  assert.equal(playing(), last.id);
  const all = ['track_ensure_cached', 'track_ensure_cached', 'track_cache_from_fallback'];
  assert.deepEqual(sourcesOf(gone.urn), all, 'SoundCloud, its mirror, then another site');
  // Both refused it a moment ago: the other site is asked first, and SoundCloud only once.
  native.asked.length = 0;
  player.getState().play(gone, [gone]);
  while (player.getState().isPlaying) await setTimeout(5);
  assert.deepEqual(sourcesOf(gone.urn), ['track_cache_from_fallback', 'track_ensure_cached']);
});

test('a transition begins once, and the end of the leaving song moves nothing', async (t) => {
  const { crossfadeDuration } = settings.getState();
  settings.setState({ crossfadeDuration: 5, crossfadeSmart: false });
  t.after(() => settings.setState({ crossfadeDuration, crossfadeSmart: true }));
  await listen(song(950), song(951), song(952));
  await tickAt(54.9);
  assert.equal(playing(), 950);
  native.listeners.get('audio:tick')!({ payload: 55.1 });
  native.listeners.get('audio:tick')!({ payload: 55.15 });
  ended(false);
  await loaded();
  assert.equal(playing(), 951);
  assert.deepEqual(
    askedFor('audio_set_handoff_fade').map(([, args]) => (args as { ms: number }).ms),
    [4900],
  );
  // The leaving song fades out by itself.
  assert.deepEqual(askedFor('audio_stop'), []);
});

/** Songs by these artists, one after another; the artist `x` is not to be played unasked. */
async function listenWithUnwanted(t: TestContext, first: number, ...artists: string[]) {
  library.setState({ blockedArtists: [{ ids: ['x'], name: 'X' }] });
  t.after(() => library.setState({ blockedArtists: [] }));
  await listen(
    ...artists.map((urn, i) => ({ ...song(first + i), user: { urn } }) as unknown as Track),
  );
}

test('an unwanted song is passed over when it comes next and plays when it is picked', async (t) => {
  await listenWithUnwanted(t, 960, 'a', 'x', 'a', 'x', 'x', 'x');
  ended(false);
  await loaded();
  assert.equal(playing(), 962);
  assert.equal(askedFor('audio_load_file').length, 1, 'the unwanted one is not even loaded');
  player.getState().playFromQueue(4);
  await loaded();
  assert.equal(playing(), 964);
  // Its artist was asked for, so the next song of theirs is wanted too: an album goes on.
  ended(false);
  await loaded();
  assert.equal(playing(), 965);
});

test('two unwanted songs in a row are both passed over', async (t) => {
  await listenWithUnwanted(t, 970, 'a', 'x', 'x', 'a');
  ended(false);
  await loaded();
  assert.equal(playing(), 973);
});

test('an unwanted song right behind the playing one plays when it is picked', async (t) => {
  await listenWithUnwanted(t, 980, 'a', 'x', 'a');
  player.getState().playFromQueue(1);
  await loaded();
  assert.equal(playing(), 981);
  // The same list, clicked on its page and not in the queue.
  await listenWithUnwanted(t, 985, 'a', 'x', 'a');
  const { queue } = player.getState();
  player.getState().play(queue[1], queue);
  await loaded();
  assert.equal(playing(), 986);
});

test('an unwanted artist who was asked for goes on behind a song that is disliked', async (t) => {
  await listenWithUnwanted(t, 990, 'x', 'x', 'x');
  const { queue } = player.getState();
  const { setDislikedUrn } = await server.ssrLoadModule('/src/lib/dislikes.ts');
  setDislikedUrn(queue[1].urn, true);
  ended(false);
  await loaded();
  assert.equal(playing(), 992);
});
