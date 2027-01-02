/** A backup goes out of one app and into another one, and may be read by a newer or an older one. */
import assert from 'node:assert/strict';
import { after, before, beforeEach } from 'node:test';
import type { SettingsState } from '../../stores/settings.ts';
import { app, startApp } from './fixtures/app.ts';
import { withKnownBugs } from './fixtures/known-bugs.ts';

let running: Awaited<ReturnType<typeof startApp>>;
let backup: typeof import('../backup.ts');
let keys: readonly string[];
let settings: typeof import('../../stores/settings.ts').useSettingsStore;
let library: typeof import('../../stores/library-local.ts').useLibraryLocalStore;
let player: typeof import('../../stores/player.ts').usePlayerStore;
let first: Record<string, unknown>;

before(async () => {
  running = await startApp({
    '../i18n': `export default {t:(key)=>key};
      export const changeAppLanguage=async(name)=>void t.toasts.push('language: '+name);`,
  });
  backup = await running.load('/src/lib/backup.ts');
  keys = (await running.load<typeof import('../backup-schema.ts')>('/src/lib/backup-schema.ts'))
    .SETTINGS_BACKUP_KEYS;
  ({ useSettingsStore: settings } =
    await running.load<typeof import('../../stores/settings.ts')>('/src/stores/settings.ts'));
  ({ useLibraryLocalStore: library } = await running.load<
    typeof import('../../stores/library-local.ts')
  >('/src/stores/library-local.ts'));
  ({ usePlayerStore: player } =
    await running.load<typeof import('../../stores/player.ts')>('/src/stores/player.ts'));
  first = settings.getInitialState() as unknown as Record<string, unknown>;
});
after(async () => {
  await running?.close();
});
const fresh = () => {
  settings.setState(settings.getInitialState(), true);
  library.setState(library.getInitialState(), true);
  player.setState(player.getInitialState(), true);
  app.toasts = [];
};
beforeEach(() => fresh());

const now = () => settings.getState() as unknown as Record<string, unknown>;
const written = () => JSON.stringify(backup.createProfileBackup());
/** A whole backup with some of its parts changed. */
const changed = (parts: Record<string, unknown>) =>
  JSON.stringify({ ...JSON.parse(written()), ...parts });

/** Something else than the app starts with, for every setting that is not simply on or off. */
const OTHER: Partial<SettingsState> = {
  uiScale: 125,
  customFontName: 'My font',
  customFontFile: 'my-font.ttf',
  accentColor: '#112233',
  bgPrimary: '#101010',
  themePreset: 'custom',
  backgroundImage: 'scene:aurora',
  backgroundOpacity: 0.7,
  backgroundBlur: 12,
  audioCacheLimitMB: 5 * 1024,
  // The one of the computer that runs the tests is not known.
  language: 'xx',
  eqGains: [1, 2, 3, 4, 5, -5, -4, -3, -2, -1],
  eqPreset: 'custom:1',
  eqCustomPresets: [{ id: 'custom:1', name: 'Mine', gains: [1, 2, 3, 4, 5, -5, -4, -3, -2, -1] }],
  musicSources: [
    { id: 'youtube', enabled: true },
    { id: 'soundcloud', enabled: false },
    { id: 'zaycev', enabled: true },
  ],
  stuckSkipSecs: 15,
  startupPage: 'library',
  discordRpcMode: 'artist',
  discordRpcStatus: 'track',
  soundwaveLanguages: ['ru', 'en'],
  soundwaveMode: 'diverse',
  soundwaveVibe: 'chill',
  lyricsSize: 'l',
  lyricsMotion: 'big',
  lyricsForce: 70,
  lyricsAhead: 30,
  lightStrength: 40,
  livingDim: 30,
  videoPlace: 'cover',
  videoDarkness: 80,
  crossfadeDuration: 9,
  crossfadeCurve: 'scurve',
  panelStyle: 'liquid',
};

/** Settings of one computer: a proxy and a downloaded voice model are not there on another. */
const STAYS_HERE = ['proxy', 'voiceLyrics'];

/** What no setting of this kind can be. */
const WRONG = (value: unknown): unknown[] => {
  if (typeof value === 'boolean') return ['yes', 1, null, {}];
  if (typeof value === 'number') return ['5', null, [], true];
  if (typeof value === 'string') return [5, null, {}, ['a']];
  return ['a', null, {}, 5];
};

const check = withKnownBugs({});

check('every setting that is saved is in a backup, but for those of this computer', () => {
  const { partialize } = settings.persist.getOptions();
  const saved = Object.keys(partialize?.(settings.getState()) ?? {});
  assert.ok(saved.length > 50);
  assert.deepEqual(
    saved.filter((key) => !keys.includes(key)),
    STAYS_HERE,
  );
  // A name that no setting has would be a setting that was renamed.
  assert.deepEqual(
    keys.filter((key) => !saved.includes(key)),
    [],
  );
});

check('every setting comes back in a fresh app', () => {
  const other: Record<string, unknown> = { ...OTHER };
  for (const key of keys) if (typeof first[key] === 'boolean') other[key] = !first[key];
  for (const key of keys) assert.notDeepEqual(other[key], first[key], key);
  settings.setState(other);
  const text = written();
  fresh();
  assert.equal(backup.restoreProfileBackupFromText(text), true);
  for (const key of keys) assert.deepEqual(now()[key], other[key], key);
  assert.deepEqual(app.toasts, ['language: xx']);
});

check('the lists of the device and the player come back too', () => {
  const song = { urn: 'soundcloud:tracks:1', title: 'Song' };
  library.setState({
    disliked: [song] as never,
    likesTop: ['soundcloud:tracks:2'],
    likesBottom: ['soundcloud:tracks:3'],
    blockedArtists: [{ ids: ['artist:1'], name: 'Somebody' }],
  });
  const sound = {
    volume: 130,
    playbackRate: 1.25,
    pitchSemitones: -3,
    pitchControlMode: 'manual',
    shuffle: true,
    repeat: 'one',
  } as const;
  player.setState({ ...sound, queue: [song] as never, currentTrack: song as never });
  const text = written();
  fresh();
  assert.equal(backup.restoreProfileBackupFromText(text), true);
  const { disliked, likesTop, likesBottom, blockedArtists } = library.getState();
  assert.deepEqual(disliked, [song]);
  assert.deepEqual([likesTop, likesBottom], [['soundcloud:tracks:2'], ['soundcloud:tracks:3']]);
  assert.deepEqual(
    blockedArtists.map(({ ids, name }) => [ids, name]),
    [[['artist:1'], 'Somebody']],
  );
  for (const [key, value] of Object.entries(sound))
    assert.equal(player.getState()[key as keyof typeof sound], value, key);
  // What plays now is nobody else's business.
  assert.deepEqual(player.getState().queue, []);
});

check('nothing that signs the listener in is written to the file', async () => {
  await running.signIn('anna');
  const text = written();
  assert.ok(!text.includes('session of anna'));
  for (const key of STAYS_HERE) assert.ok(!text.includes(`"${key}"`), key);
});

check('a file that is no backup changes nothing', () => {
  settings.setState({ uiScale: 125 });
  library.setState({ likesTop: ['soundcloud:tracks:1'] });
  const whole = JSON.parse(written());
  for (const text of [
    '',
    'null',
    '[]',
    '"text"',
    written().slice(0, -20),
    JSON.stringify({ ...whole, format: 'something-else' }),
    JSON.stringify({ ...whole, version: 2 }),
    JSON.stringify({ ...whole, version: '1' }),
    JSON.stringify({ ...whole, settings: [] }),
    JSON.stringify({ ...whole, settings: undefined }),
    JSON.stringify({ ...whole, libraryLocal: null }),
  ]) {
    assert.equal(backup.restoreProfileBackupFromText(text), false, text.slice(0, 60));
    assert.equal(now().uiScale, 125);
    assert.deepEqual(library.getState().likesTop, ['soundcloud:tracks:1']);
  }
});

check('a setting that the file does not have stays, one nobody knows is left out', () => {
  settings.setState({ uiScale: 125, accentColor: '#112233' });
  const settingsOnly = {
    accentColor: '#445566',
    proxy: { on: true },
    __proto__x: 1,
    setUiScale: 1,
  };
  assert.equal(backup.restoreProfileBackupFromText(changed({ settings: settingsOnly })), true);
  assert.deepEqual([now().uiScale, now().accentColor], [125, '#445566']);
  assert.deepEqual(now().proxy, first.proxy);
  assert.equal(typeof now().setUiScale, 'function');
  assert.ok(!('__proto__x' in now()));
});

check('broken entries of the lists are left out, the good ones stay', () => {
  const libraryLocal = {
    disliked: [null, 5, {}, { urn: '' }, { urn: 'soundcloud:tracks:1', title: 'Song' }],
    likesTop: ['soundcloud:tracks:2', 5, null],
    likesBottom: 'soundcloud:tracks:3',
  };
  assert.equal(backup.restoreProfileBackupFromText(changed({ libraryLocal })), true);
  const { disliked, likesTop, likesBottom, blockedArtists } = library.getState();
  assert.deepEqual(
    disliked.map((track) => track.urn),
    ['soundcloud:tracks:1'],
  );
  assert.deepEqual([likesTop, likesBottom, blockedArtists], [['soundcloud:tracks:2'], [], []]);
});

check('a speed and a pitch from a backup are ones that the player can have', () => {
  for (const [playbackRate, pitchSemitones] of [
    [3, 40],
    [0.1, -40],
    [2.4, 0.26],
    [0.3, 0],
  ]) {
    fresh();
    const playerPreferences = { playbackRate, pitchSemitones };
    backup.restoreProfileBackupFromText(changed({ playerPreferences }));
    const restored = player.getState();
    const { playbackRate: rate, pitchSemitones: pitch } = restored;
    // The player itself puts it where it can be.
    restored.setPlaybackRate(rate);
    restored.setPitchSemitones(pitch);
    assert.deepEqual(
      [rate, pitch],
      [player.getState().playbackRate, player.getState().pitchSemitones],
    );
  }
});

check('a wrong sound from a backup leaves the one in use', () => {
  const { volume, repeat, shuffle, pitchControlMode, playbackRate } = player.getState();
  const playerPreferences = {
    volume: 'loud',
    repeat: 'twice',
    shuffle: 1,
    pitchControlMode: null,
    playbackRate: '2',
  };
  assert.equal(backup.restoreProfileBackupFromText(changed({ playerPreferences })), true);
  const got = player.getState();
  assert.deepEqual(
    [got.volume, got.repeat, got.shuffle, got.pitchControlMode, got.playbackRate],
    [volume, repeat, shuffle, pitchControlMode, playbackRate],
  );
});

for (const key of Object.keys(OTHER).concat('normalizeVolume', 'videoEnabled', 'eqEnabled'))
  check(`a wrong ${key} in a backup leaves the one in use`, () => {
    for (const wrong of WRONG(first[key])) {
      fresh();
      backup.restoreProfileBackupFromText(changed({ settings: { [key]: wrong } }));
      assert.deepEqual(now()[key], first[key], JSON.stringify(wrong));
    }
  });

check('a value of the right kind that the app cannot have is not taken', () => {
  for (const [key, ...values] of [
    ['uiScale', 0, 1000, -100],
    ['accentColor', 'red', '#12345', 'url(x)'],
    ['backgroundOpacity', -0.1, 40],
    ['backgroundBlur', -1, 4000],
    ['audioCacheLimitMB', -1],
    ['stuckSkipSecs', -5, 0.1 + 60],
    ['crossfadeDuration', -1, 500],
    ['themePreset', 'toString', ''],
    ['startupPage', 'nowhere'],
    ['discordRpcMode', 'text'],
    ['soundwaveMode', 'same'],
    ['soundwaveVibe', 'calm'],
    ['soundwaveLanguages', [1], ['ru', null]],
    ['panelStyle', 'paper'],
  ] as [string, ...unknown[]][]) {
    for (const value of values) {
      fresh();
      backup.restoreProfileBackupFromText(changed({ settings: { [key]: value } }));
      assert.deepEqual(now()[key], first[key], `${key}: ${JSON.stringify(value)}`);
    }
  }
});

check('an equalizer of a wrong size or loudness is not taken', () => {
  for (const eqGains of [
    [],
    [1, 2, 3],
    Array(11).fill(1),
    Array(10).fill('1'),
    Array(10).fill(99),
  ]) {
    fresh();
    backup.restoreProfileBackupFromText(changed({ settings: { eqGains } }));
    assert.deepEqual(now().eqGains, first.eqGains, JSON.stringify(eqGains));
  }
});

check.done();
