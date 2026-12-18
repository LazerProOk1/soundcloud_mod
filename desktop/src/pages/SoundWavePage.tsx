/**
 * The Home listening stage. Recommendation state is separate from whichever
 * track is already playing elsewhere in the client.
 */

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useShallow } from 'zustand/shallow';
import { useClusterWave } from '../components/music/cluster';
import { LikeButton } from '../components/music/LikeButton';
import { LiveSpectrumCanvas } from '../components/music/LiveSpectrumCanvas';
import { useInfiniteWave } from '../components/music/soundwave/use-infinite-wave';
import { VibeTuner } from '../components/music/soundwave/vibe-tuner';
import { WaveTuneDialog } from '../components/music/soundwave/wave-tune-dialog';
import { rgbToCss, useArtworkColor } from '../hooks/useArtworkColor';
import { api } from '../lib/api';
import { handlePrev } from '../lib/audio';
import { toggleDislike } from '../lib/dislikes';
import { recordEvent } from '../lib/events';
import { art, dur } from '../lib/formatters';
import {
  ALL_LIKES_PAGE_SIZE,
  useLikedTracks,
  useRecommendedTracks,
  useRelatedPool,
} from '../lib/hooks';
import {
  AudioLines,
  Loader2,
  MessageCircle,
  MicVocal,
  Pause,
  Play,
  RefreshCw,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from '../lib/icons';
import { isUrnLiked } from '../lib/likes';
import { matchOnSoundCloud } from '../lib/link-import';
import { getSessionRevision } from '../lib/live-session';
import {
  getArtistDisplay,
  getDisplayTitle,
  useArtistDisplay,
  useDisplayTitle,
} from '../lib/track-display';
import { matchesLanguages } from '../lib/track-language';
import { dedupeSongs, isVariant } from '../lib/track-variants';
import { mixIn, rankWave } from '../lib/wave-rank';
import { tuneWaveTracks } from '../lib/wave-vibes';
import { useAuthStore } from '../stores/auth';
import { useLyricsStore } from '../stores/lyrics';
import { type Track, usePlayerStore } from '../stores/player';
import { useSettingsStore } from '../stores/settings';
import { useWaveTasteStore } from '../stores/wave-taste';

/* ── Module-level wave session tracker ────────────────────────────
 * Persists across SoundWavePage unmount/remount (navigation away and back).
 * Tracks every URN ever queued by the wave so isWaveTrack stays correct
 * even after infinite-wave refill adds tracks not in the initial cluster.
 * Cleared when the user starts playing from a non-wave source.            */
const _waveUrns = new Set<string>();
/** Fewer plays than this reads as a no-name upload in the wave. */
const MIN_WAVE_PLAYS = 10_000;

/** A track worth putting in the wave: played enough, or liked. */
function isQuality(tr: Track): boolean {
  return isUrnLiked(tr.urn) || (tr.playback_count ?? MIN_WAVE_PLAYS) >= MIN_WAVE_PLAYS;
}

/**
 * Quality is a preference, never a reason for an empty wave: with enough good tracks only they
 * stay; otherwise the good ones lead and the rest follow.
 */
function preferQuality(list: Track[]): Track[] {
  const good = list.filter(isQuality);
  if (good.length >= Math.min(10, Math.ceil(list.length / 2))) return good;
  return [...good, ...list.filter((tr) => !isQuality(tr))];
}

const NO_TRACKS: Track[] = [];
const WAVE_START_TIMEOUT_MS = 8_000;
type StartIntent = {
  trackUrn: string | undefined;
  playing: boolean;
  filterKey: string;
  session: number;
  expires: number;
  timer: ReturnType<typeof setTimeout>;
};
function _registerWave(urns: string[]) {
  for (const u of urns) _waveUrns.add(u);
}

/* Listening memory, on any page: a wave track that really played for HEARD_AFTER_SECS rests
   for days (see wave-rank). Time is counted only while playing, so a paused track isn't
   "heard". Skips and finished tracks are recorded by the audio engine (lib/audio.ts). */
const HEARD_AFTER_SECS = 3;
let listening: { track: Track; ms: number; since: number | null; heard: boolean } | null = null;
let heardTimer: ReturnType<typeof setTimeout> | null = null;

function pauseClock() {
  if (heardTimer) clearTimeout(heardTimer);
  heardTimer = null;
  if (listening?.since != null) {
    listening.ms += Date.now() - listening.since;
    listening.since = null;
  }
}

function startClock() {
  const l = listening;
  if (!l || l.since != null) return;
  l.since = Date.now();
  if (l.heard) return;
  heardTimer = setTimeout(
    () => {
      if (listening !== l) return;
      l.heard = true;
      useWaveTasteStore.getState().played(l.track);
    },
    Math.max(0, HEARD_AFTER_SECS * 1000 - l.ms),
  );
}

usePlayerStore.subscribe((s, prev) => {
  const changed = s.currentTrack?.urn !== prev.currentTrack?.urn;
  if (changed || s.isPlaying !== prev.isPlaying) pauseClock();
  if (changed) {
    listening = null;
    if (s.currentTrack && _waveUrns.has(s.currentTrack.urn)) {
      listening = { track: s.currentTrack, ms: 0, since: null, heard: false };
    }
  }
  if (s.isPlaying) startClock();
});

/** Small string hash for a stable pseudo-random order. */
function hashKey(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/* ── SoundWavePage ────────────────────────────────────────────────── */
export function SoundWavePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const startPending = useRef<StartIntent | null>(null);
  const [startStatus, setStartStatus] = useState<'idle' | 'pending' | 'timeout'>('idle');
  const selectedLanguages = useSettingsStore((s) => s.soundwaveLanguages);
  const setSelectedLanguages = useSettingsStore((s) => s.setSoundwaveLanguages);
  const hideLiked = useSettingsStore((s) => s.soundwaveHideLiked);
  const setHideLiked = useSettingsStore((s) => s.setSoundwaveHideLiked);
  const hideVariants = useSettingsStore((s) => s.soundwaveHideVariants);
  const useYtm = useSettingsStore((s) => s.soundwaveYtm);
  const setHideVariants = useSettingsStore((s) => s.setSoundwaveHideVariants);
  const waveVibe = useSettingsStore((s) => s.soundwaveVibe);
  const setWaveVibe = useSettingsStore((s) => s.setSoundwaveVibe);
  const waveMode = useSettingsStore((s) => s.soundwaveMode);
  const setWaveMode = useSettingsStore((s) => s.setSoundwaveMode);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const currentUrn = currentTrack?.urn;
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isBuffering = usePlayerStore((s) => s.isBuffering);
  const queue = usePlayerStore((s) => s.queue);
  const openLyricsPanel = useLyricsStore((s) => s.openPanel);
  const playerNext = usePlayerStore((s) => s.next);
  const queryClient = useQueryClient();
  const [tuneOpen, setTuneOpen] = useState(false);
  const allTracksRef = useRef<Track[]>([]);

  const [refreshSeed, setRefreshSeed] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const stableLanguages = useMemo(() => [...selectedLanguages].sort(), [selectedLanguages]);
  const langKey = stableLanguages.join(',') || 'all';

  const url = useMemo(() => {
    if (!isAuthenticated) return null;
    const qs = new URLSearchParams();
    if (stableLanguages.length > 0) qs.set('languages', stableLanguages.join(','));
    if (refreshSeed > 0) qs.set('seed', String(refreshSeed));
    return `/recommendations?${qs}`;
  }, [isAuthenticated, stableLanguages, refreshSeed]);

  const { data, isLoading, isFetching } = useClusterWave({
    queryKey: ['cluster-wave', 'sw-page', langKey, refreshSeed],
    url,
    enabled: isAuthenticated,
    staleMs: refreshSeed === 0 ? 30_000 : 0,
  });

  const rawAllTracks = useMemo(() => data?.allTracks ?? [], [data]);
  const rawClusters = useMemo(() => data?.clusters ?? [], [data]);

  /* Fallback: liked → related pool */
  const likedQuery = useLikedTracks(60);
  // Radio seeds come from the whole library, not only the latest likes.
  const { tracks: allLiked, isFetching: allLikedFetching } = useLikedTracks(
    ALL_LIKES_PAGE_SIZE,
    true,
  );
  const { data: relatedPool, isFetching: relatedFetching } = useRelatedPool(likedQuery.tracks);
  const localRecs = useRecommendedTracks(relatedPool, 40);

  const backendWorking = rawClusters.length > 0 || rawAllTracks.length > 0;
  // One filter for the initial pool and for tracks the infinite wave appends later.
  // Language is checked client-side: the backend mostly ignores `languages`.
  const waveFilter = useCallback(
    (tr: Track) =>
      (!hideLiked || (!tr.user_favorite && !isUrnLiked(tr.urn))) &&
      (!hideVariants || !isVariant(tr)) &&
      matchesLanguages(tr, stableLanguages),
    [hideLiked, hideVariants, stableLanguages],
  );

  /* Taste: skips, finished tracks, "Not this", "More like this" (persisted). */
  const taste = useWaveTasteStore(
    useShallow((s) => ({
      artists: s.artists,
      banned: s.banned,
      recent: s.recent,
      heard: s.heard,
      skippedSongs: s.skippedSongs,
    })),
  );
  const seeds = useWaveTasteStore((s) => s.seeds);
  // "More like this": related tracks of the latest seeds lead the wave.
  const seedKey = seeds
    .slice(0, 3)
    .map((s) => s.urn)
    .join(',');
  const { data: seedRelated = [], isFetching: seedFetching } = useQuery({
    queryKey: ['wave-seeds', seedKey],
    enabled: isAuthenticated && seedKey.length > 0,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const lists = await Promise.all(
        seeds.slice(0, 3).map((s) => {
          const id = s.urn.split(':').pop() ?? s.urn;
          return api<{ collection?: Track[] }>(
            `/tracks/${encodeURIComponent(id)}/related?limit=20`,
            { silent: true },
          )
            .then((r) => r.collection ?? [])
            .catch(() => [] as Track[]);
        }),
      );
      return lists.flat();
    },
  });

  /* "New" like Justify: YouTube Music radio of a few of your tracks, matched on
     SoundCloud. Much closer to your taste than SoundCloud's own recommendations. */
  const ytmSeeds = useMemo(() => {
    const liked = [...allLiked]
      .map((tr) => ({ tr, k: hashKey(`${tr.urn}:ytm:${refreshSeed}`) }))
      .sort((a, b) => a.k - b.k)
      .map((x) => x.tr);
    const out: Track[] = [];
    // One "More like this" pick, the rest spread over all likes: a single recent track
    // must not steer the whole wave.
    for (const tr of [...seeds.slice(0, 1), ...liked]) {
      if (out.length >= 5) break;
      if (!out.some((o) => o.urn === tr.urn)) out.push(tr);
    }
    return out;
  }, [allLiked, seeds, refreshSeed]);
  const ytmKey = ytmSeeds.map((s) => s.urn).join(',');
  const { data: ytmData = NO_TRACKS, isFetching: ytmFetching } = useQuery({
    queryKey: ['wave-ytm', ytmKey],
    enabled: isAuthenticated && useYtm && ytmSeeds.length > 0,
    staleTime: 30 * 60_000,
    queryFn: async () => {
      const radios = await Promise.all(
        ytmSeeds.map((s) =>
          invoke<{ artist: string; title: string; durationMs: number | null }[]>('wave_ytm_radio', {
            query: `${getArtistDisplay(s).primary} ${getDisplayTitle(s)}`,
            durationMs: s.duration || null,
            limit: 20,
          }).catch(() => []),
        ),
      );
      // Round-robin over the radios, one song once.
      const seen = new Set<string>();
      const items: { artist: string; title: string; durationMs: number | null }[] = [];
      for (let i = 0; i < 20; i++) {
        for (const r of radios) {
          const it = r[i];
          if (!it) continue;
          const key = `${it.artist}|${it.title}`.toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          items.push(it);
        }
      }
      const found: Track[] = [];
      let next = 0;
      const worker = async () => {
        while (next < items.length && found.length < 30) {
          const it = items[next++];
          const tr = await matchOnSoundCloud(it);
          if (tr) found.push(tr);
        }
      };
      // Search is slow (seconds per query): 6 in parallel, stop at 30 hits.
      await Promise.all(Array.from({ length: 6 }, worker));
      return found;
    },
  });
  // Off: ignore radio picks still in the query cache too.
  const ytmTracks = useYtm ? ytmData : NO_TRACKS;

  const allTracks = useMemo(() => {
    const base = backendWorking ? rawAllTracks : localRecs;
    // Taste-driven picks lead: "more like this", then YouTube Music radio (two of them
    // for every one server recommendation).
    let pool = [...seedRelated, ...mixIn(ytmTracks, base, 2)].filter(waveFilter);
    // "Familiar" character: liked tracks woven into the stream (one after every two new ones).
    if (!hideLiked && waveMode === 'similar') {
      const liked = [...likedQuery.tracks]
        // Stable shuffle (changes only with "Update wave"), so the queue doesn't jump around.
        .map((tr) => ({ tr, k: hashKey(`${tr.urn}:${refreshSeed}`) }))
        .sort((a, b) => a.k - b.k)
        .map((x) => x.tr)
        .slice(0, 40);
      pool = mixIn(
        pool,
        liked.filter((tr) => matchesLanguages(tr, stableLanguages)),
        2,
      );
    }
    // One upload per song, vibe order, then taste on top.
    return preferQuality(rankWave(tuneWaveTracks(dedupeSongs(pool), waveVibe, waveMode), taste));
    // likedQuery.tracks only matters for the familiar mix; taste re-ranks on every change.
  }, [
    backendWorking,
    rawAllTracks,
    localRecs,
    seedRelated,
    ytmTracks,
    waveFilter,
    waveVibe,
    waveMode,
    hideLiked,
    likedQuery.tracks,
    stableLanguages,
    taste,
    refreshSeed,
  ]);

  allTracksRef.current = allTracks;

  const waveCluster = useMemo(
    () => rawClusters.find((c) => c.id === 'wave') ?? null,
    [rawClusters],
  );

  const onWaveTracksAdded = useCallback((tracks: typeof allTracks) => {
    _registerWave(tracks.map((tr) => tr.urn));
  }, []);

  const isWaveUrn = useCallback((urn: string) => _waveUrns.has(urn), []);
  const rankBatch = useCallback(
    // A refill never brings back a resting track while any fresh one is left.
    (tracks: Track[]) =>
      preferQuality(rankWave(dedupeSongs(tracks), useWaveTasteStore.getState(), 1)),
    [],
  );
  const waveFallback = useCallback(() => allTracksRef.current, []);

  useInfiniteWave({
    enabled: isAuthenticated,
    seedKind: 'user',
    initialTracks: waveCluster?.tracks ?? [],
    initialCursor: null,
    languages: stableLanguages,
    filterTrack: waveFilter,
    onTracksAdded: onWaveTracksAdded,
    ownsTrack: isWaveUrn,
    rank: rankBatch,
    fallback: waveFallback,
  });

  const isWaveTrack = currentTrack ? _waveUrns.has(currentTrack.urn) : false;

  useEffect(() => {
    if (currentTrack && !_waveUrns.has(currentTrack.urn) && _waveUrns.size > 0) {
      _waveUrns.clear();
    }
  }, [currentTrack]);

  const wavePreview = allTracks[0] ?? null;
  // An unrelated track keeps its own transport in the dock; the Wave shows a preview.
  const displayTrack = isWaveTrack ? currentTrack : wavePreview;

  /* Upcoming tracks preview (from active wave queue or initial wave pool) */
  const upNextTracks = useMemo(() => {
    const source = isWaveTrack && queue.length > 1 ? queue : allTracks;
    if (!displayTrack) return source.slice(0, 5);
    const idx = source.findIndex((tr) => tr.urn === displayTrack.urn);
    const after = idx >= 0 ? source.slice(idx + 1) : source;
    return after.slice(0, 5);
  }, [isWaveTrack, queue, allTracks, displayTrack]);

  /* Dynamic artwork colors */
  const artworkUrl = art(displayTrack?.artwork_url, 't500x500');
  const colors = useArtworkColor(artworkUrl);
  const dom = colors?.dominant;

  const artistDisplay = useArtistDisplay(displayTrack ?? ({} as Track));
  const displayTitle = useDisplayTitle(displayTrack ?? ({} as Track));
  /** "Not this": remember the dislike and move on. */
  const handleNotThis = () => {
    if (!displayTrack) return;
    void toggleDislike(queryClient, displayTrack, true);
    useWaveTasteStore.getState().notThis(displayTrack);
    playerNext();
  };
  /** "More like this": a positive signal for recommendations (doesn't touch your likes). */
  const handleMoreLikeThis = () => {
    if (!displayTrack) return;
    recordEvent('like', displayTrack.urn);
    useWaveTasteStore.getState().moreLikeThis(displayTrack);
    reshapeAfterSeed.current = true;
    toast.success(t('soundwave.moreLikeThisDone'));
  };

  const filterKey = `${stableLanguages.join(',')}|${waveVibe}|${waveMode}|${hideLiked}|${hideVariants}|${useYtm}`;
  const gatheringWave =
    isFetching ||
    seedFetching ||
    (!backendWorking && (likedQuery.isFetching || relatedFetching)) ||
    (!hideLiked && waveMode === 'similar' && likedQuery.isFetching) ||
    (useYtm && (allLikedFetching || ytmFetching));

  const clearStartIntent = useCallback((status: 'idle' | 'timeout' = 'idle') => {
    if (startPending.current) clearTimeout(startPending.current.timer);
    startPending.current = null;
    setStartStatus(status);
  }, []);

  useEffect(
    () => () => {
      if (startPending.current) clearTimeout(startPending.current.timer);
      startPending.current = null;
    },
    [],
  );

  const playWave = useCallback(() => {
    if (allTracks.length === 0) return;
    clearStartIntent();
    _waveUrns.clear();
    _registerWave(allTracks.map((tr) => tr.urn));
    usePlayerStore.getState().play(allTracks[0], allTracks);
  }, [allTracks, clearStartIntent]);

  const handleStartWave = useCallback(() => {
    if (startPending.current) {
      clearStartIntent();
      return;
    }
    if (allTracks.length > 0) {
      playWave();
      return;
    }
    if (!gatheringWave) return;
    const player = usePlayerStore.getState();
    startPending.current = {
      trackUrn: player.currentTrack?.urn,
      playing: player.isPlaying,
      filterKey,
      session: getSessionRevision(),
      expires: Date.now() + WAVE_START_TIMEOUT_MS,
      timer: setTimeout(() => clearStartIntent('timeout'), WAVE_START_TIMEOUT_MS),
    };
    setStartStatus('pending');
  }, [allTracks.length, clearStartIntent, filterKey, gatheringWave, playWave]);

  useEffect(() => {
    const intent = startPending.current;
    if (!intent) return;
    const player = usePlayerStore.getState();
    if (
      !isAuthenticated ||
      getSessionRevision() !== intent.session ||
      currentUrn !== intent.trackUrn ||
      isPlaying !== intent.playing ||
      player.currentTrack?.urn !== intent.trackUrn ||
      player.isPlaying !== intent.playing ||
      filterKey !== intent.filterKey
    ) {
      clearStartIntent();
    } else if (Date.now() >= intent.expires) {
      // Timers can be throttled while the window is hidden.
      clearStartIntent('timeout');
    } else if (allTracks.length > 0) {
      playWave();
    } else if (!gatheringWave) {
      clearStartIntent();
    }
  }, [
    allTracks.length,
    clearStartIntent,
    currentUrn,
    filterKey,
    gatheringWave,
    isAuthenticated,
    isPlaying,
    playWave,
  ]);

  // Retune the active wave, but a settings change must never undo a manual pause.
  const prevFilterKey = useRef(filterKey);
  const restartPending = useRef(false);
  useEffect(() => {
    const filterChanged = prevFilterKey.current !== filterKey;
    prevFilterKey.current = filterKey;
    if (!isWaveTrack || !isPlaying) {
      restartPending.current = false;
      return;
    }
    if (filterChanged) restartPending.current = true;
    if (!restartPending.current || allTracks.length === 0) return;
    restartPending.current = false;
    const player = usePlayerStore.getState();
    if (player.isPlaying && player.currentTrack?.urn === currentUrn) playWave();
  }, [allTracks.length, currentUrn, filterKey, isPlaying, isWaveTrack, playWave]);

  // "More like this": once the seed's related tracks arrive, the rest of the queue is rebuilt
  // around them (the current track keeps playing).
  const reshapeAfterSeed = useRef(false);
  const ytmApplied = useRef(false);
  useEffect(() => {
    if (ytmApplied.current || ytmTracks.length === 0 || !isWaveTrack) return;
    ytmApplied.current = true;
    reshapeAfterSeed.current = true;
  }, [ytmTracks, isWaveTrack]);
  useEffect(() => {
    if (!reshapeAfterSeed.current || !isWaveTrack) return;
    if (seedRelated.length === 0 && ytmTracks.length === 0) return;
    reshapeAfterSeed.current = false;
    const { currentTrack: cur } = usePlayerStore.getState();
    const { queue: q, queueIndex: qi } = usePlayerStore.getState();
    const played = new Set(q.slice(0, qi + 1).map((tr) => tr.urn));
    const upcoming = allTracks
      .filter((tr) => tr.urn !== cur?.urn && !played.has(tr.urn))
      .slice(0, 60);
    _registerWave(upcoming.map((tr) => tr.urn));
    usePlayerStore.getState().clearUpcoming();
    usePlayerStore.getState().addToQueue(upcoming);
  }, [seedRelated, ytmTracks, allTracks, isWaveTrack]);

  const handlePlayFromWave = useCallback(
    (track: Track) => {
      // Already queued after the current track: just jump there. Re-playing the whole queue
      // would reshuffle it (with shuffle on) and bring back tracks already heard.
      const { queueIndex, playFromQueue } = usePlayerStore.getState();
      const ahead = isWaveTrack
        ? queue.findIndex((tr, i) => i > queueIndex && tr.urn === track.urn)
        : -1;
      if (ahead >= 0) {
        playFromQueue(ahead);
        return;
      }
      const source = isWaveTrack && queue.length > 0 ? queue : allTracks;
      const list = source.some((tr) => tr.urn === track.urn) ? source : [track, ...source];
      _waveUrns.clear();
      _registerWave(list.map((tr) => tr.urn));
      usePlayerStore.getState().play(track, list);
    },
    [isWaveTrack, queue, allTracks],
  );

  // The big button controls whatever is playing (shown in the centre); with nothing
  // playing it starts the wave.
  const handlePlayPause = useCallback(() => {
    const player = usePlayerStore.getState();
    if (player.currentTrack && _waveUrns.has(player.currentTrack.urn)) player.togglePlay();
    else handleStartWave();
  }, [handleStartWave]);

  const handleRefresh = useCallback(() => {
    clearStartIntent();
    setIsRefreshing(true);
    setRefreshSeed((s) => s + 1);
    setTimeout(() => setIsRefreshing(false), 700);
  }, [clearStartIntent]);

  const artistTarget = displayTrack?.enrichment?.primary_artist?.id
    ? `/artist/${encodeURIComponent(displayTrack.enrichment.primary_artist.id)}`
    : displayTrack?.user?.urn
      ? `/user/${encodeURIComponent(displayTrack.user.urn)}`
      : null;

  if (!isAuthenticated) return null;

  const spinning = isRefreshing || isFetching || isLoading;
  const playingHere = isPlaying && isWaveTrack;
  const startQueued = startStatus === 'pending';
  const canStart = startQueued || gatheringWave || allTracks.length > 0;
  const startLabel = t(startQueued ? 'soundwave.cancelStart' : 'soundwave.startWave');

  const status = playingHere
    ? 'live'
    : isWaveTrack
      ? 'paused'
      : displayTrack
        ? 'ready'
        : gatheringWave
          ? 'loading'
          : 'empty';

  return (
    <section
      className="studio-page studio-wave"
      aria-labelledby="wave-title"
      data-wave-state={status}
    >
      <header className="studio-page-heading">
        <div>
          <h1 id="wave-title">{t('soundwave.myWave')}</h1>
          <p>{t('soundwave.tagline')}</p>
        </div>
        <div className="studio-actions">
          <button type="button" className="studio-control" onClick={() => setTuneOpen(true)}>
            <SlidersHorizontal size={16} aria-hidden="true" />
            {t('waveTune.open')}
          </button>
          <button
            type="button"
            className="studio-control"
            onClick={handleRefresh}
            disabled={spinning}
          >
            <RefreshCw size={16} aria-hidden="true" className={spinning ? 'animate-spin' : ''} />
            {t('soundwave.updateWave')}
          </button>
        </div>
      </header>

      <div className="studio-wave-filters">
        <VibeTuner
          vibe={waveVibe}
          mode={waveMode}
          onVibeChange={setWaveVibe}
          onModeChange={setWaveMode}
        />
      </div>

      <div
        className="studio-wave-stage"
        style={{ '--wave-paper': dom ? rgbToCss(dom, 0.19) : 'transparent' } as CSSProperties}
      >
        <div className="studio-wave-sheet" aria-hidden="true">
          <svg viewBox="0 0 640 160" preserveAspectRatio="none">
            <path d="M0 94H640 M0 110H640 M0 126H640" className="sheet-rule" />
            <path d="M0 110 C80 110 86 83 152 83 S243 129 309 129 S378 51 441 51 S514 110 640 110" />
            <path d="M0 113 C95 113 101 95 160 95 S244 116 312 116 S394 69 456 69 S538 113 640 113" />
          </svg>
        </div>
        <div className="studio-wave-copy">
          {displayTrack ? (
            <div className="studio-wave-details">
              {isWaveTrack ? (
                <span className="studio-wave-status">
                  <i aria-hidden="true" />
                  {t(playingHere ? 'soundwave.statusLive' : 'soundwave.studioPaused')}
                </span>
              ) : (
                <span className="studio-wave-status">{t('soundwave.studioPreview')}</span>
              )}
              <h2>
                <button
                  type="button"
                  onClick={() => navigate(`/track/${encodeURIComponent(displayTrack.urn)}`)}
                >
                  {displayTitle}
                </button>
              </h2>
              <div className="studio-wave-credit">
                {artistTarget ? (
                  <button type="button" onClick={() => navigate(artistTarget)}>
                    {artistDisplay.primary}
                  </button>
                ) : (
                  <span>{artistDisplay.primary}</span>
                )}
                {displayTrack.duration > 0 && <time>{dur(displayTrack.duration)}</time>}
              </div>
              <p className="studio-wave-reason">
                <Sparkles size={14} aria-hidden="true" />
                {t(
                  isUrnLiked(displayTrack.urn) || displayTrack.user_favorite
                    ? 'waveTune.reasonLiked'
                    : 'waveTune.reasonNew',
                )}
              </p>
            </div>
          ) : (
            <div className="studio-wave-details">
              <h2>{t(gatheringWave ? 'soundwave.studioPreparing' : 'soundwave.studioEmpty')}</h2>
              <p className="studio-wave-explanation">
                {t(gatheringWave ? 'soundwave.studioPreparingHint' : 'soundwave.studioEmptyHint')}
              </p>
            </div>
          )}

          <div className="studio-wave-controls">
            {status === 'empty' && (
              <button
                type="button"
                className="studio-control studio-cta"
                onClick={() => navigate('/search')}
              >
                {t('soundwave.studioFindTrack')}
              </button>
            )}
            {isWaveTrack && (
              <button
                type="button"
                className="studio-control studio-square"
                onClick={handlePrev}
                aria-label={t('kb.prevTrack')}
                title={t('kb.prevTrack')}
              >
                <SkipBack size={18} fill="currentColor" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={handlePlayPause}
              disabled={!isWaveTrack && !canStart}
              aria-label={isWaveTrack ? t('kb.playPause') : startLabel}
              className={status === 'empty' ? 'studio-control' : 'studio-control studio-cta'}
            >
              {(isBuffering && isWaveTrack) || startQueued ? (
                <Loader2 size={17} className="animate-spin" aria-hidden="true" />
              ) : playingHere ? (
                <Pause size={17} fill="currentColor" aria-hidden="true" />
              ) : (
                <Play size={17} fill="currentColor" aria-hidden="true" />
              )}
              {isWaveTrack ? t(playingHere ? 'track.pause' : 'track.play') : startLabel}
            </button>
            {isWaveTrack && (
              <button
                type="button"
                className="studio-control studio-square"
                onClick={playerNext}
                aria-label={t('kb.nextTrack')}
                title={t('kb.nextTrack')}
              >
                <SkipForward size={18} fill="currentColor" aria-hidden="true" />
              </button>
            )}
          </div>
          <p role="status" className="studio-wave-feedback">
            {startQueued
              ? t('soundwave.preparingStart')
              : startStatus === 'timeout'
                ? t('soundwave.startTimedOut')
                : ''}
          </p>
        </div>

        <div className="studio-wave-art">
          {artworkUrl ? (
            <img key={artworkUrl} src={artworkUrl} alt="" decoding="async" />
          ) : (
            <div className="studio-wave-art-placeholder" aria-hidden="true">
              <AudioLines strokeWidth={1.3} />
            </div>
          )}
        </div>

        {currentTrack && isWaveTrack && (
          <div className="studio-wave-tools">
            <div className="studio-wave-spectrum" aria-hidden="true">
              {playingHere && <LiveSpectrumCanvas active bars={56} height={18} variant="dots" />}
            </div>
            <div className="studio-actions">
              <button type="button" className="studio-control" onClick={handleNotThis}>
                <ThumbsDown size={16} aria-hidden="true" /> {t('soundwave.notThis')}
              </button>
              <button type="button" className="studio-control" onClick={handleMoreLikeThis}>
                <ThumbsUp size={16} aria-hidden="true" /> {t('soundwave.moreLikeThis')}
              </button>
              <button
                type="button"
                onClick={() => openLyricsPanel({ tab: 'lyrics', rightPanelOpen: true })}
                aria-label={t('kb.lyrics')}
                title={t('kb.lyrics')}
                className="studio-control studio-square"
              >
                <MicVocal size={17} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => openLyricsPanel({ tab: 'comments', rightPanelOpen: true })}
                aria-label={t('track.comments')}
                title={t('track.comments')}
                className="studio-control studio-square"
              >
                <MessageCircle size={17} aria-hidden="true" />
              </button>
              <LikeButton
                key={currentTrack.urn}
                track={currentTrack}
                variant="always"
                size={18}
                className="studio-control studio-square"
              />
            </div>
          </div>
        )}
      </div>

      {upNextTracks.length > 0 && (
        <section className="studio-wave-next" aria-labelledby="wave-next-title">
          <h2 id="wave-next-title">{t('soundwave.next')}</h2>
          <ol>
            {upNextTracks.slice(0, 3).map((tr, index) => {
              const thumb = art(tr.artwork_url, 't67x67');
              return (
                <li key={`${tr.urn}-${index}`}>
                  <button type="button" onClick={() => handlePlayFromWave(tr)}>
                    <span className="studio-wave-thumb" aria-hidden="true">
                      {thumb ? (
                        <img src={thumb} alt="" decoding="async" loading="lazy" />
                      ) : (
                        <AudioLines size={17} />
                      )}
                    </span>
                    <span className="studio-wave-next-credit">
                      <strong>{getDisplayTitle(tr)}</strong>
                      <span>{getArtistDisplay(tr).primary}</span>
                    </span>
                    {tr.duration > 0 && <time>{dur(tr.duration)}</time>}
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      )}
      <WaveTuneDialog
        open={tuneOpen}
        onOpenChange={setTuneOpen}
        mode={waveMode}
        hideLiked={hideLiked}
        hideVariants={hideVariants}
        onHideVariantsChange={setHideVariants}
        vibe={waveVibe}
        languages={selectedLanguages}
        onModeChange={setWaveMode}
        onHideLikedChange={setHideLiked}
        onVibeChange={setWaveVibe}
        onLanguagesChange={setSelectedLanguages}
        onListen={() => {
          if (!isWaveTrack || !isPlaying) handleStartWave();
        }}
      />
    </section>
  );
}
