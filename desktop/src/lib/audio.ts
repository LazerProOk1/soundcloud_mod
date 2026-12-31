import { listen } from '@tauri-apps/api/event';
import { toast } from 'sonner';
import i18n from '../i18n';
import { useAppStatusStore } from '../stores/app-status';
import { useCachedUrnsStore } from '../stores/cached-urns';
import { useLibraryLocalStore } from '../stores/library-local';
import type { Track } from '../stores/player';
import { usePlayerStore } from '../stores/player';
import { type CrossfadeCurve, useSettingsStore } from '../stores/settings';
import { forgetTextPlace } from '../stores/track-overrides';
import { useWaveTasteStore } from '../stores/wave-taste';
import {
  api,
  buildStorageUrls,
  getSessionId,
  resolveTrackFromStreaming,
  streamFallbackUrls,
} from './api';
import { findMissingArtwork } from './artwork-fallback';
import { onThisComputer, proxiedAssetUrl } from './asset-url';
import { isTrackBlocked } from './blocked-artists';
import {
  enforceAudioCacheLimit,
  ensureTrackCached,
  getCacheInfo,
  isOlderUpload,
  markTrackPlayed,
  removeCachedTrack,
  type TrackCacheInfo,
} from './cache';
import { trackedInvoke as invoke } from './diagnostics';
import { isUrnDisliked } from './dislikes';
import { recordEvent } from './events';
import { art } from './formatters';
import { createListenMeter, loadOpenPlay, saveOpenPlay } from './listen-meter';
import { rememberRecentlyPlayed, rememberTracks } from './offline-index';
import { onProxyChange, proxyUnread } from './proxy';
import { getUrnCluster, recordClusterFeedback } from './recsFeedback';
import {
  isRefusal,
  isRefusedDirect,
  isRefusedMirror,
  rememberRefusedDirect,
  rememberRefusedMirror,
} from './refused-tracks';
import { reportProblem } from './report';
import { loadPlace, savePlace } from './resume-place';
import { pauseAfterTrack, sendVolume, useSleepTimer } from './sleep-timer';
import { bitrateOf } from './stream-format';
import { getArtistDisplay, getDisplayTitle } from './track-display';
import { dedupeSongs, isVariant } from './track-variants';
import { planTransition, startOfMusic } from './transition-plan';
import { rankWave } from './wave-rank';

const SKIP_THRESHOLD_SEC = 30;
/** Минимум, чтобы засчитать «прослушано полностью» для коротких треков (50% длительности). */
const FULL_PLAY_RATIO = 0.5;

/* ── Audio engine state ──────────────────────────────────────── */

let currentUrn: string | null = null;
let hasTrack = false;
/** Where the last session ended; spent by the first song that loads. */
let lastPlace = loadPlace();
let placeSavedMs = 0;
const PLACE_EVERY_MS = 5000;
let fallbackDuration = 0;
let cachedTime = 0;
let cachedTimeWallMs = 0; // performance.now() when cachedTime was last set
/** How far the clock was ahead of `cachedTime` at that moment (seconds, may be negative). */
let clockLead = 0;
let cachedPlaybackRate = 1.0; // effective speed sent to Rust (rate * pitch multiplier)
let cachedDuration = 0;
let loadGen = 0;
let lastEndedUrn: string | null = null;
/** Ignore audio:ended events until this timestamp (set on seek to prevent spurious next()). */
let seekGuardUntilMs = 0;
/** Wall-clock time of the last seek operation. */
let lastSeekWallMs = 0;
/** Track position at the last seek (seconds). */
let lastSeekPosition = 0;
const listeners = new Set<() => void>();
const API_PREVIEW_DURATION_MS = 30_000;

/** Stored Tauri event unlisten functions — called on HMR dispose to prevent duplicate listeners. */
const tauriUnlisteners: Array<() => void> = [];
/** Timer ID for the deferred media-position update after a seek. */
let seekPositionTimer: ReturnType<typeof setTimeout> | null = null;

/* ── Crossfade state ─────────────────────────────────────────── */

/** Set when we jump to the next track before the current one ends (overlap crossfade):
 *  the old track's own `audio:ended` must not advance the queue a second time. */
let handoffPending = false;
/** Set by armHandoff: the next loadTrack must not stop the playing track (Rust fades it out). */
let handoffArmed = false;
let handoffTimer: ReturnType<typeof setTimeout> | undefined;

/* ── Seek while streaming ─────────────────────────────────────── */
/** The current track plays from a file that is still downloading. */
let streamingPartial = false;
/** Download progress of the current track, 0..1. */
let streamProgress = 0;
/** A seek past the downloaded part waits here until the bytes arrive. */
let pendingSeek: number | null = null;
/** Audio was paused while waiting for a pending seek; play again after it. */
let resumeAfterPendingSeek = false;
/** The stream decoder refused a seek: wait for the complete file for the next ones. */
let seekNeedsFullFile = false;

/* ── Track analysis (silence at the edges, ending fade-out) ───── */
interface TrackAnalysis {
  durationSecs: number;
  musicStartSecs: number;
  musicEndSecs: number;
  fadeOutStartSecs: number;
}
/** Analysis of the playing track; null until known. */
let currentAnalysis: TrackAnalysis | null = null;
/** Load generation whose quiet intro was already handled (skip silence). */
let silenceIntroGen = -1;
/** Second this play began at: later than 0 when the silence before the music was left out. */
let musicFrom = 0;
/** Disliked tracks skipped in a row (see the player subscription). */
let dislikedSkips = 0;
/** The upcoming track's analysis was already requested for this current track. */
let upcomingAnalyzedFor: string | null = null;

async function analyzeTrack(urn: string, path: string, cachedOnly: boolean) {
  try {
    return await invoke<TrackAnalysis | null>('audio_analyze_track', {
      path,
      cacheKey: urn,
      cachedOnly,
    });
  } catch {
    return null;
  }
}

/** Uses a cached analysis right away, otherwise computes it in the background. */
async function loadAnalysis(urn: string, path: string, gen: number) {
  const quick = await analyzeTrack(urn, path, true);
  if (quick) {
    currentAnalysis = quick;
    return;
  }
  void analyzeTrack(urn, path, false).then((a) => {
    if (a && gen === loadGen && currentUrn === urn) currentAnalysis = a;
  });
}

const CURVE_ID: Record<CrossfadeCurve, number> = { equal: 0, linear: 1, scurve: 2 };

/** Fade-in shape for t in 0..1, mirroring Rust's fade-out of the previous track. */
export function fadeInGain(t: number, curve: CrossfadeCurve): number {
  const x = Math.min(1, Math.max(0, t));
  if (curve === 'linear') return x;
  if (curve === 'scurve') return 0.5 * (1 - Math.cos(Math.PI * x));
  return Math.sin((x * Math.PI) / 2);
}

/** Fades around what the listener does by hand: long enough to be soft, too short to feel slow. */
const PAUSE_FADE_MS = 280;
const SKIP_FADE_MS = 450;
const byHand = (ms: number) => (useSettingsStore.getState().crossfadeOnSkip ? ms : 0);

const setAudible = (playing: boolean) =>
  void invoke(playing ? 'audio_play' : 'audio_pause', { fadeMs: byHand(PAUSE_FADE_MS) }).catch(
    console.error,
  );

/** Arms Rust to keep the current track playing and fade it out once the next one starts, which
 *  rises from silence meanwhile. */
function armHandoff(ms: number) {
  const curve = CURVE_ID[useSettingsStore.getState().crossfadeCurve];
  handoffArmed = true;
  handoffPending = true;
  invoke('audio_set_handoff_fade', { ms: Math.round(ms), curve }).catch(() => {});
  // Safety net: if the next track never loads (end of queue, error), stop the old one. One timer
  // for all handoffs: that of an earlier one used to cut a later one short.
  clearTimeout(handoffTimer);
  handoffTimer = setTimeout(() => {
    if (handoffPending && !hasTrack) invoke('audio_stop').catch(() => {});
    handoffPending = false;
  }, ms + 20000);
}

function endHandoff() {
  clearTimeout(handoffTimer);
  handoffPending = false;
}

/** Seconds of the leaving track heard before a transition that is being tried out. */
export const PREVIEW_LEAD_SECS = 3;

/** Jumps to just before the next transition, to hear it. False when there is none to come. */
export function previewTransition(): boolean {
  const { queue, queueIndex, currentTrack } = usePlayerStore.getState();
  const { crossfadeDuration, crossfadeSmart, crossfadeKeepAlbums } = useSettingsStore.getState();
  const next = queue[queueIndex + 1];
  if (!hasTrack || !next || crossfadeDuration <= 0 || cachedDuration <= crossfadeDuration * 2)
    return false;
  if (crossfadeKeepAlbums && sameAlbum(currentTrack, next)) return false;
  const { at } = planTransition(cachedDuration, currentAnalysis, crossfadeDuration, crossfadeSmart);
  seek(Math.max(0, at - PREVIEW_LEAD_SECS));
  usePlayerStore.getState().resume();
  return true;
}

function sameAlbum(a: Track | undefined | null, b: Track | undefined | null) {
  const album = (t: Track | undefined | null) =>
    t?.enrichment?.album?.title ?? t?.publisher_metadata?.album_title ?? '';
  const x = album(a);
  return !!x && x === album(b) && a?.user?.urn === b?.user?.urn;
}

/* ── Albums without pauses ───────────────────────────────────── */

/** So long before the end the next song of an album is opened. */
const OPEN_AHEAD_SECS = 20;
/** The song that is to stand right behind the playing one; its file, once the engine was asked. */
let behind: { urn: string; info: TrackCacheInfo | null } | null = null;
/** Set while the queue moves on to a song that sounds already. */
let begun: { info: TrackCacheInfo; secs: number | null } | null = null;

/** Disliked tracks and artists not to be played are left out when the queue moves on by itself. An
 *  album of such an artist goes on: its first song played because it was asked for. */
function isUnwanted(track: Track, before: Track | null) {
  const { blockedArtists } = useLibraryLocalStore.getState();
  return (
    isUrnDisliked(track.urn) ||
    (isTrackBlocked(track, blockedArtists) && !(before && isTrackBlocked(before, blockedArtists)))
  );
}

/** The next song, when it goes on from this one without a pause or a transition. */
function nextOfAlbum(): Track | null {
  const { queue, queueIndex, repeat, currentTrack } = usePlayerStore.getState();
  const { crossfadeDuration, crossfadeKeepAlbums } = useSettingsStore.getState();
  const next = queue[queueIndex + 1];
  if (!sameAlbum(currentTrack, next) || isUnwanted(next, currentTrack)) return null;
  if (repeat === 'one' || useSleepTimer.getState().afterTrack) return null;
  return crossfadeDuration > 0 && !crossfadeKeepAlbums ? null : next;
}

/** Has the next song of an album opened ahead, and takes it back when something else is to come. */
function keepNextReady() {
  const left = (cachedDuration - cachedTime) / cachedPlaybackRate;
  const next = hasTrack && left < OPEN_AHEAD_SECS ? nextOfAlbum() : null;
  if (next?.urn === behind?.urn) return;
  if (behind?.info) invoke('audio_clear_next').catch(console.error);
  behind = null;
  if (next) void openAhead(next);
}

async function openAhead(next: Track) {
  const wish: NonNullable<typeof behind> = { urn: next.urn, info: null };
  behind = wish;
  const info = await getCacheInfo(next.urn).catch(() => null);
  if (behind !== wish) return;
  if (!info?.path || isOlderUpload(next, info)) {
    // It may still be on its way to the disk: asked again in a moment.
    setTimeout(() => {
      if (behind === wish) behind = null;
    }, 1000);
    return;
  }
  wish.info = info;
  await invoke('audio_set_next', { path: info.path, cacheKey: next.urn }).catch((e) =>
    console.warn('[Audio] The next song did not open ahead:', e),
  );
  // Taken back while the file was being opened.
  if (!behind) invoke('audio_clear_next').catch(console.error);
}

function notify() {
  for (const l of listeners) l();
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** So long the clock takes to come to the place the engine tells. */
const CLOCK_EVENS_MS = 500;
/** Farther than this from it (seconds of sound) is a jump, not a step of the engine. */
const CLOCK_JUMP_SECS = 0.2;
/** The clock stands when the engine has not moved for so long: paused, or waiting for bytes. */
const CLOCK_STANDS_MS = 150;

function setClock(at: number, lead = 0) {
  cachedTime = at;
  cachedTimeWallMs = performance.now();
  clockLead = lead;
}

/** Returns the current playback position in seconds, interpolated between
 *  Rust tick events so the value is smooth at any frame rate and correct
 *  at any playback speed. */
export function getCurrentTime(): number {
  // A song that still loads does not go on: the lyrics would run ahead of the silence.
  if (!hasTrack || pendingSeek != null) return cachedTime;
  const elapsedMs = Math.min(performance.now() - cachedTimeWallMs, CLOCK_STANDS_MS);
  const lead = clockLead * (1 - elapsedMs / CLOCK_EVENS_MS);
  return cachedTime + (elapsedMs / 1000) * cachedPlaybackRate + lead;
}

/**
 * The engine tells its place in steps of a sound buffer, 43 ms on Windows. Taken as it is, the clock
 * went back at most ticks, and quick lines of a text jumped to the line before and forth again.
 */
function heardAt(place: number) {
  if (place === cachedTime) return;
  const lead = getCurrentTime() - place;
  setClock(place, Math.abs(lead) < CLOCK_JUMP_SECS * cachedPlaybackRate ? lead : 0);
}

/** Clock for decor: never use the outgoing track or advance while audio is held. */
export function readLyricsVideoClock(urn: string) {
  const state = usePlayerStore.getState();
  if (
    !hasTrack ||
    urn !== currentUrn ||
    urn !== state.currentTrack?.urn ||
    pendingSeek != null ||
    state.isBuffering
  )
    return null;
  return {
    seconds: Math.max(0, state.isPlaying ? getCurrentTime() : cachedTime),
    playing: state.isPlaying,
    rate: getEffectivePlaybackRate(),
  };
}

export function getDuration(): number {
  return cachedDuration;
}

/** Returns current position floored to whole seconds.
 *  Use this as a `useSyncExternalStore` snapshot instead of
 *  `() => Math.floor(getCurrentTime())` — that inline function uses
 *  `performance.now()` and can return different values on consecutive
 *  React calls within the same render, causing an infinite loop. */
export function getAudioSecond(): number {
  return Math.floor(cachedTime);
}

/** Can the decoder reach `pos` right now? While streaming, only the downloaded part is safe:
 *  seeking further would block the audio thread waiting for bytes. */
function canSeekTo(pos: number) {
  if (!streamingPartial) return true;
  if (seekNeedsFullFile || cachedDuration <= 0) return false;
  return pos / cachedDuration <= streamProgress - 0.03;
}

/** Waits with a seek until the stream has the bytes for it (see `canSeekTo`). */
function holdSeek(clamped: number) {
  // Not downloaded yet: show the target and wait for the bytes instead of hanging.
  // Hold the audio meanwhile — otherwise it keeps playing the old spot while the UI
  // (lyrics, progress) already shows the new one, and they drift apart.
  if (pendingSeek == null && usePlayerStore.getState().isPlaying) {
    resumeAfterPendingSeek = true;
    invoke('audio_pause').catch(() => {});
  }
  pendingSeek = clamped;
  setClock(clamped);
  seekGuardUntilMs = performance.now() + 60_000;
  lastSeekPosition = clamped;
  usePlayerStore.setState({ isBuffering: true });
  notify();
}

export function seek(seconds: number) {
  if (!hasTrack) return;

  // Clamp: never seek past the end — rodio fires audio:ended immediately if position ≥ duration,
  // which would spuriously advance to the next track.
  const clamped = Math.max(
    0,
    cachedDuration > 0.2 ? Math.min(seconds, cachedDuration - 0.15) : seconds,
  );

  if (!canSeekTo(clamped)) {
    holdSeek(clamped);
    return;
  }
  pendingSeek = null;
  const resume = resumeAfterPendingSeek;
  resumeAfterPendingSeek = false;

  // Guard: ignore audio:ended for 800ms after seek — Rodio can emit ended mid-seek.
  // Extended guard: store seek position so audio:ended listener can reject events
  // that fire too early relative to the expected remaining playtime.
  seekGuardUntilMs = performance.now() + 800;
  lastSeekWallMs = performance.now();
  lastSeekPosition = clamped;

  const gen = loadGen;
  invoke('audio_seek', { position: clamped })
    .catch((e) => {
      // The answer is about a track that has been left.
      if (gen !== loadGen) return;
      // Still streaming and the decoder can't jump there yet: wait for the download
      // instead of leaving the UI on the new spot while the audio stays on the old one.
      if (streamingPartial) {
        seekNeedsFullFile = true;
        holdSeek(clamped);
      } else console.error(e);
    })
    .finally(() => {
      if (gen !== loadGen) return;
      usePlayerStore.setState({ isBuffering: false });
      if (resume && usePlayerStore.getState().isPlaying) invoke('audio_play').catch(() => {});
    });
  setClock(clamped);
  notify();
  // Debounce the media-position update so rapid scrubbing doesn't queue many IPC calls.
  if (seekPositionTimer !== null) clearTimeout(seekPositionTimer);
  seekPositionTimer = setTimeout(() => {
    seekPositionTimer = null;
    updateMediaPosition();
  }, 150);
}

export function handlePrev() {
  if (getCurrentTime() - musicFrom > 3) {
    seek(musicFrom);
  } else {
    usePlayerStore.getState().prev();
  }
}

/* ── Native audio control ────────────────────────────────────── */

/** The track of the latest entry in the listening history. */
let recordedUrn: string | null = null;
/** A loaded track that has not sounded yet: the one from last time is loaded at every start. */
let unrecorded: Track | null = null;
/** The statistics count the time that was listened, not the length of what was started. */
const reportListened = (id: string, listenedMs: number) => {
  saveOpenPlay(null);
  api(`/history/${encodeURIComponent(id)}/listened`, {
    method: 'POST',
    silent: true,
    body: JSON.stringify({ listenedMs }),
  }).catch(() => {});
};
const listenMeter = createListenMeter(reportListened);
/** The program was closed in the middle of this play. */
let cutOffPlay = loadOpenPlay();

/** Records to the listening history what has just begun to sound (fire-and-forget). */
function recordPlay(track: Track) {
  unrecorded = null;
  recordedUrn = track.urn;
  if (cutOffPlay) reportListened(cutOffPlay.id, cutOffPlay.ms);
  cutOffPlay = null;
  const entry = api<{ id?: string } | null>('/history', {
    method: 'POST',
    silent: true,
    body: JSON.stringify({
      scTrackId: track.urn,
      title: track.title,
      // Same artist the player shows, not the uploader's handle (re-uploaders use names like 42CF80).
      artistName: getArtistDisplay(track).primary || track.user?.username || '',
      artistUrn: track.user?.urn || null,
      artworkUrl: track.artwork_url || null,
      duration: track.duration || 0,
    }),
  });
  listenMeter.begin(entry.then((saved) => saved?.id ?? null).catch(() => null));
}

/** Remembers the second for the next start of the app, and how much of the song was heard. */
function keepPlace() {
  if (!hasTrack || !currentUrn) return;
  placeSavedMs = performance.now();
  const play = listenMeter.now();
  if (play) saveOpenPlay(play);
  savePlace(currentUrn, cachedTime, cachedDuration);
}
globalThis.addEventListener?.('pagehide', keepPlace);

function stopTrack(fadeMs = 0) {
  invoke('audio_stop', { fadeMs }).catch(console.error);
  hasTrack = false;
  cachedTime = 0;
}

export async function switchAudioDevice(deviceName: string | null, manual = false) {
  if (manual) {
    await invoke('audio_set_follow_default_output', { follow: deviceName == null });
  }

  await invoke('audio_switch_device', { deviceName });
}

/** Reload the current track on new audio device, preserving position */
export async function reloadCurrentTrack() {
  const track = usePlayerStore.getState().currentTrack;
  if (!track) return;
  const wasPlaying = usePlayerStore.getState().isPlaying;
  const pos = cachedTime;
  await loadTrack(track);
  // Another track was chosen while this one was loading.
  if (currentUrn !== track.urn || !hasTrack) return;
  // The same play goes on.
  if (recordedUrn === track.urn) unrecorded = null;
  if (pos > 0) seek(pos);
  if (!wasPlaying) invoke('audio_pause').catch(console.error);
}

function getLoadErrorText(error: unknown): string | null {
  let message: string | null = null;

  if (typeof error === 'string') {
    message = error;
  } else if (error instanceof Error) {
    message = error.message;
  } else if (typeof error === 'object' && error) {
    if ('message' in error && typeof error.message === 'string') {
      message = error.message;
    } else if ('error' in error && typeof error.error === 'string') {
      message = error.error;
    }
  }

  if (!message) {
    const fallback = String(error).trim();
    if (fallback && fallback !== '[object Object]') {
      message = fallback;
    }
  }

  if (!message) return null;

  const normalized = message
    .trim()
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^Command [^:]+ failed:\s*/i, '');

  const unquoted =
    normalized.startsWith('"') && normalized.endsWith('"')
      ? normalized.slice(1, -1).trim()
      : normalized;

  const sanitized = unquoted
    .replace(/\bhttps?:\/\/[^\s"')\]]+/gi, '')
    .replace(/\bscproxy:\/\/[^\s"')\]]+/gi, '')
    .replace(/\b(Bearer)\s+[A-Za-z0-9._~-]+/gi, '$1 [redacted]')
    .replace(
      /\b(oauth_token|token|sig|signature|client_id|x-session-id)=([^&\s]+)/gi,
      '$1=[redacted]',
    )
    .replace(/\s+\bfrom\b\s*(?=$|[):;,.])/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([):;,.])/g, '$1')
    .trim();

  return sanitized || null;
}

type TrackMetadataPatch = Partial<Track> & {
  full_duration?: number;
};

function getResolvedDurationMs(track: {
  duration?: number;
  full_duration?: number;
}): number | null {
  if (typeof track.full_duration === 'number' && track.full_duration > 0) {
    return track.full_duration;
  }
  if (typeof track.duration === 'number' && track.duration > 0) {
    return track.duration;
  }
  return null;
}

function getPreviewResolveUrl(track: Pick<Track, 'duration' | 'permalink_url'>): string | null {
  if (track.duration !== API_PREVIEW_DURATION_MS || !track.permalink_url) {
    return null;
  }

  try {
    const url = new URL(track.permalink_url);
    return url.hostname.endsWith('soundcloud.com') ? url.toString() : null;
  } catch {
    return null;
  }
}

function mergeTrackMetadata(base: Track, patch: TrackMetadataPatch): Track {
  const resolvedDuration = getResolvedDurationMs(patch);

  return {
    ...base,
    ...patch,
    duration:
      resolvedDuration == null ||
      (resolvedDuration === API_PREVIEW_DURATION_MS && base.duration > API_PREVIEW_DURATION_MS)
        ? base.duration
        : resolvedDuration,
    permalink_url: patch.permalink_url ?? base.permalink_url,
    user: patch.user ? { ...base.user, ...patch.user } : base.user,
  };
}

/** Shows what is known of the track now and keeps it for the lists on the disk. */
function keepTrackMetadata(track: Track) {
  usePlayerStore.getState().replaceTrackMetadata(track);
  void rememberTracks([track]);

  if (useSettingsStore.getState().cacheListenedTracks) {
    void rememberRecentlyPlayed(track);
    // Warm the permanent image cache by requesting the artwork URL via the proxy
    const artworkUrl = track.artwork_url ?? track.user?.avatar_url;
    if (artworkUrl) {
      const cached = proxiedAssetUrl(art(artworkUrl));
      if (cached) {
        const img = new Image();
        img.src = cached;
      }
    }
  }
}

function commitTrackMetadata(track: Track) {
  keepTrackMetadata(track);
  if (currentUrn !== track.urn) return;

  if (track.duration <= 0) {
    updateMetadata(track);
    return;
  }

  const durationSecs = track.duration / 1000;
  fallbackDuration = durationSecs;
  cachedDuration = durationSecs;
  updateMetadata(track, durationSecs);
  notify();
}

async function fetchFreshTrackMetadata(track: Track): Promise<Track> {
  // Without a session the server answers 401 (48 of those in desktop.log) and the stream URLs
  // do not come from this response anyway, so anonymous playback skips the request.
  if (!getSessionId()) return track;
  try {
    const freshTrack = await api<Track>(`/tracks/${encodeURIComponent(track.urn)}`, {
      silent: true,
    });
    return mergeTrackMetadata(track, freshTrack);
  } catch (error) {
    console.warn('[Audio] Failed to hydrate track metadata:', error);
    return track;
  }
}

async function resolveTrackMetadata(track: Track): Promise<Track> {
  const resolveUrl = getPreviewResolveUrl(track);
  if (!resolveUrl) return track;

  try {
    const resolvedTrack = await resolveTrackFromStreaming(resolveUrl);
    return mergeTrackMetadata(track, resolvedTrack);
  } catch (error) {
    console.warn('[Audio] Failed to resolve preview duration:', error);
    return track;
  }
}

/** Tells the player what it plays: the codec and the bitrate of the file itself. */
function showStream({ bytes, codec, source }: TrackCacheInfo) {
  const kbps = bitrateOf(bytes, cachedDuration);
  usePlayerStore.getState().setStream({ codec, kbps, source });
}

/** Tracks chosen faster than this are being flicked through: only the last one is loaded. */
const FLICK_MS = 350;
let lastLoadMs = Number.NEGATIVE_INFINITY;

/** Forgets all that was known of the last track. */
function beginTrack(track: Track, at: number) {
  streamingPartial = false;
  streamProgress = 0;
  pendingSeek = null;
  resumeAfterPendingSeek = false;
  seekNeedsFullFile = false;
  currentAnalysis = null;
  musicFrom = 0;
  upcomingAnalyzedFor = null;
  behind = null;
  currentUrn = track.urn;
  lastPlace = null;

  // Reset seek guards on new track load
  seekGuardUntilMs = 0;
  lastSeekWallMs = 0;
  lastSeekPosition = 0;

  fallbackDuration = track.duration / 1000;
  cachedDuration = fallbackDuration;
  setClock(at);
}

/** The next song of an album has begun by itself: nothing is loaded, only the page goes over to it. */
function goOnWith(track: Track, { info, secs }: NonNullable<typeof begun>) {
  const gen = ++loadGen;
  beginTrack(track, 0);
  if (secs) {
    fallbackDuration = secs;
    cachedDuration = secs;
    updateMetadata(track, secs);
  }
  usePlayerStore.setState({ downloadProgress: null });
  showStream(info);
  notify();
  void hydrateTrackMetadata(track, gen);
  useCachedUrnsStore.getState().markCached(track.urn);
  void markTrackPlayed(track.urn).catch(() => {});
  void loadAnalysis(track.urn, info.path, gen);
  afterLoad(track, gen, false, 0);
}

/** `leaveMs`: the track that plays fades out over this long, and this one rises. */
async function loadTrack(track: Track, leaveMs = 0) {
  const gen = ++loadGen;
  const flicking = performance.now() - lastLoadMs < FLICK_MS;
  lastLoadMs = performance.now();
  /** Automatic transition: this track rises while the previous one fades out. */
  const rises = handoffArmed;
  if (handoffArmed) {
    // Overlapping crossfade: the old track keeps playing until the new one starts,
    // then Rust fades it out. Just forget it on our side.
    handoffArmed = false;
    hasTrack = false;
    cachedTime = 0;
  } else {
    endHandoff();
    stopTrack(leaveMs);
  }
  const urn = track.urn;
  const goOnFrom = lastPlace?.urn === urn ? lastPlace.at : 0;
  beginTrack(track, goOnFrom);
  usePlayerStore.setState({ downloadProgress: null, isBuffering: true });
  usePlayerStore.getState().setStream(null);
  notify();

  if (flicking) {
    await new Promise((resolve) => setTimeout(resolve, FLICK_MS - 100));
    if (gen !== loadGen) return;
  }
  void hydrateTrackMetadata(track, gen);

  // "Skip stuck tracks": still not playing after N seconds → move on.
  const stuckSecs = useSettingsStore.getState().stuckSkipSecs;
  if (stuckSecs > 0) {
    setTimeout(() => {
      if (gen !== loadGen || hasTrack || !usePlayerStore.getState().isPlaying) return;
      toast(i18n.t('track.stuckSkipped'), { description: track.title });
      skipUnplayable();
    }, stuckSecs * 1000);
  }

  // Sync EQ state to Rust
  const { eqEnabled, eqGains, normalizeVolume } = useSettingsStore.getState();
  invoke('audio_set_eq', { enabled: eqEnabled, gains: eqGains }).catch(console.error);
  invoke('audio_set_normalization', { enabled: normalizeVolume }).catch(console.error);

  // Sync volume + playback rate (pitch is folded into the speed value sent to Rust)
  sendVolume();
  const initialRate = getEffectivePlaybackRate();
  cachedPlaybackRate = initialRate;
  cachedTimeWallMs = performance.now();
  invoke('audio_set_playback_rate', { rate: initialRate }).catch(console.error);

  try {
    const highQualityStreaming = useSettingsStore.getState().highQualityStreaming;

    // Strategy 1: Cache hit — instant (evict and re-download if decode fails)
    let cached = await getCacheInfo(urn);
    // Left before it began: a download now would only take the place of the chosen track.
    if (gen !== loadGen) return;
    if (cached && isOlderUpload(track, cached) && mayTakeAnew(urn)) {
      await removeCachedTrack(urn).catch(() => {});
      forgetTextPlace(urn);
      if (gen !== loadGen) return;
      cached = null;
    }
    if (cached?.path) {
      useCachedUrnsStore.getState().markCached(urn);
      try {
        const loadResult = await invoke<{ duration_secs: number | null }>('audio_load_file', {
          path: cached.path,
          cacheKey: urn,
          startPaused: !usePlayerStore.getState().isPlaying,
        });
        if (gen !== loadGen) return;
        void markTrackPlayed(urn).catch(() => {});
        if (loadResult?.duration_secs) {
          fallbackDuration = loadResult.duration_secs;
          cachedDuration = loadResult.duration_secs;
          updateMetadata(track, loadResult.duration_secs);
          notify();
        }
        showStream(cached);
        // Saved while only a low copy was taken: the richer one is ready by the next play.
        if (canDownload()) {
          invoke('track_preload', { entries: [preloadEntry(track)] }).catch(() => {});
        }
        await loadAnalysis(urn, cached.path, gen);
        if (gen !== loadGen) return;
        afterLoad(track, gen, rises, goOnFrom);
        return;
      } catch (cacheLoadErr) {
        if (gen !== loadGen) return;
        console.warn('[Audio] Cached file did not open:', cacheLoadErr);
        await dropUnreadable(urn);
      }
    }

    // Offline mode chosen by hand: nothing is fetched, a track that isn't on disk is skipped
    // (one shared notice, so a run of missing tracks doesn't stack toasts).
    if (useAppStatusStore.getState().offlineBypass) {
      toast(i18n.t(cached ? 'track.loadError' : 'offline.skipNotCached'), { id: 'offline-skip' });
      const { queue, queueIndex, next, pause } = usePlayerStore.getState();
      if (queueIndex < queue.length - 1) next();
      else pause();
      return;
    }

    // Strategy 2: Download full track to cache — Rust picks storage/API internally
    usePlayerStore.setState({ downloadProgress: 0 });

    // Sources in the user's order (Settings → Sources). Fallback sites search by
    // artist + title; the result is cached under this URN, so likes and playlists work.
    const fromFallback = (source: string) => () =>
      invoke<TrackCacheInfo>('track_cache_from_fallback', {
        urn,
        artist: getArtistDisplay(track).primary,
        title: getDisplayTitle(track),
        durationMs: track.duration || null,
        sources: [source],
      });
    const enabled = useSettingsStore
      .getState()
      .musicSources.filter((s) => s.enabled)
      .map((s) => s.id);
    // "SoundCloud" = direct first, then our mirror right away: the mirror answers in a few
    // seconds for tracks SoundCloud won't give anonymously, while YouTube needs yt-dlp
    // (~7 s just to find the track), so it's tried only after both.
    // A track the mirror already had no stream for would spend ~8 s failing there again: try
    // the fallback sources first. (Not the track's preview/blocked flag: SoundCloud often still
    // streams those, and YouTube downloads can crawl.) SoundCloud stays last in that case.
    const scClosed = isRefusedMirror(urn);
    const order = scClosed
      ? [
          ...enabled.filter((id) => id !== 'soundcloud'),
          ...enabled.filter((id) => id === 'soundcloud'),
        ]
      : enabled;
    const steps = order.flatMap((id) =>
      id === 'soundcloud'
        ? [
            // Skip the direct attempt for tracks SoundCloud already refused recently.
            ...(isRefusedDirect(urn)
              ? []
              : [
                  () =>
                    ensureTrackCached(urn, highQualityStreaming, true).catch((e) => {
                      if (isRefusal(e)) rememberRefusedDirect(urn);
                      throw e;
                    }),
                ]),
            () =>
              ensureTrackCached(urn, highQualityStreaming).catch((e) => {
                if (isRefusal(e)) rememberRefusedMirror(urn);
                throw e;
              }),
          ]
        : [fromFallback(id)],
    );
    if (steps.length === 0) steps.push(() => ensureTrackCached(urn, highQualityStreaming, true));

    let download: Promise<TrackCacheInfo> = steps[0]();
    for (const step of steps.slice(1)) {
      download = download.catch((error) => {
        if (gen !== loadGen) throw error;
        console.warn('[Audio] Source failed, trying the next one:', error);
        return step();
      });
    }
    // Don't leave an unhandled rejection if streaming wins and the download later fails.
    download.catch(() => {});

    // Play while downloading: Rust starts from the growing cache file as soon as the first
    // ~160 KB arrive. Falls back to the full-file path when the source can't be streamed.
    // Whichever is ready first wins: the stream, or the full file (non-streamable sources).
    // If the file wins, audio_load_file bumps Rust's load generation and cancels the stream wait.
    const streamed = await Promise.race([
      invoke<{ streaming: boolean; duration_secs: number | null }>('audio_load_stream', {
        urn,
        startPaused: !usePlayerStore.getState().isPlaying,
        waitMs: 15000,
      }).catch(() => null),
      download.then(
        () => null,
        () => null,
      ),
    ]);
    if (gen !== loadGen) return;
    if (streamed?.streaming) {
      usePlayerStore.setState({ downloadProgress: null });
      streamingPartial = true;
      const finishStream = () => {
        if (gen !== loadGen) return;
        streamingPartial = false;
        if (pendingSeek != null) seek(pendingSeek);
      };
      download.then(finishStream, finishStream);
      download
        .then((info) => {
          if (gen === loadGen && info?.path) void loadAnalysis(urn, info.path, gen);
        })
        .catch(() => {});
      if (streamed.duration_secs) {
        fallbackDuration = streamed.duration_secs;
        cachedDuration = streamed.duration_secs;
        updateMetadata(track, streamed.duration_secs);
        notify();
      }
      download
        .then((info) => {
          if (gen === loadGen) showStream(info);
          void enforceAudioCacheLimit().catch(console.error);
        })
        .catch((e) => console.warn('[Audio] Background download failed after stream start:', e));
      afterLoad(track, gen, rises, goOnFrom);
      return;
    }

    const cachedInfo = await download;
    if (gen !== loadGen) return;
    usePlayerStore.setState({ downloadProgress: null });

    let loadResult: { duration_secs: number | null };
    try {
      loadResult = await invoke<{ duration_secs: number | null }>('audio_load_file', {
        path: cachedInfo.path,
        cacheKey: urn,
        startPaused: !usePlayerStore.getState().isPlaying,
      });
    } catch (decodeErr) {
      await dropUnreadable(urn);
      throw decodeErr;
    }
    if (loadResult?.duration_secs) {
      fallbackDuration = loadResult.duration_secs;
      cachedDuration = loadResult.duration_secs;
      updateMetadata(track, loadResult.duration_secs);
      notify();
    }
    showStream(cachedInfo);
    void enforceAudioCacheLimit().catch(console.error);

    if (gen !== loadGen) return;
    await loadAnalysis(urn, cachedInfo.path, gen);
    if (gen !== loadGen) return;
    afterLoad(track, gen, rises, goOnFrom);
  } catch (e) {
    console.error('[Audio] Load failed:', e);
    usePlayerStore.setState({ downloadProgress: null });
    usePlayerStore.getState().setStream(null);
    if (gen !== loadGen) return;
    const errorText = getLoadErrorText(e);
    toast.error(i18n.t('track.loadError'), {
      description: errorText ? `${track.title}: ${errorText}` : track.title,
      action: {
        label: i18n.t('settings.reportShort'),
        onClick: () => reportProblem(`${i18n.t('track.loadError')}: ${track.title} (${track.urn})`),
      },
    });
    skipUnplayable();
  } finally {
    if (gen === loadGen) {
      usePlayerStore.getState().setBuffering(false);
    }
  }
}

/** Skip a track that can't play instead of stopping the music (pause at the queue's end). */
function skipUnplayable() {
  const { queue, queueIndex, repeat, next, pause } = usePlayerStore.getState();
  if (queueIndex < queue.length - 1 || repeat === 'all') next();
  else pause();
}

function afterLoad(track: Track, gen: number, rises: boolean, goOnFrom: number) {
  if (gen !== loadGen) {
    invoke('audio_stop').catch(console.error);
    return;
  }
  hasTrack = true;
  cachedTimeWallMs = performance.now();

  const historyTrack =
    usePlayerStore.getState().currentTrack?.urn === track.urn
      ? usePlayerStore.getState().currentTrack
      : track;

  // A song that repeats itself is one play: its time goes on counting for the entry it already has.
  const loops = usePlayerStore.getState().repeat === 'one' && historyTrack?.urn === recordedUrn;
  unrecorded = historyTrack?.urn && historyTrack.title && !loops ? historyTrack : null;

  const isPlaying = usePlayerStore.getState().isPlaying;

  endHandoff();
  // Silence before the first sound would be a hole in the middle of the transition.
  const from =
    rises && useSettingsStore.getState().crossfadeSmart && !streamingPartial
      ? startOfMusic(currentAnalysis)
      : 0;
  if (from > 0) {
    musicFrom = from;
    setClock(from);
    lastSeekPosition = from;
    seekGuardUntilMs = performance.now() + 800;
    invoke('audio_seek', { position: from, keepFades: true }).catch(console.error);
  } else if (goOnFrom > 0) {
    seek(goOnFrom);
  }
  setAudible(isPlaying);
  updatePlaybackState(isPlaying);
  updateMediaPosition();
  preloadQueue();
}

async function hydrateTrackMetadata(track: Track, gen: number) {
  const playing = () => gen === loadGen && currentUrn === track.urn;
  // The title and the length may have come before the cover: only the cover is added to them.
  const showCover = (cover: string) => {
    const shown = usePlayerStore.getState().currentTrack;
    if (!playing() || shown?.urn !== track.urn || shown.artwork_url) return;
    const covered = { ...shown, artwork_url: cover };
    keepTrackMetadata(covered);
    updateMetadata(covered, cachedDuration || undefined);
  };
  // The upload itself mostly tells enough to find a cover, and the server can take seconds.
  let early: string | null = null;
  const search = findMissingArtwork(track).then((cover) => {
    early = cover ?? null;
    if (cover) showCover(cover);
  });

  let nextTrack = await fetchFreshTrackMetadata(track);
  if (!playing()) return;

  nextTrack = await resolveTrackMetadata(nextTrack);
  if (!playing()) return;
  commitTrackMetadata({ ...nextTrack, artwork_url: nextTrack.artwork_url ?? early });
  await search;
  const cover = early ?? (await findMissingArtwork(nextTrack));
  if (cover) showCover(cover);
}

function handleTrackEnd(broke = false) {
  const state = usePlayerStore.getState();
  if (!state.isPlaying || pauseAfterTrack()) return;
  if (state.repeat === 'one' && !broke) {
    // rodio sink is empty after track ends — must reload
    if (state.currentTrack) void loadTrack(state.currentTrack);
  } else {
    const { queue, queueIndex, currentTrack } = state;
    const isLast = queueIndex >= queue.length - 1;
    // The queue can be emptied while its last track still plays.
    if (currentTrack && (queue.length === 0 || (isLast && state.repeat === 'off'))) {
      void autoplayRelated(currentTrack);
    } else {
      // Clear currentUrn so subscriber detects change even if next track has same URN
      currentUrn = null;
      usePlayerStore.getState().next();
    }
  }
}

/* ── Tauri event listeners ───────────────────────────────────── */

/** Register a Tauri event listener and store its unlisten function for cleanup. */
function tauriListen<T>(event: string, handler: (e: { payload: T }) => void): void {
  listen<T>(event, handler)
    .then((unlisten) => tauriUnlisteners.push(unlisten))
    .catch(console.error);
}

tauriListen<number>('audio:tick', (event) => {
  // During an overlapping crossfade the ticks still come from the outgoing track.
  if (handoffPending && !hasTrack) return;
  // Right after a seek Rust can still emit ticks with the old position; taking them
  // would snap the progress bar and lyrics back before they catch up again.
  if (performance.now() < seekGuardUntilMs && Math.abs(event.payload - lastSeekPosition) > 1) {
    return;
  }
  heardAt(event.payload);
  if (usePlayerStore.getState().isPlaying) {
    if (unrecorded) recordPlay(unrecorded);
    const now = performance.now();
    listenMeter.tick(now);
    if (now - placeSavedMs > PLACE_EVERY_MS) keepPlace();
  }
  if (cachedDuration <= 0) cachedDuration = fallbackDuration;
  notify();

  const {
    crossfadeDuration: crossfadeSecs,
    crossfadeKeepAlbums,
    crossfadeSmart,
    skipSilence,
  } = useSettingsStore.getState();
  const player = usePlayerStore.getState();

  // ── Skip silence: jump over a quiet intro once, and treat the music's end as the track's
  // end (the analysis only knows the edges, so pauses inside the track stay).
  const sa = skipSilence && hasTrack && !handoffPending ? currentAnalysis : null;
  if (sa && silenceIntroGen !== loadGen) {
    silenceIntroGen = loadGen;
    if (sa.musicStartSecs > 1 && cachedTime < sa.musicStartSecs - 0.5) {
      musicFrom = sa.musicStartSecs;
      seek(musicFrom);
      return;
    }
  }
  const musicEnd =
    sa && sa.musicEndSecs > 0 && sa.musicEndSecs < cachedDuration - 1.5
      ? sa.musicEndSecs
      : cachedDuration;
  if (
    musicEnd < cachedDuration &&
    cachedTime >= musicEnd &&
    player.isPlaying &&
    player.repeat !== 'one'
  ) {
    recordFullPlay();
    hasTrack = false;
    handleTrackEnd();
    return;
  }

  keepNextReady();

  // ── Crossfade: start the next track while this one is still playing ──
  // Rust keeps the old track on the mixer and fades it out; the new one fades in.
  if (
    crossfadeSecs > 0 &&
    !handoffPending &&
    !useSleepTimer.getState().afterTrack &&
    player.isPlaying &&
    player.repeat !== 'one' &&
    cachedDuration > crossfadeSecs * 2
  ) {
    const nextTrack = player.queue[player.queueIndex + 1];
    const keepGapless = crossfadeKeepAlbums && sameAlbum(player.currentTrack, nextTrack);
    const plan = planTransition(musicEnd, currentAnalysis, crossfadeSecs, crossfadeSmart);
    const remaining = plan.at + plan.length - cachedTime;
    const follows = nextTrack || player.repeat === 'all';
    if (follows && remaining > 0.3 && cachedTime >= plan.at && !keepGapless) {
      armHandoff(remaining * 1000);
      recordFullPlay();
      handleTrackEnd();
    }
  }

  // Analyse the next track ahead of time, so its natural fade-out is known when it plays.
  if (currentUrn && upcomingAnalyzedFor !== currentUrn && cachedDuration - cachedTime < 45) {
    upcomingAnalyzedFor = currentUrn;
    const next = player.queue[player.queueIndex + 1];
    if (next?.urn) {
      void getCacheInfo(next.urn).then((info) => {
        if (info?.path) void analyzeTrack(next.urn, info.path, false);
      });
    } else if (player.currentTrack && player.repeat === 'off') {
      // The queue ends here: what goes on after it is found before the silence, not in it.
      void fillQueue(player.currentTrack);
    }
  }
});

tauriListen<{ urn: string; progress: number }>('track:download-progress', (event) => {
  const { urn, progress } = event.payload;
  if (urn === currentUrn) {
    // Not shown any more = the song already plays, and nothing would hide the bar once again.
    if (usePlayerStore.getState().downloadProgress !== null)
      usePlayerStore.setState({ downloadProgress: progress });
    streamProgress = Math.max(streamProgress, progress);
    if (pendingSeek != null && canSeekTo(pendingSeek)) seek(pendingSeek);
  }
});

/** An `ended` that came during the seek guard may be real (seek right to the end):
 *  check again once the guard is over instead of dropping it and stalling. */
let endedRecheck: ReturnType<typeof setTimeout> | null = null;
function recheckEndedLater() {
  const urn = currentUrn;
  if (endedRecheck) clearTimeout(endedRecheck);
  endedRecheck = setTimeout(() => {
    endedRecheck = null;
    if (!urn || currentUrn !== urn || !hasTrack || handoffPending) return;
    if (cachedDuration > 0 && cachedDuration - cachedTime < 1.5) {
      recordFullPlay();
      hasTrack = false;
      handleTrackEnd();
    }
  }, 1300);
}

tauriListen<{ key: string | null; duration_secs: number | null }>('audio:advanced', (event) => {
  if (handoffPending) return;
  const { key, duration_secs: secs } = event.payload;
  recordFullPlay();
  const info = behind?.urn === key ? behind?.info : null;
  if (!info || nextOfAlbum()?.urn !== key || !usePlayerStore.getState().isPlaying) {
    // Something else was chosen in the last moment.
    stopTrack();
    handleTrackEnd();
    return;
  }
  hasTrack = false;
  // The same song can stand in the queue twice in a row.
  currentUrn = null;
  begun = { info, secs };
  usePlayerStore.getState().next();
  begun = null;
});

/** Tracks whose file was thrown out. Once in a run: the source itself may give nothing better. */
const takenAnew = new Set<string>();

function canDownload(): boolean {
  const { offlineBypass, navigatorOnline } = useAppStatusStore.getState();
  return !offlineBypass && navigatorOnline;
}

/**
 * Throws out a file that did not open, to be downloaded again. Without a network it stays: there is
 * nothing to put in its place, and the disk may only have failed to read it this once.
 */
async function dropUnreadable(urn: string) {
  if (canDownload()) await removeCachedTrack(urn).catch(() => {});
}

function mayTakeAnew(urn: string): boolean {
  if (!canDownload() || takenAnew.has(urn)) return false;
  takenAnew.add(urn);
  return true;
}

/** Downloads a broken file again and goes on from where it broke. False: there is no way to. */
function takeFileAnew(): boolean {
  const urn = currentUrn;
  if (!urn || !mayTakeAnew(urn)) return false;
  console.warn('[Audio] The file is broken, downloading it again:', urn);
  const gen = loadGen;
  void removeCachedTrack(urn)
    .catch(() => {})
    .then(() => {
      if (gen === loadGen) return reloadCurrentTrack();
    });
  return true;
}

tauriListen<boolean>('audio:ended', ({ payload: broke }) => {
  // The queue already moved on for an overlapping crossfade.
  if (handoffPending) return;
  // A broken file cannot be read any further: its end is never a spurious one.
  if (broke && takeFileAnew()) return;
  // Suppress spurious ended events fired by Rodio during/immediately after a seek
  if (!broke && performance.now() < seekGuardUntilMs) {
    recheckEndedLater();
    return;
  }

  // Extended seek guard: block audio:ended if it fires significantly earlier than
  // the expected remaining playtime. E.g. seeking to 5s before end → guard 4s.
  // This catches Rodio emitting ended 1-2s after seek instead of waiting.
  if (!broke && lastSeekWallMs > 0 && cachedDuration > 0) {
    const expectedRemainingMs =
      ((cachedDuration - lastSeekPosition) / Math.max(1, cachedPlaybackRate)) * 1000;
    const elapsedSinceSeekMs = performance.now() - lastSeekWallMs;
    // If ended fires >1.5s before the expected end, it's a spurious Rodio event
    if (elapsedSinceSeekMs < expectedRemainingMs - 1500) {
      recheckEndedLater();
      return;
    }
  }

  recordFullPlay();
  hasTrack = false;
  handleTrackEnd(broke);
});

function recordFullPlay() {
  if (!currentUrn) return;
  // Засчитываем full_play только если трек реально игрался: либо ≥30s,
  // либо проиграно ≥50% длительности (для коротких треков). Иначе это
  // зависшая загрузка / зеро-длительность баг — не отправляем.
  const playedEnough =
    cachedTime >= SKIP_THRESHOLD_SEC ||
    (cachedDuration > 0 && cachedTime >= cachedDuration * FULL_PLAY_RATIO);
  if (playedEnough) {
    const positionPct = cachedDuration > 0 ? Math.min(1, cachedTime / cachedDuration) : undefined;
    recordEvent('full_play', currentUrn, positionPct);
    const cur = usePlayerStore.getState().currentTrack;
    if (cur?.urn === currentUrn) useWaveTasteStore.getState().finished(cur);
    const cluster = getUrnCluster(currentUrn);
    if (cluster) recordClusterFeedback(cluster, 'complete');
  }
  lastEndedUrn = currentUrn;
}

/* ── Store subscriber ────────────────────────────────────────── */

type PlayerState = ReturnType<typeof usePlayerStore.getState>;

function followPlayer(state: PlayerState, prev: PlayerState) {
  const nextUrn = state.currentTrack?.urn ?? null;
  // The same song can stand in the queue twice in a row.
  const jumped = state.queue === prev.queue && state.queueIndex !== prev.queueIndex;
  const trackChanged = nextUrn !== currentUrn || (jumped && nextUrn !== null);
  const playToggled = state.isPlaying !== prev.isPlaying;

  if (trackChanged) {
    const previousUrn = currentUrn;
    const previousTime = cachedTime;
    const previousHadTrack = hasTrack;

    if (
      previousUrn &&
      previousHadTrack &&
      previousTime < SKIP_THRESHOLD_SEC &&
      previousUrn !== lastEndedUrn
    ) {
      const previousDuration = cachedDuration > 0 ? cachedDuration : fallbackDuration;
      const positionPct = previousDuration > 0 ? previousTime / previousDuration : undefined;
      recordEvent('skip', previousUrn, positionPct);
      if (prev.currentTrack?.urn === previousUrn) {
        useWaveTasteStore.getState().skipped(prev.currentTrack, previousTime);
      }
    }
    lastEndedUrn = null;

    if (state.currentTrack) {
      // Unwanted tracks are skipped without loading, but only when the queue moves on by itself
      // (same queue, next index). One you pick yourself (from Dislikes, a list or the queue) plays:
      // skipping it turned every pick into a chain of skips and froze the UI. The skip runs on the
      // next tick, not inside this listener (it used to recurse until the stack overflowed), and a
      // full lap of skips stops playback.
      const advanced =
        state.queue === prev.queue &&
        (state.queueIndex === prev.queueIndex + 1 ||
          (state.queueIndex === 0 && prev.queueIndex === state.queue.length - 1));
      if (advanced && isUnwanted(state.currentTrack, prev.currentTrack)) {
        currentUrn = null;
        fallbackDuration = 0;
        cachedDuration = 0;
        cachedTime = 0;
        hasTrack = false;
        usePlayerStore.getState().setStream(null);
        notify();
        dislikedSkips += 1;
        const { queue } = usePlayerStore.getState();
        if (dislikedSkips > Math.max(1, queue.length)) {
          dislikedSkips = 0;
          usePlayerStore.getState().pause();
        } else {
          setTimeout(() => usePlayerStore.getState().next(), 0);
        }
        return;
      }
      dislikedSkips = 0;
      updateMetadata(state.currentTrack);
      // Switched by hand while playing: neither track starts or ends with a jolt.
      if (begun) goOnWith(state.currentTrack, begun);
      else void loadTrack(state.currentTrack, prev.isPlaying ? byHand(SKIP_FADE_MS) : 0);
    } else {
      stopTrack();
      currentUrn = null;
      fallbackDuration = 0;
      cachedDuration = 0;
      usePlayerStore.getState().setStream(null);
      notify();
    }
    return;
  }

  if (playToggled && !trackChanged) {
    if (state.isPlaying) {
      // The sleep timer leaves the music silent.
      sendVolume();
      if (!hasTrack && state.currentTrack) {
        void loadTrack(state.currentTrack);
      } else {
        setAudible(true);
      }
    } else {
      setAudible(false);
      keepPlace();
    }
    updatePlaybackState(state.isPlaying);
  }

  if (state.volume !== prev.volume) sendVolume();

  if (
    state.playbackRate !== prev.playbackRate ||
    state.pitchSemitones !== prev.pitchSemitones ||
    state.pitchControlMode !== prev.pitchControlMode
  ) {
    const rate = getEffectivePlaybackRate();
    setClock(getCurrentTime()); // capture interpolated position before rate changes
    cachedPlaybackRate = rate;
    invoke('audio_set_playback_rate', { rate }).catch(console.error);
  }
}

// The saved song would be fetched past a proxy that the native side has not been told of yet.
void Promise.resolve(proxyUnread()).then(() => {
  usePlayerStore.subscribe(followPlayer);
  followPlayer(usePlayerStore.getState(), usePlayerStore.getInitialState());
});

/** Combine playback rate and (manual) pitch into a single Rust-side speed value.
 *  Rust uses rodio's `set_speed` which couples tempo+pitch — so manual pitch is
 *  applied as a multiplier on top of the user's rate.
 */
function getEffectivePlaybackRate(): number {
  const { playbackRate, pitchControlMode, pitchSemitones } = usePlayerStore.getState();
  if (pitchControlMode === 'manual' && Math.abs(pitchSemitones) > 0.001) {
    return playbackRate * 2 ** (pitchSemitones / 12);
  }
  return playbackRate;
}

/* ── EQ settings subscriber ──────────────────────────────────── */

useSettingsStore.subscribe((state, prev) => {
  if (state.eqEnabled !== prev.eqEnabled || state.eqGains !== prev.eqGains) {
    invoke('audio_set_eq', { enabled: state.eqEnabled, gains: state.eqGains }).catch(console.error);
  }

  if (state.normalizeVolume !== prev.normalizeVolume) {
    invoke('audio_set_normalization', { enabled: state.normalizeVolume }).catch(console.error);
    if (usePlayerStore.getState().currentTrack) {
      void reloadCurrentTrack();
    }
  }
});

/* ── Native Media Controls (souvlaki: MPRIS/SMTC) ───────────── */

function updateMetadata(track: Track, durationSecs?: number) {
  const coverUrl = onThisComputer(art(track.artwork_url));
  const display = getArtistDisplay(track);
  const title = getDisplayTitle(track);
  invoke('audio_set_metadata', {
    title,
    artist: display.primary,
    coverUrl: coverUrl || null,
    durationSecs: durationSecs ?? track.duration / 1000,
  }).catch(console.error);
}

onProxyChange(() => {
  const { currentTrack } = usePlayerStore.getState();
  if (currentTrack) updateMetadata(currentTrack);
});

function updatePlaybackState(playing: boolean) {
  invoke('audio_set_playback_state', { playing }).catch(console.error);
}

function updateMediaPosition() {
  const pos = getCurrentTime();
  if (pos > 0) {
    invoke('audio_set_media_position', { position: pos }).catch(console.error);
  }
}

// Listen for media control events from souvlaki (MPRIS/SMTC)
tauriListen<void>('media:play', () => usePlayerStore.getState().resume());
tauriListen<void>('media:pause', () => usePlayerStore.getState().pause());
tauriListen<void>('media:toggle', () => usePlayerStore.getState().togglePlay());
tauriListen<void>('media:next', () => usePlayerStore.getState().next());
tauriListen<void>('media:prev', () => handlePrev());
tauriListen<number>('media:seek', (e) => seek(e.payload));
tauriListen<number>('media:seek-relative', (e) => {
  const offset = e.payload;
  if (offset > 0) {
    seek(Math.min(getCurrentTime() + offset, getDuration()));
  } else {
    seek(Math.max(getCurrentTime() + offset, 0));
  }
});

/* ── HMR cleanup — prevents duplicate listeners on hot reload ── */
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    for (const unlisten of tauriUnlisteners) unlisten();
    tauriUnlisteners.length = 0;
    if (seekPositionTimer !== null) {
      clearTimeout(seekPositionTimer);
      seekPositionTimer = null;
    }
  });
}

/* ── Autoplay ────────────────────────────────────────────────── */

/** One search at a time, however many wait for it. */
let filling: Promise<boolean> | null = null;

/** Adds tracks to go on with after the last one of the queue; false when none were found. */
function fillQueue(lastTrack: Track): Promise<boolean> {
  filling ??= addRelated(lastTrack)
    .catch((e) => {
      console.error('Autoplay related failed:', e);
      return false;
    })
    .finally(() => {
      filling = null;
    });
  return filling;
}

async function autoplayRelated(lastTrack: Track) {
  const found = await fillQueue(lastTrack);
  const { currentTrack, isPlaying, next, pause } = usePlayerStore.getState();
  // Paused, or something else was chosen while the search went on.
  if (!isPlaying || hasTrack || currentTrack?.urn !== lastTrack.urn) return;
  if (found) next();
  else pause();
}

async function addRelated(lastTrack: Track): Promise<boolean> {
  const { queue, queueIndex } = usePlayerStore.getState();
  const existingUrns = new Set(queue.map((t) => t.urn));
  const hideVariants = useSettingsStore.getState().soundwaveHideVariants;
  const blocked = useLibraryLocalStore.getState().blockedArtists;
  // Related tracks of the last one; if they're all filtered out or already played,
  // try the few before it — the music shouldn't just stop.
  const seeds = [lastTrack, ...queue.slice(Math.max(0, queueIndex - 3), queueIndex).reverse()];
  for (const seed of seeds) {
    const res = await api<{ collection: Track[] }>(
      `/tracks/${encodeURIComponent(seed.urn)}/related?limit=30`,
      { silent: true },
    ).catch(() => ({ collection: [] as Track[] }));
    const fresh = rankWave(
      dedupeSongs(
        res.collection.filter(
          (t) =>
            !existingUrns.has(t.urn) &&
            (!hideVariants || !isVariant(t)) &&
            !isTrackBlocked(t, blocked),
        ),
      ),
      useWaveTasteStore.getState(),
    );
    if (fresh.length > 0) {
      usePlayerStore.getState().addToQueue(fresh);
      return true;
    }
  }
  return false;
}

/* ── Preloading ──────────────────────────────────────────────── */

let preloadTimer: ReturnType<typeof setTimeout> | null = null;
/** Hover this long before a track is fetched: sweeping the mouse over a list fetches nothing. */
const HOVER_INTENT_MS = 400;

function preloadEntry(track: Pick<Track, 'urn' | 'duration'>) {
  return {
    urn: track.urn,
    urls: streamFallbackUrls(track.urn),
    storageUrls: buildStorageUrls(track.urn),
    sessionId: getSessionId(),
    best: useSettingsStore.getState().highQualityStreaming,
    durationMs: Math.round(track.duration) || null,
  };
}

/** Starts fetching a hovered track so a click plays at once; `cancelPreload` on mouse leave. */
export function preloadTrack(urn: string) {
  if (!urn || urn === currentUrn || useAppStatusStore.getState().offlineBypass) return;
  if (preloadTimer) clearTimeout(preloadTimer);
  preloadTimer = setTimeout(() => {
    preloadTimer = null;
    if (urn === currentUrn) return;
    invoke('track_preload', { entries: [preloadEntry({ urn, duration: 0 })] }).catch(console.error);
  }, HOVER_INTENT_MS);
}

export function cancelPreload() {
  if (preloadTimer) clearTimeout(preloadTimer);
  preloadTimer = null;
}

export function preloadQueue() {
  if (useAppStatusStore.getState().offlineBypass) return;
  const { queue, queueIndex } = usePlayerStore.getState();
  const upcomingTracks: Track[] = [];

  for (let i = 1; i <= 2; i++) {
    const idx = queueIndex + i;
    if (idx < queue.length) {
      const track = queue[idx];
      if (!track?.urn || track.urn === currentUrn) continue;
      upcomingTracks.push(track);
    }
  }

  if (upcomingTracks.length > 0) {
    // Asked again when they play, and then the answer is here.
    for (const track of upcomingTracks) void findMissingArtwork(track);
    invoke('track_preload', { entries: upcomingTracks.map(preloadEntry) })
      .then(() => {
        // Refresh reactive cache badge set after preloading upcoming queue entries.
        void import('./cache')
          .then(({ listCachedUrns }) => listCachedUrns())
          .then((list) => useCachedUrnsStore.getState().markManyCached(list))
          .catch(() => {});
      })
      .catch(console.error);
    // Fetch lyrics for upcoming tracks in background (low concurrency — audio has priority)
    void import('./lyrics-fetch').then(({ cacheLyricsForTracks }) =>
      cacheLyricsForTracks(upcomingTracks, 2),
    );
  }
}

usePlayerStore.subscribe((state, prev) => {
  if (
    hasTrack &&
    state.currentTrack?.urn === prev.currentTrack?.urn &&
    (state.queueIndex !== prev.queueIndex || state.queue !== prev.queue)
  ) {
    preloadQueue();
  }
});
