/**
 * My Wave: the queue as a row of covers on the ribbon that runs through the whole window
 * (components/DynamicBackground), the title with the line being sung, the answers to the wave and the
 * tuning dialog (languages, hide-liked).
 */

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useShallow } from 'zustand/shallow';
import { useClusterWave } from '../components/music/cluster';
import { LikeButton } from '../components/music/LikeButton';
import { CoverDeck } from '../components/music/soundwave/cover-deck';
import { LyricNow } from '../components/music/soundwave/lyric-now';
import { useInfiniteWave } from '../components/music/soundwave/use-infinite-wave';
import { VibeTuner } from '../components/music/soundwave/vibe-tuner';
import { useWaveStage } from '../components/music/soundwave/wave-stage';
import { WaveTuneDialog } from '../components/music/soundwave/wave-tune-dialog';
import { Button } from '../components/ui/Button';
import { IceIcon } from '../components/ui/IceIcon';
import { Segmented } from '../components/ui/Segmented';
import { api } from '../lib/api';
import { isTrackBlocked } from '../lib/blocked-artists';
import { toggleDislike } from '../lib/dislikes';
import { recordEvent } from '../lib/events';
import { dur } from '../lib/formatters';
import { useLikedTracks, useRecommendedTracks, useRelatedPool } from '../lib/hooks';
import {
  MessageCircle,
  MicVocal,
  RefreshCw,
  SlidersHorizontal,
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
import { findRadio, mergeRadios, type RadioSong } from '../lib/wave-radio';
import { mixIn, rankWave } from '../lib/wave-rank';
import { tuneWaveTracks } from '../lib/wave-vibes';
import { useAuthStore } from '../stores/auth';
import { useLibraryLocalStore } from '../stores/library-local';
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
/** How soon a search that a busy server cut short goes on. */
const RADIO_AGAIN_MS = 20_000;
const WAVE_START_TIMEOUT_MS = 8_000;
type StartIntent = {
  trackUrn: string | undefined;
  playing: boolean;
  filterKey: string;
  address: string;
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
  const userUrn = useAuthStore((s) => s.ownerUrn);
  const startPending = useRef<StartIntent | null>(null);
  const [startStatus, setStartStatus] = useState<'idle' | 'pending' | 'timeout'>('idle');
  const selectedLanguages = useSettingsStore((s) => s.soundwaveLanguages);
  const hideLiked = useSettingsStore((s) => s.soundwaveHideLiked);
  const hideVariants = useSettingsStore((s) => s.soundwaveHideVariants);
  const useYtm = useSettingsStore((s) => s.soundwaveYtm);
  const waveVibe = useSettingsStore((s) => s.soundwaveVibe);
  const setWaveVibe = useSettingsStore((s) => s.setSoundwaveVibe);
  const waveMode = useSettingsStore((s) => s.soundwaveMode);
  const setWaveMode = useSettingsStore((s) => s.setSoundwaveMode);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const currentUrn = currentTrack?.urn;
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isBuffering = usePlayerStore((s) => s.isBuffering);
  const queue = usePlayerStore((s) => s.queue);
  const queueIndex = usePlayerStore((s) => s.queueIndex);
  const openLyricsPanel = useLyricsStore((s) => s.openPanel);
  const playerNext = usePlayerStore((s) => s.next);
  const queryClient = useQueryClient();
  const [tuneOpen, setTuneOpen] = useState(false);
  const [stage, setStage] = useState<HTMLElement | null>(null);
  const [header, setHeader] = useState<HTMLElement | null>(null);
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
    // "Update the wave" asks for another one: the last must not come back meanwhile.
    keepAs: refreshSeed === 0 && userUrn ? `user:${userUrn}:${langKey}` : undefined,
  });

  const rawAllTracks = useMemo(() => data?.allTracks ?? [], [data]);
  const rawClusters = useMemo(() => data?.clusters ?? [], [data]);

  /* Fallback: liked → related pool */
  const likes = useLikedTracks();
  const latestLikes = useMemo(() => likes.tracks.slice(0, 60), [likes.tracks]);
  // Start one radio batch from page one, then refine once when the full library arrives.
  // A new seed key for each intermediate page also starts new native requests.
  const radioLikes = !useYtm
    ? NO_TRACKS
    : likes.full
      ? likes.tracks
      : (likes.data?.pages[0]?.collection ?? NO_TRACKS);
  const { data: relatedPool, isFetching: relatedFetching } = useRelatedPool(latestLikes);
  const localRecs = useRecommendedTracks(relatedPool, 40);

  const backendWorking = rawClusters.length > 0 || rawAllTracks.length > 0;
  const blocked = useLibraryLocalStore((s) => s.blockedArtists);
  // One filter for the initial pool and for tracks the infinite wave appends later.
  // Language is checked client-side: the backend mostly ignores `languages`.
  const waveFilter = useCallback(
    (tr: Track) =>
      (!hideLiked || (!tr.user_favorite && !isUrnLiked(tr.urn))) &&
      (!hideVariants || !isVariant(tr)) &&
      !isTrackBlocked(tr, blocked) &&
      matchesLanguages(tr, stableLanguages),
    [hideLiked, hideVariants, blocked, stableLanguages],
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
    const liked = [...radioLikes]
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
  }, [radioLikes, seeds, refreshSeed]);
  const ytmKey = ytmSeeds.map((s) => s.urn).join(',');
  const { data: radio, isLoading: radioLoading } = useQuery({
    queryKey: ['wave-ytm-radio', ytmKey],
    enabled: isAuthenticated && useYtm && ytmSeeds.length > 0,
    staleTime: 30 * 60_000,
    queryFn: async () => ({
      songs: mergeRadios(
        await Promise.all(
          ytmSeeds.map((s) =>
            invoke<RadioSong[]>('wave_ytm_radio', {
              query: `${getArtistDisplay(s).primary} ${getDisplayTitle(s)}`,
              durationMs: s.duration || null,
              limit: 20,
            }).catch(() => []),
          ),
        ),
      ),
      /** What each song turned out to be here; it outlives a search that a busy server cut short. */
      known: new Map<string, Track | null>(),
    }),
    structuralSharing: false,
  });
  const { data: ytmData, isLoading: ytmMatching } = useQuery({
    queryKey: ['wave-ytm', ytmKey],
    enabled: isAuthenticated && useYtm && !!radio && !likes.busy,
    staleTime: 30 * 60_000,
    queryFn: () => findRadio(radio?.songs ?? [], radio?.known ?? new Map(), matchOnSoundCloud),
    refetchInterval: ({ state }) => (state.data?.whole === false ? RADIO_AGAIN_MS : false),
  });
  const ytmFetching = radioLoading || ytmMatching;
  // Off: ignore radio picks still in the query cache too.
  const ytmTracks = (useYtm && ytmData?.found) || NO_TRACKS;

  const allTracks = useMemo(() => {
    const base = backendWorking ? rawAllTracks : localRecs;
    // Taste-driven picks lead: "more like this", then YouTube Music radio (two of them
    // for every one server recommendation).
    let pool = [...seedRelated, ...mixIn(ytmTracks, base, 2)].filter(waveFilter);
    // "Familiar" character: liked tracks woven into the stream (one after every two new ones).
    if (!hideLiked && waveMode === 'similar') {
      const liked = [...latestLikes]
        // Stable shuffle (changes only with "Update wave"), so the queue doesn't jump around.
        .map((tr) => ({ tr, k: hashKey(`${tr.urn}:${refreshSeed}`) }))
        .sort((a, b) => a.k - b.k)
        .map((x) => x.tr)
        .slice(0, 40);
      pool = mixIn(
        pool,
        liked.filter((tr) => matchesLanguages(tr, stableLanguages) && !isTrackBlocked(tr, blocked)),
        2,
      );
    }
    // One upload per song, vibe order, then taste on top.
    return preferQuality(rankWave(tuneWaveTracks(dedupeSongs(pool), waveVibe, waveMode), taste));
    // latestLikes only matters for the familiar mix; taste re-ranks on every change.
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
    latestLikes,
    stableLanguages,
    blocked,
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
  // Show what is actually playing; the wave preview only when nothing plays.
  const displayTrack = currentTrack ?? wavePreview ?? null;

  // The covers to turn through: the queue around the playing track, or the wave that waits.
  const deck = currentTrack ? queue : allTracks;
  const deckIndex = currentTrack
    ? Math.max(
        0,
        queue[queueIndex]?.urn === currentTrack.urn
          ? queueIndex
          : queue.findIndex((tr) => tr.urn === currentTrack.urn),
      )
    : 0;
  const upNext = deck[deckIndex + 1];
  useWaveStage(stage, isPlaying && !!currentTrack, header);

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
  // A busy server may hold the likes back for minutes: the page says so instead of waiting on.
  const awaitingLikes = likes.isFetching && !likes.full && !likes.busy;
  const gatheringWave =
    // Asking again after a failure goes on in the background.
    (isFetching && !data?.failed) ||
    seedFetching ||
    (!backendWorking && ((awaitingLikes && latestLikes.length === 0) || relatedFetching)) ||
    (!hideLiked && waveMode === 'similar' && awaitingLikes && latestLikes.length === 0) ||
    (useYtm && (awaitingLikes || ytmFetching));

  // Likes that a busy server holds back are no reason to ask for more likes.
  const waveFailed = (!!data?.failed || likes.busy) && !gatheringWave;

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
      address: window.location.pathname,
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
      filterKey !== intent.filterKey ||
      // The router keeps this page mounted until the file of the next one is read.
      window.location.pathname !== intent.address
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
    // Once, with the whole pick: a queue rebuilt on every few new songs would never settle.
    if (ytmApplied.current || !ytmData?.whole || ytmTracks.length === 0 || !isWaveTrack) return;
    ytmApplied.current = true;
    reshapeAfterSeed.current = true;
  }, [ytmData, ytmTracks, isWaveTrack]);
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

  const handlePick = useCallback(
    (track: Track, index: number) => {
      // A cover of the queue: jump to it. Playing the list anew would shuffle it again and bring
      // back tracks already heard.
      if (usePlayerStore.getState().currentTrack) {
        usePlayerStore.getState().playFromQueue(index);
        return;
      }
      _waveUrns.clear();
      _registerWave(allTracks.map((tr) => tr.urn));
      usePlayerStore.getState().play(track, allTracks);
    },
    [allTracks],
  );

  // The big button controls whatever is playing (shown in the centre); with nothing
  // playing it starts the wave.
  const handlePlayPause = useCallback(() => {
    const player = usePlayerStore.getState();
    if (player.currentTrack) player.togglePlay();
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
  const playingHere = isPlaying && !!currentTrack;
  const startQueued = startStatus === 'pending';
  const canStart = startQueued || gatheringWave || allTracks.length > 0;
  const startLabel = t(startQueued ? 'soundwave.cancelStart' : 'soundwave.startWave');
  const startButton = (
    <Button
      kind="main"
      onClick={handleStartWave}
      disabled={!canStart}
      title={
        currentTrack ? t('soundwave.nowPlayingOther', { title: currentTrack.title }) : undefined
      }
      icon={
        startQueued ? (
          <IceIcon name="loader" size={18} className="animate-spin" />
        ) : (
          <IceIcon name="wave" size={19} />
        )
      }
      className="h-12 rounded-[15px] px-6 text-[15px]"
    >
      {startLabel}
    </Button>
  );

  return (
    <div
      className="relative flex w-full flex-col overflow-hidden px-8 pt-3 pb-4"
      // What is seen between the title bar and the player: the first shelf looks out from under it.
      style={{ minHeight: 'calc(100vh - 176px)' }}
    >
      <header
        ref={setHeader}
        className="relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-2"
      >
        <h1 className="flex h-12 items-center gap-3 text-[30px] font-bold leading-none tracking-[-0.035em]">
          {t('soundwave.myWave', 'My Wave')}
          {isWaveTrack && (
            <span
              role="img"
              aria-label={t('soundwave.statusLive', 'Live')}
              title={t('soundwave.statusLive', 'Live')}
              className={`h-2 w-2 rounded-full bg-accent ${playingHere ? 'wave-live' : ''}`}
            />
          )}
        </h1>
        <div className="flex min-w-0 items-center gap-1">
          <VibeTuner vibe={waveVibe} onVibeChange={setWaveVibe} />
          <div role="group" aria-label={t('soundwave.modeLabel')} className="ml-3 mr-1 shrink-0">
            <Segmented
              value={waveMode}
              options={(['similar', 'diverse'] as const).map((id) => ({
                id,
                label: t(`soundwave.modes.${id}`),
              }))}
              onChange={setWaveMode}
            />
          </div>
          <Button
            kind="quiet"
            onClick={() => setTuneOpen(true)}
            title={t('waveTune.open')}
            aria-label={t('waveTune.open')}
            icon={<SlidersHorizontal size={19} />}
          />
          <Button
            kind="quiet"
            onClick={handleRefresh}
            disabled={spinning}
            title={t('soundwave.updateWave', 'Update wave')}
            aria-label={t('soundwave.updateWave', 'Update wave')}
            icon={<RefreshCw size={18} className={spinning ? 'animate-spin' : ''} />}
          />
        </div>
      </header>

      <section className="relative z-10 my-auto flex w-full flex-col items-center py-4 [@media(max-height:700px)]:py-1">
        <div className="deck-view">
          <CoverDeck
            tracks={deck}
            index={deckIndex}
            playing={playingHere}
            waiting={(isBuffering && !!currentTrack) || (startQueued && !currentTrack)}
            disabled={!currentTrack && !canStart}
            label={currentTrack ? t('kb.playPause') : startLabel}
            onMain={handlePlayPause}
            onPick={handlePick}
            stageRef={setStage}
          />
        </div>

        <div className="mt-9 w-full max-w-[760px] text-center [@media(max-height:700px)]:mt-4">
          {displayTrack ? (
            <div key={displayTrack.urn} className="track-swap-text">
              <button
                type="button"
                onClick={() => navigate(`/track/${encodeURIComponent(displayTrack.urn)}`)}
                className="mx-auto block max-w-full truncate pb-[0.12em] text-[clamp(28px,3.4vw,46px)] font-bold leading-[1.12] tracking-[-0.042em] text-white cursor-pointer"
              >
                {displayTitle}
              </button>
              <div className="mt-1 flex items-center justify-center gap-2.5 text-[16px] text-white/70">
                <button
                  type="button"
                  onClick={artistTarget ? () => navigate(artistTarget) : undefined}
                  disabled={!artistTarget}
                  className="max-w-xl truncate font-medium enabled:hover:text-white enabled:cursor-pointer"
                >
                  {artistDisplay.primary}
                </button>
                {displayTrack.duration > 0 && (
                  <span className="shrink-0 tabular-nums text-white/62">
                    {dur(displayTrack.duration)}
                  </span>
                )}
              </div>
            </div>
          ) : isLoading ? (
            <div className="flex flex-col items-center gap-3 py-2">
              <div className="h-10 w-72 animate-pulse rounded-[12px] bg-white/10" />
              <div className="h-4 w-40 animate-pulse rounded-md bg-white/[0.07]" />
            </div>
          ) : (
            <div className="py-2">
              <p className="text-[22px] font-semibold tracking-[-0.02em]">
                {t(waveFailed ? 'soundwave.failedTitle' : 'soundwave.coldTitle')}
              </p>
              <p className="mt-1.5 text-[14px] text-white/65">
                {t(waveFailed ? 'soundwave.failedDesc' : 'soundwave.coldDesc')}
              </p>
              {waveFailed && (
                <Button onClick={handleRefresh} className="mx-auto mt-5 h-12 rounded-[15px] px-5">
                  {t('soundwave.retry')}
                </Button>
              )}
            </div>
          )}
          {currentTrack && (
            <div className="mt-4 flex justify-center">
              <LyricNow track={currentTrack} />
            </div>
          )}
        </div>

        <p
          role="status"
          className={startStatus === 'idle' ? 'sr-only' : 'mt-3 text-center text-sm text-white/70'}
        >
          {startQueued
            ? t('soundwave.preparingStart')
            : startStatus === 'timeout'
              ? t('soundwave.startTimedOut')
              : ''}
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5 [@media(max-height:700px)]:mt-3">
          {currentTrack && (
            <Button
              kind="quiet"
              onClick={() => openLyricsPanel({ tab: 'lyrics', rightPanelOpen: true })}
              title={t('kb.lyrics')}
              aria-label={t('kb.lyrics')}
              icon={<MicVocal size={20} />}
              className="h-12 w-12"
            />
          )}
          {isWaveTrack && (
            <Button
              onClick={handleNotThis}
              icon={<ThumbsDown size={18} />}
              className="h-12 rounded-[15px] px-5 text-[15px]"
            >
              {t('soundwave.notThis')}
            </Button>
          )}
          {currentTrack && (
            <LikeButton
              key={currentTrack.urn}
              track={currentTrack}
              variant="always"
              size={24}
              className="h-12 w-12"
            />
          )}
          {isWaveTrack && (
            <Button
              onClick={handleMoreLikeThis}
              icon={<ThumbsUp size={18} />}
              className="h-12 rounded-[15px] px-5 text-[15px]"
            >
              {t('soundwave.moreLikeThis')}
            </Button>
          )}
          {!isWaveTrack && !(waveFailed && !displayTrack) && startButton}
          {currentTrack && (
            <Button
              kind="quiet"
              onClick={() => openLyricsPanel({ tab: 'comments', rightPanelOpen: true })}
              title={t('track.comments')}
              aria-label={t('track.comments')}
              icon={<MessageCircle size={20} />}
              className="h-12 w-12"
            />
          )}
        </div>

        {/* The cover on the right by name: a picture alone does not say what comes. */}
        {currentTrack && upNext && (
          <button
            key={upNext.urn}
            type="button"
            onClick={() => handlePick(upNext, deckIndex + 1)}
            className="track-swap-text mt-4 flex h-8 max-w-[min(92%,560px)] items-center gap-2 text-[14px] text-white/62 hover:text-white cursor-pointer"
          >
            <span className="shrink-0">{t('soundwave.next')}</span>
            <span className="truncate font-medium text-white/85">{upNext.title}</span>
          </button>
        )}
      </section>
      <WaveTuneDialog
        open={tuneOpen}
        onOpenChange={setTuneOpen}
        onListen={() => {
          if (!isWaveTrack || !isPlaying) handleStartWave();
        }}
      />
    </div>
  );
}
