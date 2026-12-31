/** Settings of an older app: what the listener chose stays chosen, what is new is filled in. */
import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import type { SettingsState } from '../../stores/settings.ts';
import { app, settled, startApp } from './fixtures/app.ts';
import { withKnownBugs } from './fixtures/known-bugs.ts';

type Old = Record<string, unknown>;

let running: Awaited<ReturnType<typeof startApp>>;
let first: SettingsState;
let version = 0;
let names: string[];
before(async () => {
  running = await startApp();
  const { useSettingsStore } =
    await running.load<typeof import('../../stores/settings.ts')>('/src/stores/settings.ts');
  first = useSettingsStore.getInitialState();
  version = useSettingsStore.persist.getOptions().version ?? 0;
  names = Object.keys(useSettingsStore.persist.getOptions().partialize?.(first) ?? {});
});
after(async () => {
  await running?.close();
});

let starts = 0;
/** The app is started with the settings that an app of this version has left. */
async function startWith(state: Old, from: number): Promise<SettingsState> {
  localStorage.setItem('__sc_store_sc-settings', JSON.stringify({ state, version: from }));
  const { useSettingsStore } = await running.load<typeof import('../../stores/settings.ts')>(
    `/src/stores/settings.ts?start=${++starts}`,
  );
  await settled();
  assert.equal(useSettingsStore.persist.hasHydrated(), true);
  return useSettingsStore.getState();
}
const sources = (state: SettingsState) =>
  state.musicSources.map((it) => `${it.id}${it.enabled ? '' : ' off'}`);

const check = withKnownBugs({});

check('settings of any age become whole ones', async () => {
  for (const from of [0, 1, 13, 18, 19, 20, 21, 22, 23, 24, 25, 26, version]) {
    const state = await startWith({ accentColor: '#123456', eqEnabled: true }, from);
    for (const name of names) {
      const [got, usual] = [state, first].map((it) => it[name as keyof SettingsState]);
      assert.equal(typeof got, typeof usual, `${name} from ${from}`);
      assert.equal(Array.isArray(got), Array.isArray(usual), `${name} from ${from}`);
    }
    assert.deepEqual([state.accentColor, state.eqEnabled], ['#123456', true]);
    assert.equal(typeof state.setAccentColor, 'function');
  }
});

check('settings of this version come back as they were', async () => {
  const chosen = {
    crossfadeDuration: 0,
    backgroundOpacity: 1,
    highQualityStreaming: false,
    audioCacheLimitMB: 0,
    panelStyle: 'flat',
    soundwaveMode: 'diverse',
    musicSources: [
      { id: 'youtube', enabled: false },
      { id: 'soundcloud', enabled: true },
      { id: 'zaycev', enabled: false },
    ],
    eqGains: [1, 0, 0, 0, 0, 0, 0, 0, 0, -1],
  };
  const state = await startWith(chosen, version);
  for (const [name, value] of Object.entries(chosen))
    assert.deepEqual(state[name as keyof SettingsState], value, name);
});

check('the one chosen source of music comes first in the list', async () => {
  const from18 = (primarySource?: string) => startWith({ primarySource }, 18).then(sources);
  assert.deepEqual(await from18('zaycev'), ['zaycev', 'soundcloud', 'youtube']);
  assert.deepEqual(await from18('soundcloud'), ['soundcloud', 'zaycev', 'youtube']);
  assert.deepEqual(await from18(), ['soundcloud', 'zaycev', 'youtube']);
});

check('a source that is no more leaves the list, the order and the choice stay', async () => {
  const musicSources = [
    { id: 'audius', enabled: true },
    { id: 'youtube', enabled: true },
    { id: 'zaycev', enabled: false },
    { id: 'soundcloud', enabled: true },
  ];
  assert.deepEqual(sources(await startWith({ musicSources }, 19)), [
    'youtube',
    'zaycev off',
    'soundcloud',
  ]);
});

check('a slider of the wave becomes one of two', async () => {
  const mode = (state: Old) => startWith(state, 13).then((it) => it.soundwaveMode);
  assert.equal(await mode({ soundwaveDiversity: 0 }), 'similar');
  assert.equal(await mode({ soundwaveDiversity: 0.5 }), 'similar');
  assert.equal(await mode({ soundwaveDiversity: 0.51 }), 'diverse');
  assert.equal(await mode({ soundwaveDiversity: 1, soundwaveMode: 'similar' }), 'similar');
});

check('the look of the panels: off and on, once solid for everyone, then as chosen', async () => {
  const style = (state: Old, from: number) => startWith(state, from).then((it) => it.panelStyle);
  assert.equal(await style({ liquidGlass: true }, 20), 'gloss');
  assert.equal(await style({ liquidGlass: false }, 20), 'flat');
  assert.equal(await style({ panelStyle: 'liquid' }, 21), 'liquid');
  assert.equal(await style({ panelStyle: 'flat' }, 23), 'gloss');
  assert.equal(await style({ panelStyle: 'flat' }, 24), 'flat');
});

check('no transition was the default once; chosen later it is a choice', async () => {
  const secs = (crossfadeDuration: number, from: number) =>
    startWith({ crossfadeDuration }, from).then((it) => it.crossfadeDuration);
  assert.equal(await secs(0, 24), first.crossfadeDuration);
  assert.equal(await secs(9, 24), 9);
  assert.equal(await secs(0, 25), 0);
});

check('an own picture is not brighter than it was', async () => {
  const opacity = (backgroundOpacity: number, from: number) =>
    startWith({ backgroundOpacity }, from).then((it) => it.backgroundOpacity);
  assert.equal(await opacity(1, 25), first.backgroundOpacity);
  assert.equal(await opacity(0.1, 25), 0.1);
  assert.equal(await opacity(0, 25), 0);
  assert.equal(await opacity(1, 26), 1);
});

check('a limit of the cache is one of those on the screen', async () => {
  const limit = (audioCacheLimitMB: number) =>
    startWith({ audioCacheLimitMB }, 21).then((it) => it.audioCacheLimitMB / 1024);
  assert.equal(await limit(8 * 1024), 10);
  assert.equal(await limit(7 * 1024), 5);
  assert.equal(await limit(1), 1);
  assert.equal(await limit(500 * 1024), 20);
  assert.equal(await limit(0), 0);
});

check('settings that cannot be read are those of a new app', async () => {
  for (const text of ['', '{', 'null', '[]', '{"state":null,"version":27}']) {
    localStorage.setItem('__sc_store_sc-settings', text);
    const { useSettingsStore } = await running.load<typeof import('../../stores/settings.ts')>(
      `/src/stores/settings.ts?start=${++starts}`,
    );
    await settled();
    assert.equal(useSettingsStore.getState().accentColor, first.accentColor, text);
    useSettingsStore.getState().setAccentColor('#abcdef');
    assert.match(localStorage.getItem('__sc_store_sc-settings') ?? '', /#abcdef/);
  }
});

check('settings lost by the window are read from their file', async () => {
  // What was changed a moment ago is still on its way to the file.
  await settled(3);
  localStorage.removeItem('__sc_store_sc-settings');
  app.disk.set('sc-settings.json', JSON.stringify({ state: { accentColor: '#654321' }, version }));
  const { useSettingsStore } = await running.load<typeof import('../../stores/settings.ts')>(
    `/src/stores/settings.ts?start=${++starts}`,
  );
  await settled(3);
  assert.equal(useSettingsStore.getState().accentColor, '#654321');
});

check.done();
