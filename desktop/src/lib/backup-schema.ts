import type {
  CrossfadeCurve,
  LyricsSize,
  MusicSourceId,
  PanelStyle,
  StartupPage,
  ThemePreset,
} from '../stores/settings';
import { type BlockedArtist, readBlocked } from './blocked-artists.ts';
import type { DiscordRpcMode, DiscordRpcStatus } from './discord-card.ts';
import { normalizePresetName } from './eq-presets.ts';
import { EQ_BAND_COUNT, EQ_MAX_GAIN, EQ_MIN_GAIN } from './equalizer.ts';
import { LYRIC_MOTIONS } from './lyric-motion.ts';
import { WAVE_VIBES, type WaveMode } from './wave-vibes.ts';

export const BACKUP_FORMAT = 'soundcloud-mod-backup' as const;
export const BACKUP_VERSION = 1 as const;

type Check = (value: unknown) => boolean;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const isFlag: Check = (value) => typeof value === 'boolean';
const isText: Check = (value) => typeof value === 'string';
const isHexColor: Check = (value) => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
const between =
  (min: number, max: number): Check =>
  (value) =>
    typeof value === 'number' && value >= min && value <= max;
const oneOf =
  <T extends string>(...values: T[]): Check =>
  (value) =>
    values.includes(value as T);
const isGains: Check = (value) =>
  Array.isArray(value) &&
  value.length === EQ_BAND_COUNT &&
  value.every(between(EQ_MIN_GAIN, EQ_MAX_GAIN));
const isPresetList: Check = (value) =>
  Array.isArray(value) &&
  value.every(
    (p) =>
      isPlainObject(p) &&
      typeof p.id === 'string' &&
      p.id.startsWith('custom:') &&
      typeof p.name === 'string' &&
      normalizePresetName(p.name) !== null &&
      isGains(p.gains),
  );
const isSourceId = oneOf<MusicSourceId>('soundcloud', 'zaycev', 'youtube');
const isSourceList: Check = (value) =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((s) => isPlainObject(s) && isSourceId(s.id) && isFlag(s.enabled)) &&
  new Set(value.map((s) => s.id)).size === value.length;

/**
 * The settings of a backup, each with what it can be. A file may come from another version or from
 * somebody's hands: a wrong value is left out, and the setting in use stays.
 */
const SETTING_CHECKS = {
  nowPlayingPanel: isFlag,
  uiScale: between(80, 130),
  customFontName: isText,
  customFontFile: isText,
  accentColor: isHexColor,
  bgPrimary: isHexColor,
  themePreset: oneOf<ThemePreset>('soundcloud', 'dark', 'neon', 'forest', 'crimson', 'custom'),
  backgroundImage: isText,
  backgroundOpacity: between(0, 1),
  backgroundBlur: between(0, 40),
  audioCacheLimitMB: between(0, Number.MAX_SAFE_INTEGER),
  language: isText,
  eqEnabled: isFlag,
  eqGains: isGains,
  eqPreset: isText,
  eqCustomPresets: isPresetList,
  musicSources: isSourceList,
  normalizeVolume: isFlag,
  highQualityStreaming: isFlag,
  skipSilence: isFlag,
  stuckSkipSecs: between(0, 60),
  sidebarCollapsed: isFlag,
  startupPage: oneOf<StartupPage>('home', 'search', 'library', 'settings'),
  discordRpcEnabled: isFlag,
  discordRpcMode: oneOf<DiscordRpcMode>('track', 'artist', 'activity'),
  discordRpcShowButton: isFlag,
  discordRpcStatus: oneOf<DiscordRpcStatus>('app', 'artist', 'track'),
  discordRpcCover: isFlag,
  discordRpcTime: isFlag,
  discordRpcHidePaused: isFlag,
  soundwaveLanguages: (value) => Array.isArray(value) && value.every(isText),
  soundwaveMode: oneOf<WaveMode>('similar', 'diverse'),
  soundwaveVibe: oneOf(...WAVE_VIBES.map((vibe) => vibe.id)),
  soundwaveHideLiked: isFlag,
  soundwaveHideVariants: isFlag,
  soundwaveYtm: isFlag,
  lyricsVisualizer: isFlag,
  lyricsWordMode: isFlag,
  lyricsFindWords: isFlag,
  lyricsSize: oneOf<LyricsSize>('s', 'm', 'l'),
  lyricsMotion: oneOf(...LYRIC_MOTIONS),
  lyricsForce: between(0, 100),
  lyricsAhead: between(0, 40),
  lyricsSoft: isFlag,
  lightStrength: between(0, 100),
  livingDim: between(0, 90),
  miniOnTop: isFlag,
  videoEnabled: isFlag,
  videoPlace: oneOf('background', 'cover'),
  videoDarkness: between(0, 100),
  cacheListenedTracks: isFlag,
  crossfadeDuration: between(0, 12),
  crossfadeSmart: isFlag,
  crossfadeCurve: oneOf<CrossfadeCurve>('equal', 'linear', 'scurve'),
  crossfadeOnSkip: isFlag,
  crossfadeKeepAlbums: isFlag,
  artistWaveCollapsed: isFlag,
  panelStyle: oneOf<PanelStyle>('flat', 'gloss', 'liquid'),
  sidebarLikedPlaylists: isFlag,
} satisfies Record<string, Check>;

export const SETTINGS_BACKUP_KEYS = Object.keys(SETTING_CHECKS) as (keyof typeof SETTING_CHECKS)[];

export interface ProfileBackupPayload {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  settings: Record<string, unknown>;
  libraryLocal: {
    disliked: unknown[];
    likesTop: string[];
    likesBottom: string[];
    blockedArtists: BlockedArtist[];
  };
  playerPreferences: {
    volume?: number;
    playbackRate?: number;
    pitchSemitones?: number;
    pitchControlMode?: 'auto' | 'manual';
    shuffle?: boolean;
    repeat?: 'off' | 'all' | 'one';
  };
}

export function buildProfileBackupPayload(input: {
  settings: Record<string, unknown>;
  libraryLocal: {
    disliked: unknown[];
    likesTop: string[];
    likesBottom: string[];
    blockedArtists: BlockedArtist[];
  };
  playerPreferences: ProfileBackupPayload['playerPreferences'];
}): ProfileBackupPayload {
  const settings: Record<string, unknown> = {};
  for (const key of SETTINGS_BACKUP_KEYS) {
    if (key in input.settings && typeof input.settings[key] !== 'function') {
      settings[key] = input.settings[key];
    }
  }

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    settings,
    libraryLocal: {
      disliked: [...input.libraryLocal.disliked],
      likesTop: [...input.libraryLocal.likesTop],
      likesBottom: [...input.libraryLocal.likesBottom],
      blockedArtists: [...input.libraryLocal.blockedArtists],
    },
    playerPreferences: { ...input.playerPreferences },
  };
}

export function parseProfileBackupPayload(raw: unknown): ProfileBackupPayload | null {
  if (!isPlainObject(raw)) return null;
  if (raw.format !== BACKUP_FORMAT || raw.version !== BACKUP_VERSION) return null;
  if (!isPlainObject(raw.settings) || !isPlainObject(raw.libraryLocal)) return null;

  const settings: Record<string, unknown> = {};
  for (const key of SETTINGS_BACKUP_KEYS) {
    const value = raw.settings[key];
    if (SETTING_CHECKS[key](value)) settings[key] = value;
  }

  const lib = raw.libraryLocal;
  const isTrackEntry = (v: unknown) =>
    isPlainObject(v) && typeof v.urn === 'string' && v.urn.length > 0;
  const disliked = Array.isArray(lib.disliked) ? lib.disliked.filter(isTrackEntry) : [];
  const likesTop = Array.isArray(lib.likesTop)
    ? lib.likesTop.filter((u): u is string => typeof u === 'string')
    : [];
  const likesBottom = Array.isArray(lib.likesBottom)
    ? lib.likesBottom.filter((u): u is string => typeof u === 'string')
    : [];

  const prefsRaw = isPlainObject(raw.playerPreferences) ? raw.playerPreferences : {};
  const playerPreferences: ProfileBackupPayload['playerPreferences'] = {};
  if (typeof prefsRaw.volume === 'number' && Number.isFinite(prefsRaw.volume)) {
    playerPreferences.volume = Math.round(Math.max(0, Math.min(200, prefsRaw.volume)));
  }
  if (typeof prefsRaw.playbackRate === 'number' && Number.isFinite(prefsRaw.playbackRate)) {
    playerPreferences.playbackRate = prefsRaw.playbackRate;
  }
  if (typeof prefsRaw.pitchSemitones === 'number' && Number.isFinite(prefsRaw.pitchSemitones)) {
    playerPreferences.pitchSemitones = prefsRaw.pitchSemitones;
  }
  if (prefsRaw.pitchControlMode === 'auto' || prefsRaw.pitchControlMode === 'manual') {
    playerPreferences.pitchControlMode = prefsRaw.pitchControlMode;
  }
  if (typeof prefsRaw.shuffle === 'boolean') {
    playerPreferences.shuffle = prefsRaw.shuffle;
  }
  if (prefsRaw.repeat === 'off' || prefsRaw.repeat === 'all' || prefsRaw.repeat === 'one') {
    playerPreferences.repeat = prefsRaw.repeat;
  }

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : new Date().toISOString(),
    settings,
    libraryLocal: {
      disliked,
      likesTop,
      likesBottom,
      // Older files have none.
      blockedArtists: readBlocked(lib.blockedArtists),
    },
    playerPreferences,
  };
}
