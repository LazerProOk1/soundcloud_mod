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
};
const modules: Record<string, string> = {
  sonner: 'export const toast={error:()=>{}}',
  './constants':
    'export const API_HOSTS=t.hosts, IMAGE_HOSTS=["https://covers.invalid"], getProxyPort=()=>3080',
  './platform': 'export const isMac=()=>t.mac',
  '@tauri-apps/plugin-http': 'export const fetch=(...args)=>t.fetch(...args)',
  '../stores/app-status':
    'export const useAppStatusStore={getState:()=>({setBackendReachable:b=>t.reachable=b})}',
  './diagnostics': 'export const trackAsync=(_,p)=>p,logHttpFailure=()=>{},logHttpError=()=>{}',
  './auth-recovery': 'export const noteAuthGap=()=>{},noteRateLimit=()=>{},noteSuccess=()=>{}',
  './api': "export {apiRequest as api} from '/src/lib/api-client.ts'",
  '../stores/player': 'export const usePlayerStore=()=>{}',
  '../stores/settings': 'export const useSettingsStore=()=>{}',
  '../stores/auth': 'export const useAuthStore={getState:()=>({ownerUrn:t.owner})}',
  './events': 'export const recordEvent=()=>{}',
  '@tauri-apps/plugin-fs':
    'export const BaseDirectory={AppData:1},exists=async n=>t.disk.has(n),mkdir=async()=>{},readTextFile=async n=>t.disk.get(n),writeTextFile=async(n,v)=>t.disk.set(n,v),remove=async n=>t.disk.delete(n)',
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
  assert.match(img.src, /^http:\/\/scproxy-\d+\.localhost:3080\/img\//);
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
  assert.equal((await fresh)[0].urn, 'track:C');
  delayed.resolve(response('track:B'));
  await assert.rejects(old, { name: 'AbortError' });
  assert.equal((await offline.getOfflineLikedTracks())[0].urn, 'track:C');
  assert.equal(fetchAllLikedTracks(), fresh);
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
    libraryLocal: { disliked: [], likesTop: [], likesBottom: [] },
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
