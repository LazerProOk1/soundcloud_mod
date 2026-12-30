import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';
import { buildProfileBackupPayload, parseProfileBackupPayload } from '../backup-schema.ts';

// Exercise real application modules in Vite, without contacting Tauri, a backend or a CDN.
const hosts = ['https://one.invalid', 'https://two.invalid'];
const state = {
  hosts,
  mac: false,
  disk: new Map<string, string>(),
  reachable: true,
  owner: null as string | null,
  fetch: async (_url: string, _init: RequestInit): Promise<Response> => {
    throw Error('Unexpected request');
  },
  invoke: async (_command: string, _args?: Record<string, unknown>): Promise<unknown> => {
    throw Error('Unexpected command');
  },
};
const modules: Record<string, string> = {
  sonner: 'export const toast={error:()=>{}}',
  './constants':
    'export const API_HOSTS=t.hosts, IMAGE_HOSTS=["https://covers.invalid"], getProxyPort=()=>3080, getServerSecret=()=>"k1"',
  './platform': 'export const isMac=()=>t.mac',
  '@tauri-apps/plugin-http': 'export const fetch=(...args)=>t.fetch(...args)',
  '../stores/app-status':
    'export const useAppStatusStore={getState:()=>({setBackendReachable:b=>t.reachable=b})}',
  './diagnostics':
    'export const trackAsync=(_,p)=>p,logHttpFailure=()=>{},logHttpError=()=>{},trackedInvoke=(...args)=>t.invoke(...args)',
  './auth-recovery': 'export const noteAuthGap=()=>{},noteRateLimit=()=>{},noteSuccess=()=>{}',
  './api': "export {apiRequest as api} from '/src/lib/api-client.ts'",
  '../stores/player': 'export const usePlayerStore=()=>{}',
  '../stores/settings': 'export const useSettingsStore=()=>{}',
  '../stores/auth': 'export const useAuthStore={getState:()=>({ownerUrn:t.owner})}',
  './events': 'export const recordEvent=()=>{}',
  '@tauri-apps/plugin-fs':
    'export const BaseDirectory={AppData:1},exists=async n=>t.disk.has(n),mkdir=async()=>{},readTextFile=async n=>t.disk.get(n),writeTextFile=async(n,v)=>t.disk.set(n,v),remove=async n=>t.disk.delete(n),rename=async(a,b)=>{t.disk.set(b,t.disk.get(a));t.disk.delete(a)}',
};
const listeners = new Map<
  string,
  (e: { target: TestImage; stopPropagation: () => void }) => void
>();
class TestImage {
  value = '';
  style = {
    display: '',
    removeProperty: (_key: string) => {
      this.style.display = '';
    },
  };
  set src(value: string) {
    this.value = value;
  }
  get src() {
    return this.value;
  }
  get currentSrc() {
    return this.src;
  }
  fire(type: string) {
    let stopped = false;
    listeners.get(type)?.({
      target: this,
      stopPropagation: () => {
        stopped = true;
      },
    });
    return stopped;
  }
}
let server: Awaited<ReturnType<typeof createServer>>;
before(async () => {
  Object.assign(globalThis, {
    __reliabilityFixture: state,
    window: { fetch: globalThis.fetch },
    HTMLImageElement: TestImage,
    document: { addEventListener: (type: string, cb: () => void) => listeners.set(type, cb) },
  });
  server = await createServer({
    configFile: false,
    logLevel: 'silent',
    appType: 'custom',
    ssr: { noExternal: ['sonner', '@tauri-apps/plugin-http', '@tauri-apps/plugin-fs'] },
    server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true },
    plugins: [
      {
        name: 'test-boundaries',
        enforce: 'pre',
        resolveId(id) {
          return Object.hasOwn(modules, id) ? `\0fixture:${id}` : null;
        },
        load(id) {
          return id.startsWith('\0fixture:')
            ? `const t=globalThis.__reliabilityFixture;\n${modules[id.slice(9)]}`
            : null;
        },
      },
    ],
  });
  (await server.ssrLoadModule('/src/lib/proxy.ts')).proxyKnown();
});
after(async () => {
  await server?.close();
});
const load = (name: string) => server.ssrLoadModule(`/src/lib/${name}.ts`);

test('direct CDN artwork gets one native-cache retry, including attribute assignment and element reuse', async () => {
  await load('scproxy');
  const img = new TestImage();
  const cover = 'https://i1.sndcdn.com/artworks-123-large.jpg';
  img.value = cover; // setAttribute does not invoke the JS property setter
  assert.equal(img.fire('error'), true, 'component fallback must wait for the retry');
  assert.match(img.src, /^http:\/\/scproxy-\d+\.localhost:3080\/k1\/img\//);
  assert.equal(JSON.parse(atob(decodeURIComponent(img.src.split('/img/')[1])))[0], cover);
  const retryUrl = img.src;
  assert.equal(img.fire('error'), false, 'final failure reaches the component');
  assert.equal(img.src, retryUrl);
  assert.equal(img.style.display, 'none');
  img.src = 'https://i2.sndcdn.com/other.jpg';
  img.fire('load');
  assert.equal(img.style.display, '');
  img.fire('error');
  assert.notEqual(img.src, retryUrl);
  assert.match(img.src, /\/img\//);
  img.value = 'http://localhost:3080/local.png';
  img.fire('error');
  assert.equal(img.src, 'http://localhost:3080/local.png');
});

test('Mac retries an unavailable resized cover using the low-res original; no infinite retries', async () => {
  await load('scproxy');
  state.mac = true;
  try {
    const img = new TestImage();
    img.value = 'https://i1.sndcdn.com/artworks-123-t300x300.jpg?tag=1';
    assert.equal(img.fire('error'), true);
    assert.match(img.src, /^scproxy:\/\/localhost\/img\//);
    const decodeTarget = () => JSON.parse(atob(decodeURIComponent(img.src.split('/img/')[1])))[0];
    assert.match(decodeTarget(), /-t300x300\.jpg/);
    assert.equal(img.fire('error'), true);
    assert.equal(decodeTarget(), 'https://i1.sndcdn.com/artworks-123-large.jpg?tag=1');
    assert.equal(img.fire('error'), false);
  } finally {
    state.mac = false;
  }
});

test('already routed album artwork in React gets one direct retry on each native transport', async () => {
  await load('scproxy');
  const { art } = await load('formatters');
  for (const mac of [false, true]) {
    state.mac = mac;
    try {
      const first = 'https://covers.example.invalid/files/my-large.jpg?signature=a-large';
      const img = new TestImage();
      img.value = art(first, 't67x67'); // same src value as the real TrackTableRow
      assert.match(
        img.src,
        mac ? /^scproxy:\/\/localhost\/img\// : /^http:\/\/scproxy-\d+\.localhost:3080\/k1\/img\//,
      );
      assert.equal(img.fire('error'), true, 'the component must not see a recoverable cache miss');
      assert.equal(img.src, first, 'retry the exact origin URL, not a rescaled copy');
      assert.equal(img.fire('error'), false, 'give up after this direct failure');
      assert.equal(img.style.display, 'none');
      const next = 'https://covers.example.invalid/files/song2.jpg';
      img.value = art(next, 't67x67'); // React reuses the element for another source
      assert.equal(img.fire('error'), true);
      assert.equal(img.src, next);
      img.fire('load');
      assert.equal(img.style.display, '', 'the reused row becomes visible again');
    } finally {
      state.mac = false;
    }
  }
});

test('known CDN sizes change only the image filename, not the query or signed fragment', async () => {
  const { art } = await load('formatters');
  const base = 'https://i1.sndcdn.com/folder-large/art-large.jpg?p=-large#keep-large';
  assert.equal(
    art(base, 't67x67'),
    'https://i1.sndcdn.com/folder-large/art-t67x67.jpg?p=-large#keep-large',
  );
  const plain = 'http://localhost:3080/other-large.png';
  assert.equal(art(plain, 't67x67'), plain);
});

test('only this app’s cache URLs qualify for direct retry', async () => {
  await load('scproxy');
  const { art } = await load('formatters');
  const expected = art('https://covers.example.invalid/cover.jpg', 't67x67');
  for (const url of [
    expected.replace(':3080/', ':3081/'),
    expected.replace('.localhost:', '.localhost.example.invalid:'),
    expected.replace('/img/', '/p/'),
    expected.replace('/k1/', '/k2/'),
    `${expected}?extra`,
    'http://scproxy-0.localhost:3080/k1/img/not-an-encoded-image',
  ]) {
    const img = new TestImage();
    img.value = url;
    assert.equal(img.fire('error'), false);
    assert.equal(img.src, url);
  }
});

test('cancelling a request during navigation is not a host or connectivity failure', async () => {
  const { apiRequest } = await load('api-client');
  const health = await load('host-health');
  const stop = new AbortController();
  const visited: string[] = [];
  state.fetch = async (url, init) => {
    visited.push(url);
    return new Promise((_resolve, reject) =>
      init.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true }),
    );
  };
  const pending = apiRequest('/test', { signal: stop.signal });
  stop.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(state.reachable, true);
  assert.ok(hosts.every((host) => health.isHealthy(host)));
  assert.equal(visited.length, 1);
});

test('a like that waits for a busy server is not repeated after it was taken back', async () => {
  const { apiRequest } = await load('api-client');
  const sent: string[] = [];
  state.fetch = async (_url, init) => {
    sent.push(init.method ?? 'GET');
    return sent.length === 1
      ? Response.json(
          { code: 'api_overloaded' },
          { status: 503, headers: { 'retry-after': '0.05' } },
        )
      : Response.json({});
  };
  const like = apiRequest('/likes/tracks/1', { method: 'POST' });
  await new Promise((resolve) => setTimeout(resolve, 10));
  await apiRequest('/likes/tracks/1', { method: 'DELETE' });
  await like;
  assert.deepEqual(sent, ['POST', 'DELETE']);
});

test('bulk likes isolate cached promises, delayed responses and offline snapshots by account', async () => {
  const { fetchAllLikedTracks } = await load('hooks');
  const { setSessionId } = await load('api-client');
  const offline = await load('offline-index');
  const response = (urn: string) =>
    Response.json({ collection: [{ urn, user: {} }], has_more: false });
  const asUser = (id: string) => {
    state.owner = id;
    setSessionId(id);
  };
  asUser('user:A');
  state.fetch = async () => response('track:A');
  assert.equal((await fetchAllLikedTracks())[0].urn, 'track:A');
  assert.equal((await offline.getOfflineLikedTracks())[0].urn, 'track:A');
  asUser('user:B');
  assert.deepEqual(await offline.getOfflineLikedTracks(), []);
  const delayed = Promise.withResolvers<Response>();
  state.fetch = () => delayed.promise;
  const old = fetchAllLikedTracks();
  asUser('user:C');
  state.fetch = async () => response('track:C');
  const fresh = fetchAllLikedTracks();
  assert.notEqual(old, fresh);
  assert.equal(fetchAllLikedTracks(), fresh, 'a fetch under way is shared');
  assert.equal((await fresh)[0].urn, 'track:C');
  delayed.resolve(response('track:B'));
  await assert.rejects(old, { name: 'AbortError' });
  assert.equal((await offline.getOfflineLikedTracks())[0].urn, 'track:C');
});

test('a part of the likes does not take the place of the whole list on the disk', async () => {
  const { fetchAllLikedTracks } = await load('hooks');
  const { setSessionId } = await load('api-client');
  const { keptLikes } = await load('site-lists');
  const songs = (n: number) => Array.from({ length: n }, (_, i) => ({ urn: `t:${i}`, user: {} }));
  const answer = (known: number, sync: unknown = null) => {
    state.fetch = async (url) => {
      const page = Number(new URL(url).searchParams.get('page'));
      const collection = songs(known).slice(page * 200, (page + 1) * 200);
      return Response.json({ collection, has_more: (page + 1) * 200 < known, sync });
    };
  };
  const kept = async () => (await keptLikes.read()).items.length;
  state.owner = 'user:part';
  setSessionId('user:part');
  keptLikes.write(songs(800), []);
  answer(200, { status: 'refreshing', lastCompletedAt: null });
  assert.equal((await fetchAllLikedTracks()).length, 800);
  assert.equal(await kept(), 800);
  answer(300);
  assert.equal((await fetchAllLikedTracks()).length, 300, 'the server has read them all by now');
  assert.equal(await kept(), 300);
  keptLikes.write(songs(10_001), []);
  answer(10_001);
  assert.equal((await fetchAllLikedTracks()).length, 10_001, 'more than one fetch goes through');
  assert.equal(await kept(), 10_001);
});

test('likes that only the site had outlive a new answer of the server', async () => {
  const { fetchAllLikedTracks } = await load('hooks');
  const { setSessionId } = await load('api-client');
  const { getOfflineLikedTracks } = await load('offline-index');
  const { keptLikes } = await load('site-lists');
  const song = (urn: string) => ({ urn, user: {} });
  const urns = (tracks: { urn: string }[]) => tracks.map((track) => track.urn);
  state.owner = 'user:site';
  setSessionId('user:site');
  keptLikes.write(['new', 'a', 'unliked', 'old'].map(song), ['new', 'old']);
  state.fetch = async () => Response.json({ collection: [song('a')], has_more: false });
  assert.deepEqual(urns(await fetchAllLikedTracks()), ['new', 'a', 'old']);
  assert.deepEqual(urns(await getOfflineLikedTracks()), ['new', 'a', 'old']);
  assert.deepEqual((await keptLikes.read()).onlySite, ['new', 'old']);
});

test('a like taken back in the app does not return from the site, a later one does', async () => {
  const { setSessionId } = await load('api-client');
  const { keptLikes, noteTakenBack, readSiteList } = await load('site-lists');
  const like = (urn: string, likedAt: number) => ({
    at: new Date(likedAt).toISOString(),
    item: { urn, user: {} },
  });
  const read = async () =>
    (await readSiteList('likes', 'user:back')).map((it: { urn: string }) => it.urn);
  state.owner = 'user:back';
  setSessionId('user:back');
  keptLikes.write([like('a', 0).item, like('b', 0).item], []);
  noteTakenBack('likes', 'a', true);
  state.invoke = async () => [like('b', Date.now() - 1000), like('a', Date.now() - 2000)];
  assert.deepEqual(await read(), ['b']);
  assert.deepEqual(await read(), ['b'], 'SoundCloud has not forgotten it yet');
  assert.equal((await keptLikes.read()).items.length, 1);
  state.invoke = async () => [like('a', Date.now() + 1000), like('b', 0)];
  assert.deepEqual(await read(), ['a', 'b']);
  assert.equal((await keptLikes.read()).items.length, 2);
  state.invoke = async () => {
    state.owner = 'user:next';
    return [];
  };
  await assert.rejects(read(), 'the answer is for the account that has left');
});

test('a deleted playlist does not return from the site, which is not asked at every change', async () => {
  const { setSessionId } = await load('api-client');
  const { keptList, noteTakenBack, readSiteList } = await load('site-lists');
  const lists = ['a', 'b'].map((urn) => ({ at: '2026-12-01T10:00:00Z', item: { urn } }));
  let asked = 0;
  state.owner = 'user:lists';
  setSessionId('user:lists');
  state.invoke = async () => {
    asked++;
    return lists;
  };
  const read = async () =>
    (await readSiteList('playlists', 'user:lists')).map((it: { urn: string }) => it.urn);
  assert.deepEqual(await read(), ['a', 'b']);
  const copy = keptList('playlists');
  copy.write(
    lists.map((it) => it.item),
    ['b'],
  );
  noteTakenBack('playlists', 'a', true);
  assert.deepEqual(await read(), ['b']);
  assert.equal(asked, 1);
  assert.deepEqual(await copy.read(), { items: [{ urn: 'b' }], onlySite: ['b'] });
});

test('likes go to SoundCloud from here one by one and stop at a check', async () => {
  Object.assign(globalThis, { localStorage: { getItem: () => null, setItem: () => {} } });
  const { setSessionId } = await load('api-client');
  const { likesReached, noteTakenBack, readSiteList } = await load('site-lists');
  const { resumeLikes, sendLikes } = await load('like-sender');
  const { useLikeSenderStore: store } = await server.ssrLoadModule('/src/stores/like-sender.ts');
  const urn = (id: number) => `soundcloud:tracks:${id}`;
  const song = (id: number) => ({ urn: urn(id), permalink_url: `https://soundcloud.com/a/${id}` });
  const likes = [5, 4, 3, 2, 1].map(song);
  state.owner = 'soundcloud:users:7';
  setSessionId('soundcloud:users:7');
  state.invoke = async () => [1, 9].map((id) => ({ at: null, item: song(id) }));
  await readSiteList('likes', state.owner);
  noteTakenBack('likes', urn(9), true, 'https://soundcloud.com/a/9');

  let answers: string[] = [];
  let calls: string[] = [];
  state.invoke = async (command, args) => {
    if (command !== 'soundcloud_like') {
      calls.push(command);
      return;
    }
    assert.equal(args?.account, 7);
    assert.equal(args?.address, `https://soundcloud.com/a/${args?.song}`);
    calls.push(`${args?.liked ? '+' : '-'}${args?.song}`);
    return answers.shift();
  };
  await sendLikes(likes, 0);
  assert.deepEqual(calls, [], 'nobody has signed in to SoundCloud');

  store.setState({ owner: state.owner });
  const { setProxyInUse } = await load('proxy');
  setProxyInUse('socks5h://127.0.0.1:1080');
  await sendLikes(likes, 0);
  setProxyInUse(null);
  assert.deepEqual(calls, [], 'the window of SoundCloud would go past the proxy');

  answers = ['done', 'done', 'refused', 'check'];
  await sendLikes(likes, 0);
  // The window with the check stays open.
  assert.deepEqual(calls, ['-9', '+2', '+3', '+4']);
  assert.equal(store.getState().state, 'check');
  assert.deepEqual(await likesReached(), [urn(1), urn(2)]);

  calls = [];
  await resumeLikes();
  answers = ['already', 'done', 'gone', 'noAnswer', 'done'];
  await sendLikes([song(7), song(6), ...likes], 0);
  // The song that did not answer does not hold up the one behind it.
  assert.deepEqual(calls, ['soundcloud_show', '+3', '+4', '+5', '+6', '+7', 'soundcloud_rest']);
  assert.equal(store.getState().state, 'rest');
  // A song that is gone is not tried again, once the page has proved to be the usual one.
  assert.deepEqual((await likesReached()).sort(), [1, 2, 3, 4, 5, 7].map(urn));
});

test('a sign-in is asked for only on the host it began on', async () => {
  const { apiRequest } = await load('api-client');
  const asked: string[] = [];
  state.fetch = async (url) => {
    asked.push(new URL(url).origin);
    throw Error('gone');
  };
  await assert.rejects(apiRequest('/auth/login/status?id=1', { host: hosts[1] }));
  assert.deepEqual(asked, [hosts[1]]);
});

test('a kept list belongs to the account it came for', async () => {
  const { setSessionId } = await load('api-client');
  const { getOfflineList, rememberList } = await load('offline-index');
  const asUser = (id: string | null) => {
    state.owner = id;
    setSessionId(id);
  };
  asUser('user:A');
  await rememberList('playlists', [{ urn: 'playlist:A' }]);
  assert.deepEqual(await getOfflineList('playlists'), [{ urn: 'playlist:A' }]);
  assert.deepEqual(await getOfflineList('followings'), []);
  asUser('user:B');
  assert.deepEqual(await getOfflineList('playlists'), []);
  asUser(null);
  await rememberList('playlists', [{ urn: 'playlist:nobody' }]);
  assert.deepEqual(await getOfflineList('playlists'), []);
  asUser('user:A');
  assert.deepEqual(await getOfflineList('playlists'), [{ urn: 'playlist:A' }]);
});

test('backup JSON round-trips custom EQ and the ordered, enabled music sources', () => {
  const settings = {
    eqPreset: 'custom:1',
    eqCustomPresets: [{ id: 'custom:1', name: 'My EQ', gains: Array(10).fill(1) }],
    musicSources: [
      { id: 'youtube', enabled: false },
      { id: 'soundcloud', enabled: true },
      { id: 'zaycev', enabled: true },
    ],
  };
  const backup = buildProfileBackupPayload({
    settings,
    libraryLocal: { disliked: [], likesTop: [], likesBottom: [], blockedArtists: [] },
    playerPreferences: {},
  });
  assert.deepEqual(
    parseProfileBackupPayload(JSON.parse(JSON.stringify(backup)))?.settings,
    settings,
  );
  const malformed = parseProfileBackupPayload({
    ...backup,
    settings: { eqCustomPresets: [{ gains: null }], musicSources: 'oops' },
  });
  assert.deepEqual(malformed?.settings, {});
});

test('auth storage migrates old credentials without writing new plaintext JSON backups', async () => {
  const values = new Map<string, string>();
  Object.assign(globalThis, {
    localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    },
  });
  const { tauriStorage } = await load('tauri-storage');
  state.disk.set('sc-auth.json', 'old-session-fixture');
  assert.equal(await tauriStorage.getItem('sc-auth'), 'old-session-fixture');
  assert.equal(values.get('__sc_store_sc-auth'), 'old-session-fixture');
  assert.equal(state.disk.has('sc-auth.json'), false);
  await tauriStorage.setItem('sc-auth', 'new-session-fixture');
  assert.equal(values.get('__sc_store_sc-auth'), 'new-session-fixture');
  assert.equal(state.disk.has('sc-auth.json'), false);
  await tauriStorage.setItem('sc-settings', 'settings-fixture');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(state.disk.get('sc-settings.json'), 'settings-fixture');
});

test('a late response for a superseded session cannot trigger auth recovery for the new one', async () => {
  const { apiRequest, setSessionId } = await load('api-client');
  const delayed = Promise.withResolvers<Response>();
  state.fetch = () => delayed.promise;
  setSessionId('previous');
  const pending = apiRequest('/me');
  setSessionId('next');
  delayed.resolve(new Response('expired', { status: 401 }));
  await assert.rejects(pending, { name: 'AbortError' });
});

test('the queue is written once after a burst, and not at all when nothing it saves changed', async () => {
  const { quietStorage } = await load('tauri-storage');
  state.disk.clear();
  const storage = quietStorage();
  const queue = [1, 2, 3];
  storage.setItem('sc-quiet', { state: { queue, at: 1 }, version: 1 });
  storage.setItem('sc-quiet', { state: { queue, at: 2 }, version: 1 });
  assert.equal(await storage.getItem('sc-quiet'), null);
  await new Promise((done) => setTimeout(done, 650));
  assert.deepEqual((await storage.getItem('sc-quiet')).state, { queue, at: 2 });

  await storage.removeItem('sc-quiet');
  storage.setItem('sc-quiet', { state: { queue, at: 3 }, version: 1 });
  await storage.removeItem('sc-quiet');
  await new Promise((done) => setTimeout(done, 650));
  assert.equal(await storage.getItem('sc-quiet'), null);
});
