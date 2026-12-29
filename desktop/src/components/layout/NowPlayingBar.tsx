import * as Popover from '@radix-ui/react-popover';
import * as Slider from '@radix-ui/react-slider';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/shallow';
import { api } from '../../lib/api';
import {
  getAudioSecond,
  getCurrentTime,
  getDuration,
  handlePrev,
  seek,
  subscribe,
} from '../../lib/audio';
import { toggleDislike, useDislikeStatus } from '../../lib/dislikes';
import { formatTime } from '../../lib/formatters';
import { invalidateAllLikesCache, useCurrentTrackHydration } from '../../lib/hooks';
import { Heart, MicVocal, Moon, Pencil, slidersHorizontal16, ThumbsDown, X } from '../../lib/icons';
import { setTrackDisliked } from '../../lib/like-toggle';
import { optimisticToggleLike, setLikedUrn, useLiked } from '../../lib/likes';
import { getSleepTimerRemaining, useSleepTimer } from '../../lib/sleep-timer';
import { useTrackCover } from '../../lib/track-cover';
import { getArtistDisplay, useArtistDisplay, useDisplayTitle } from '../../lib/track-display';
import { useWheelSeek } from '../../lib/useWheelSeek';
import { useCachedUrnsStore } from '../../stores/cached-urns';
import { useLyricsStore } from '../../stores/lyrics';
import {
  getEffectivePitchSemitones,
  PITCH_SEMITONES_MAX,
  PITCH_SEMITONES_MIN,
  PITCH_SEMITONES_STEP,
  PLAYBACK_RATE_MAX,
  PLAYBACK_RATE_MIN,
  PLAYBACK_RATE_STEP,
  type Track,
  usePlayerStore,
} from '../../stores/player';
import { useSettingsStore } from '../../stores/settings';
import { useTrackOverridesStore } from '../../stores/track-overrides';
import { EqualizerPanel } from '../music/EqualizerPanel';
import { FullscreenPlayer } from '../music/FullscreenPlayer';
import { UploadKindDot } from '../music/UploadKindDot';
import { useStreamName } from '../music/useStreamName';
import { IceIcon } from '../ui/IceIcon';
import { Sleeve } from '../ui/Sleeve';
import { useBurst } from '../ui/useBurst';
import { useLeaving } from '../ui/useLeaving';
import { NowPlayingPanelButton } from './NowPlayingPanel';
import { FloatingPanel, PanelCrash } from './PanelGuard';

/* ── Download Progress Panel ────────────────────────────────── */

const DownloadProgressPanel = React.memo(() => {
  const downloadProgress = usePlayerStore((s) => s.downloadProgress);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastProgressRef = useRef<number | null>(null);
  const [visibleProgress, setVisibleProgress] = useState<number | null>(null);

  useEffect(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }

    if (downloadProgress === null) {
      if (lastProgressRef.current !== null && lastProgressRef.current >= 1) {
        hideTimerRef.current = setTimeout(() => {
          setVisibleProgress(null);
          hideTimerRef.current = null;
        }, 260);
      } else {
        setVisibleProgress(null);
      }
      return;
    }

    lastProgressRef.current = downloadProgress;
    setVisibleProgress(downloadProgress);

    return () => {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };
  }, [downloadProgress]);

  if (visibleProgress === null) return null;

  const normalizedProgress = Math.max(0, Math.min(1, visibleProgress));
  const progressPercent =
    normalizedProgress >= 1 ? 100 : Math.max(1, Math.min(99, Math.round(normalizedProgress * 100)));

  return (
    <div className="pointer-events-none absolute left-1/2 top-0 z-30 -translate-x-1/2 -translate-y-[calc(100%+8px)]">
      <div
        className="ui-card flex min-w-[148px] items-center gap-2.5 rounded-full px-3 py-2"
        style={{ contain: 'layout paint', transform: 'translateZ(0)' }}
      >
        <div className="relative h-1.5 w-20 overflow-hidden rounded-full bg-white/[0.09]">
          <div className="absolute inset-0 rounded-full bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0.02))]" />
          <div
            className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-150 ease-out"
            style={{
              width: `${progressPercent}%`,
              background: 'var(--color-accent)',
              boxShadow: '0 0 12px var(--color-accent-glow)',
            }}
          />
        </div>
        <div className="min-w-[34px] text-right text-[11px] font-semibold tabular-nums text-white/72">
          {progressPercent}%
        </div>
      </div>
    </div>
  );
});

/* ── Progress Slider ─────────────────────────────────────────── */

function paintProgress(
  range: HTMLSpanElement | null,
  thumb: HTMLSpanElement | null,
  seconds: number,
) {
  const d = getDuration();
  const pct = d > 0 ? (seconds / d) * 100 : 0;
  if (range) range.style.right = `${100 - pct}%`;
  const thumbWrapper = thumb?.parentElement;
  if (thumbWrapper) thumbWrapper.style.left = `${pct}%`;
}

const tipClass =
  'pointer-events-none absolute bottom-[calc(100%+7px)] z-[4] -translate-x-1/2 whitespace-nowrap rounded-md bg-black/80 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white opacity-0 shadow-lg transition-opacity duration-100';

export const ProgressSlider = React.memo(() => {
  // useEffect+useState instead of useSyncExternalStore — avoids React 19 "forceStoreRerender"
  // loop when audio:tick lands between the render and commit phases (20 Hz).
  const [duration, setDuration] = useState(getDuration);
  useEffect(
    () =>
      subscribe(() => {
        const nextDuration = getDuration();
        setDuration((prev) => (prev === nextDuration ? prev : nextDuration));
      }),
    [],
  );

  const [dragging, setDragging] = useState(false);
  const [dragValue, setDragValue] = useState(0);
  // syncedValue mirrors the last user-committed seek position so Radix Slider's
  // internal state stays close to reality. Reset to 0 on each track change so
  // Radix doesn't try to render the previous track's position on the new one.
  const [syncedValue, setSyncedValue] = useState(0);

  const draggingRef = useRef(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const rangeRef = useRef<HTMLSpanElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);

  // Mouse wheel over the bar seeks ±5 s (Shift: ±15 s) with a time tooltip.
  const wheelTargetRef = useWheelSeek(rootRef, tipRef, {
    position: getCurrentTime,
    duration: getDuration,
    seek,
    preview: (seconds) => paintProgress(rangeRef.current, thumbRef.current, seconds),
    dragging: () => draggingRef.current,
  });

  // Reset slider state on track change so Radix doesn't render stale position.
  const currentUrn = usePlayerStore((s) => s.currentTrack?.urn);
  const isBuffering = usePlayerStore((s) => s.isBuffering);
  const prevUrnRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (currentUrn !== prevUrnRef.current) {
      prevUrnRef.current = currentUrn;
      setSyncedValue(0);
      setDragging(false);
      draggingRef.current = false;
    }
  }, [currentUrn]);

  // Direct DOM updates at the 20 Hz tick — zero React re-renders during playback.
  // Also keeps syncedValue in sync so Radix computes correct delta on next drag start.
  useEffect(() => {
    return subscribe(() => {
      if (draggingRef.current || wheelTargetRef.current !== null) return;
      paintProgress(rangeRef.current, thumbRef.current, getCurrentTime());
    });
  }, [wheelTargetRef]);
  // A song that waits at its old place has no ticks: it is drawn once its length is known.
  useEffect(() => {
    if (duration > 0) paintProgress(rangeRef.current, thumbRef.current, getCurrentTime());
  }, [duration]);

  const displayValue = dragging ? dragValue : syncedValue;

  // Safety net: if Radix onValueCommit doesn't fire (pointer leaves window, fast flick),
  // reset dragging state on any pointerup so the progress bar doesn't freeze.
  const pendingCommitRef = useRef<number | null>(null);

  const onValueChange = useCallback(([v]: number[]) => {
    setDragValue(v);
    pendingCommitRef.current = v;
    if (!draggingRef.current) {
      draggingRef.current = true;
      setDragging(true);

      const resetDrag = () => {
        window.removeEventListener('pointerup', resetDrag);
        window.removeEventListener('pointercancel', resetDrag);
        // Give Radix a frame to fire onValueCommit first
        requestAnimationFrame(() => {
          if (draggingRef.current) {
            const val = pendingCommitRef.current;
            if (val != null) seek(val);
            draggingRef.current = false;
            setDragging(false);
            setSyncedValue(val ?? 0);
          }
        });
      };
      window.addEventListener('pointerup', resetDrag);
      window.addEventListener('pointercancel', resetDrag);
    }
  }, []);

  const onValueCommit = useCallback(([v]: number[]) => {
    seek(v);
    draggingRef.current = false;
    pendingCommitRef.current = null;
    setDragging(false);
    setSyncedValue(v);
  }, []);

  return (
    <Slider.Root
      ref={rootRef}
      className="relative flex items-center w-full h-5 cursor-pointer group select-none touch-none"
      value={[displayValue]}
      max={duration || 1}
      step={0.1}
      onValueChange={onValueChange}
      onValueCommit={onValueCommit}
    >
      <Slider.Track className="relative h-1 grow overflow-hidden rounded-full bg-white/[0.16] group-hover:h-1.5 transition-[height] duration-200">
        {isBuffering && (
          <div
            aria-hidden="true"
            className="skeleton-shimmer pointer-events-none absolute inset-0 rounded-full opacity-80"
          />
        )}
        <Slider.Range
          ref={rangeRef}
          className="absolute h-full rounded-full bg-accent will-change-transform"
        />
      </Slider.Track>
      <Slider.Thumb
        ref={thumbRef}
        className="block w-3.5 h-3.5 rounded-full bg-white shadow-[0_1px_6px_rgba(0,0,0,0.5)] scale-0 opacity-0 group-hover:scale-100 group-hover:opacity-100 transition-all duration-150 outline-none will-change-transform"
      />
      <span ref={tipRef} className={tipClass} />
    </Slider.Root>
  );
});

/* ── Volume Slider ───────────────────────────────────────────── */

export const VolumeSlider = React.memo(({ className = '' }: { className?: string }) => {
  const { volume, setVolume } = usePlayerStore(
    useShallow((s) => ({ volume: s.volume, setVolume: s.setVolume })),
  );

  return (
    <div className={`relative ${className}`}>
      <Slider.Root
        className="relative flex items-center h-5 w-full cursor-pointer group select-none touch-none"
        value={[volume]}
        max={200}
        step={1}
        onValueChange={([v]) => setVolume(v)}
        onKeyDown={(e) => {
          // Prevent slider from handling arrows itself, otherwise it stacks with global hotkeys.
          if (
            e.key === 'ArrowLeft' ||
            e.key === 'ArrowRight' ||
            e.key === 'ArrowUp' ||
            e.key === 'ArrowDown'
          ) {
            e.preventDefault();
          }
        }}
        onWheel={(e) => {
          e.preventDefault();
          setVolume(Math.max(0, Math.min(200, volume + (e.deltaY < 0 ? 1 : -1))));
        }}
      >
        <Slider.Track className="relative h-1 grow rounded-full bg-white/[0.16]">
          <Slider.Range className="absolute h-full rounded-full bg-white/85 group-hover:bg-accent transition-colors" />
        </Slider.Track>
        <Slider.Thumb className="block w-3 h-3 rounded-full bg-white transition-all duration-150 outline-none scale-0 opacity-0 group-hover:scale-100 group-hover:opacity-100" />
      </Slider.Root>
      {/* 100% tick mark (visual only, outside Slider tree) */}
      <div
        className="absolute top-1/2 -translate-y-1/2 h-[3px] w-px bg-white/20 pointer-events-none"
        style={{ left: '50%' }}
      />
    </div>
  );
});

/** An icon alone says little: the tooltip and the screen reader get the same name. */
const named = (name: string) => ({ title: name, 'aria-label': name });

/* ── Volume button ───────────────────────────────────────────── */

export const ControlVolumeBtn = React.memo(({ size = 'default' }: { size?: 'default' | 'sm' }) => {
  const { t } = useTranslation();
  const { volume, volumeBeforeMute, setVolume } = usePlayerStore(
    useShallow((s) => ({
      volume: s.volume,
      volumeBeforeMute: s.volumeBeforeMute,
      setVolume: s.setVolume,
    })),
  );
  const s = size === 'sm' ? 'w-8 h-9 lg:w-9' : 'w-10 h-10';
  return (
    <button
      type="button"
      onClick={() => setVolume(volume > 0 ? 0 : volumeBeforeMute)}
      {...named(t('kb.mute'))}
      className={`ui-icon shrink-0 ${s} rounded-full flex items-center justify-center transition-all duration-150 ease-[var(--ease-apple)] cursor-pointer ${
        volume === 0 ? 'text-accent' : 'text-white/70 hover:text-white'
      }`}
    >
      <IceIcon name={volume === 0 ? 'mute' : 'volume'} size={18} />
    </button>
  );
});

/* ── Volume % label ──────────────────────────────────────────── */

export const VolumeLabel = React.memo(() => {
  const volume = usePlayerStore((s) => s.volume);
  return (
    <span
      className={`hidden xl:inline-block text-[11.5px] tabular-nums w-[36px] text-right shrink-0 ${volume > 100 ? 'text-amber-400/80' : 'text-white/55'}`}
    >
      {volume}%
    </span>
  );
});

/* ── Progress Time (updates once per second) ─────────────────── */

export const ProgressTime = React.memo(({ part }: { part: 'played' | 'total' }) => {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    // The tick arrives at 20 Hz but the text only changes once a second:
    // keep the previous value so React bails out instead of re-rendering.
    const read = () => setSeconds(Math.floor(part === 'played' ? getAudioSecond() : getDuration()));
    read();
    return subscribe(read);
  }, [part]);

  return (
    <span
      className={`w-11 shrink-0 text-[12px] font-medium tabular-nums text-white/60 ${
        part === 'played' ? 'text-right' : ''
      }`}
    >
      {formatTime(seconds)}
    </span>
  );
});

const PlaybackQualityBadge = React.memo(() => {
  const { t } = useTranslation();
  const name = useStreamName();
  const source = usePlayerStore((s) => s.stream?.source);
  if (!name) return null;
  return (
    <span
      title={source ? t(`player.streamFrom.${source}`) : undefined}
      className="bar-control hidden h-6 shrink-0 cursor-help items-center rounded-md px-2 text-[11px] font-semibold tabular-nums text-white/80 2xl:inline-flex"
    >
      {name}
    </span>
  );
});

/* ── Like / Dislike buttons ──────────────────────────────────── */

function useTrackReactions(trackUrn: string) {
  const { data: trackData } = useQuery({
    queryKey: ['track', trackUrn],
    queryFn: () => api<Track>(`/tracks/${encodeURIComponent(trackUrn)}`),
    enabled: !!trackUrn,
    staleTime: 30_000,
  });
  return trackData;
}

function LikeButton({ trackUrn }: { trackUrn: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const trackData = useTrackReactions(trackUrn);
  const disliked = useDislikeStatus(trackUrn);

  // The shared state, so this heart and the one in the list never disagree.
  const isLiked = useLiked(trackUrn);
  useEffect(() => {
    if (trackData?.user_favorite) setLikedUrn(trackUrn, true);
  }, [trackUrn, trackData?.user_favorite]);
  const ref = useRef<HTMLButtonElement>(null);
  useBurst(ref, isLiked);

  const toggle = async () => {
    const next = !isLiked;
    const show = (on: boolean) =>
      trackData ? optimisticToggleLike(qc, trackData, on) : setLikedUrn(trackUrn, on);
    show(next);
    invalidateAllLikesCache();

    if (next && disliked && trackData) {
      toggleDislike(qc, trackData, false);
    }

    try {
      await api(`/likes/tracks/${encodeURIComponent(trackUrn)}`, {
        method: next ? 'POST' : 'DELETE',
      });
      qc.invalidateQueries({ queryKey: ['track', trackUrn, 'favoriters'] });
    } catch {
      show(!next);
    }
  };

  return (
    <button
      ref={ref}
      type="button"
      data-ice-burst
      onClick={toggle}
      {...named(t(isLiked ? 'tray.unlike' : 'tray.like'))}
      className={`ui-icon relative w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer ${
        isLiked ? 'text-accent' : 'text-white/65 hover:text-white'
      }`}
    >
      <Heart size={19} fill={isLiked ? 'currentColor' : 'none'} />
    </button>
  );
}

export function NowBarDislikeButton({ trackUrn }: { trackUrn: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const trackData = useTrackReactions(trackUrn);
  const disliked = useDislikeStatus(trackUrn);

  const toggle = async () => {
    if (trackData) await setTrackDisliked(qc, trackData, !disliked);
  };

  return (
    <button
      type="button"
      onClick={toggle}
      title={disliked ? t('track.removeDislike') : t('track.dislike')}
      className={`ui-icon w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer ${
        disliked ? 'text-white' : 'text-white/65 hover:text-white'
      }`}
    >
      <ThumbsDown size={18} fill={disliked ? 'currentColor' : 'none'} />
    </button>
  );
}

/* ── Isolated control buttons ────────────────────────────────── */

const btnClass = (active: boolean, size: 'default' | 'sm') =>
  `ui-icon relative shrink-0 ${size === 'sm' ? 'w-8 h-9 lg:w-9' : 'w-10 h-10'} rounded-full flex items-center justify-center cursor-pointer ${
    active ? 'text-accent' : 'text-white/70 hover:text-white'
  }`;

const PlayPauseBtn = React.memo(() => {
  const { t } = useTranslation();
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isBuffering = usePlayerStore((s) => s.isBuffering);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  return (
    <button
      type="button"
      onClick={togglePlay}
      {...named(t(isPlaying ? 'tray.pause' : 'tray.play'))}
      className="play-fab ui-primary relative w-11 h-11 rounded-full flex items-center justify-center cursor-pointer mx-2"
    >
      {isBuffering ? (
        <IceIcon name="loader" size={20} className="animate-spin" />
      ) : (
        <IceIcon name={isPlaying ? 'pause' : 'play'} size={22} solid />
      )}
    </button>
  );
});

export const ShuffleBtn = React.memo(() => {
  const { t } = useTranslation();
  const shuffle = usePlayerStore((s) => s.shuffle);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  return (
    <button
      type="button"
      onClick={toggleShuffle}
      className={btnClass(shuffle, 'sm')}
      {...named(t('kb.shuffle'))}
    >
      <IceIcon name="shuffle" size={18} />
    </button>
  );
});

export const RepeatBtn = React.memo(() => {
  const { t } = useTranslation();
  const repeat = usePlayerStore((s) => s.repeat);
  const toggleRepeat = usePlayerStore((s) => s.toggleRepeat);
  return (
    <button
      type="button"
      onClick={toggleRepeat}
      className={btnClass(repeat !== 'off', 'sm')}
      {...named(t('kb.repeat'))}
    >
      <IceIcon name={repeat === 'one' ? 'repeat-one' : 'repeat'} size={18} />
    </button>
  );
});

const PrevBtn = React.memo(() => {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={handlePrev}
      className={btnClass(false, 'default')}
      {...named(t('kb.prevTrack'))}
    >
      <IceIcon name="prev" size={22} solid />
    </button>
  );
});

const NextBtn = React.memo(() => {
  const { t } = useTranslation();
  const next = usePlayerStore((s) => s.next);
  return (
    <button
      type="button"
      onClick={next}
      className={btnClass(false, 'default')}
      {...named(t('kb.nextTrack'))}
    >
      <IceIcon name="next" size={22} solid />
    </button>
  );
});

const QueueBtn = React.memo(({ onClick, active }: { onClick: () => void; active: boolean }) => {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={onClick}
      className={btnClass(active, 'sm')}
      {...named(t('kb.queue'))}
    >
      <IceIcon name="queue" size={18} />
    </button>
  );
});

export const LyricsBtn = React.memo(() => {
  const { t } = useTranslation();
  const open = useLyricsStore((s) => s.open);
  const closePanel = useLyricsStore((s) => s.close);
  const openPanel = useLyricsStore((s) => s.openPanel);
  return (
    <button
      type="button"
      onClick={() => {
        if (open) closePanel();
        else openPanel({ tab: 'lyrics', rightPanelOpen: true });
      }}
      className={btnClass(open, 'sm')}
      {...named(t('kb.lyrics'))}
    >
      <MicVocal size={18} />
    </button>
  );
});

const EqBtn = React.memo(() => {
  const { t } = useTranslation();
  const eqEnabled = useSettingsStore((s) => s.eqEnabled);
  return (
    <EqualizerPanel>
      <button type="button" className={btnClass(eqEnabled, 'sm')} {...named(t('eq.title'))}>
        <IceIcon name="wave" size={18} />
      </button>
    </EqualizerPanel>
  );
});

/* ── Playback rate (speed) slider ─────────────────────────────── */

const formatPlaybackRate = (rate: number) =>
  `${rate
    .toFixed(2)
    .replace(/\.00$/, '')
    .replace(/(\.\d)0$/, '$1')}x`;

export const PlaybackRateSlider = React.memo(() => {
  const { t } = useTranslation();
  const playbackRate = usePlayerStore((s) => s.playbackRate);
  const setPlaybackRate = usePlayerStore((s) => s.setPlaybackRate);
  const resetPlaybackRate = usePlayerStore((s) => s.resetPlaybackRate);
  const isDefault = Math.abs(playbackRate - 1) < 0.001;

  return (
    <div className="px-1 py-1.5">
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="text-[13px] font-semibold text-white/80">{t('player.playbackSpeed')}</span>
        <button
          type="button"
          title={isDefault ? t('player.playbackSpeed') : t('player.playbackSpeedReset')}
          onClick={() => {
            if (!isDefault) resetPlaybackRate();
          }}
          className={`min-w-[42px] text-right text-[13px] font-semibold tabular-nums transition-colors cursor-pointer ${
            isDefault ? 'text-white/55' : 'text-accent hover:text-accent/80'
          }`}
        >
          {formatPlaybackRate(playbackRate)}
        </button>
      </div>
      <Slider.Root
        className="group/rate relative flex h-5 w-full cursor-pointer select-none touch-none items-center"
        aria-label={t('player.playbackSpeed')}
        value={[playbackRate]}
        min={PLAYBACK_RATE_MIN}
        max={PLAYBACK_RATE_MAX}
        step={PLAYBACK_RATE_STEP}
        onValueChange={([v]) => setPlaybackRate(v)}
        onWheel={(e) => {
          if (e.cancelable) e.preventDefault();
          setPlaybackRate(playbackRate + (e.deltaY < 0 ? PLAYBACK_RATE_STEP : -PLAYBACK_RATE_STEP));
        }}
      >
        <Slider.Track className="relative h-1 grow rounded-full bg-white/[0.12]">
          <Slider.Range className="absolute h-full rounded-full bg-accent" />
        </Slider.Track>
        <Slider.Thumb className="block h-3.5 w-3.5 rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.5)] outline-none" />
      </Slider.Root>
      {/* 1.00x tick mark */}
      <div className="relative mt-1 h-2 w-full pointer-events-none">
        <div
          className="absolute top-0 h-1.5 w-px bg-white/15"
          style={{
            left: `${((1 - PLAYBACK_RATE_MIN) / (PLAYBACK_RATE_MAX - PLAYBACK_RATE_MIN)) * 100}%`,
          }}
        />
      </div>
    </div>
  );
});

const formatPitchSemitones = (semi: number) => {
  if (Math.abs(semi) < 0.001) return '0';
  return `${semi > 0 ? '+' : ''}${semi.toFixed(1).replace(/\.0$/, '')}`;
};

export const PitchModeToggle = React.memo(() => {
  const { t } = useTranslation();
  const mode = usePlayerStore((s) => s.pitchControlMode);
  const setMode = usePlayerStore((s) => s.setPitchControlMode);
  return (
    <div className="ui-track grid grid-cols-2 gap-1 rounded-full p-1">
      <button
        type="button"
        title={t('player.pitchModeAuto')}
        onClick={() => setMode('auto')}
        className={`press h-8 rounded-full text-[13px] font-semibold cursor-pointer ${
          mode === 'auto' ? 'ui-selected' : 'text-white/70 hover:text-white'
        }`}
      >
        {t('player.pitchModeAutoShort')}
      </button>
      <button
        type="button"
        title={t('player.pitchModeManual')}
        onClick={() => setMode('manual')}
        className={`press h-8 rounded-full text-[13px] font-semibold cursor-pointer ${
          mode === 'manual' ? 'ui-selected' : 'text-white/70 hover:text-white'
        }`}
      >
        {t('player.pitchModeManualShort')}
      </button>
    </div>
  );
});

export const PitchSlider = React.memo(() => {
  const { t } = useTranslation();
  const playbackRate = usePlayerStore((s) => s.playbackRate);
  const pitchSemitones = usePlayerStore((s) => s.pitchSemitones);
  const mode = usePlayerStore((s) => s.pitchControlMode);
  const setPitch = usePlayerStore((s) => s.setPitchSemitones);
  const resetPitch = usePlayerStore((s) => s.resetPitchSemitones);
  const effective = getEffectivePitchSemitones(playbackRate, mode, pitchSemitones);
  const isManual = mode === 'manual';
  const canReset = isManual && Math.abs(pitchSemitones) >= 0.001;

  return (
    <div className={`px-1 py-1.5 ${isManual ? '' : 'opacity-65'}`}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="text-[13px] font-semibold text-white/80">{t('player.pitch')}</span>
          <span
            className={`bar-control rounded-full px-2 py-0.5 text-[11px] font-semibold ${
              isManual ? 'text-white/60' : 'text-accent'
            }`}
          >
            {isManual ? t('player.pitchModeManualShort') : t('player.pitchModeAutoShort')}
          </span>
        </div>
        <button
          type="button"
          title={canReset ? t('player.pitchReset') : t('player.pitch')}
          onClick={() => {
            if (canReset) resetPitch();
          }}
          className={`min-w-[42px] text-right text-[13px] font-semibold tabular-nums transition-colors cursor-pointer ${
            canReset ? 'text-accent hover:text-accent/80' : 'text-white/55'
          }`}
        >
          {formatPitchSemitones(effective)}
        </button>
      </div>
      <Slider.Root
        className="group/pitch relative flex h-5 w-full cursor-pointer select-none touch-none items-center"
        aria-label={t('player.pitch')}
        value={[effective]}
        min={PITCH_SEMITONES_MIN}
        max={PITCH_SEMITONES_MAX}
        step={PITCH_SEMITONES_STEP}
        disabled={!isManual}
        onValueChange={([v]) => isManual && setPitch(v)}
        onWheel={(e) => {
          if (!isManual) return;
          if (e.cancelable) e.preventDefault();
          setPitch(pitchSemitones + (e.deltaY < 0 ? PITCH_SEMITONES_STEP : -PITCH_SEMITONES_STEP));
        }}
      >
        <Slider.Track className="relative h-1 grow rounded-full bg-white/[0.12]">
          <Slider.Range className="absolute h-full rounded-full bg-accent" />
        </Slider.Track>
        <Slider.Thumb className="block h-3.5 w-3.5 rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.5)] outline-none data-[disabled]:opacity-0" />
      </Slider.Root>
      {/* 0 semi tick */}
      <div className="relative mt-1 h-2 w-full pointer-events-none">
        <div className="absolute top-0 h-1.5 w-px bg-white/15" style={{ left: '50%' }} />
      </div>
    </div>
  );
});

/* ── Sleep Timer button + popover ────────────────────────────── */

const SLEEP_PRESETS_MIN = [5, 10, 15, 30, 45, 60] as const;

const SleepTimerBtn = React.memo(() => {
  const { t } = useTranslation();
  const { endsAt, afterTrack, set, setAfterTrack, cancel } = useSleepTimer();
  const isActive = endsAt !== null || afterTrack;

  // Countdown that ticks every second while a fixed timer is running
  const [remaining, setRemaining] = useState<number | null>(null);
  useEffect(() => {
    if (!endsAt) {
      setRemaining(null);
      return;
    }
    setRemaining(getSleepTimerRemaining());
    const id = setInterval(() => {
      setRemaining(getSleepTimerRemaining());
    }, 1000);
    return () => clearInterval(id);
  }, [endsAt]);

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          title={t('player.sleepTimer')}
          className={
            isActive
              ? 'bar-control is-active relative h-8 px-2 rounded-full flex items-center gap-1 text-accent cursor-pointer active:scale-[0.97] shrink-0'
              : `relative shrink-0 ${btnClass(false, 'sm')}`
          }
        >
          <Moon size={15} />
          {isActive && (
            <span className="text-[10px] font-semibold tabular-nums leading-none">
              {afterTrack ? '1x' : formatTime(remaining ?? 0)}
            </span>
          )}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="top"
          align="end"
          sideOffset={10}
          collisionPadding={12}
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="z-[200] w-[248px] origin-bottom-right rounded-[22px] app-surface p-4 outline-none"
        >
          <div className="flex items-center justify-between px-1 pb-3">
            <p className="flex items-center gap-2 text-[14px] font-semibold text-white">
              <Moon size={15} className="text-white/60" />
              {t('player.sleepTimer')}
            </p>
            {isActive && (
              <span className="text-[12px] font-semibold tabular-nums text-accent">
                {afterTrack ? t('player.sleepAfterTrackShort') : formatTime(remaining ?? 0)}
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {SLEEP_PRESETS_MIN.map((min) => {
              const activeMins = endsAt !== null ? Math.round((endsAt - Date.now()) / 60000) : null;
              const isSelected =
                endsAt !== null && activeMins !== null && Math.abs(activeMins - min) <= 1;
              return (
                <button
                  key={min}
                  type="button"
                  onClick={() => set(min)}
                  className={`press h-10 rounded-xl text-[13px] font-semibold tabular-nums cursor-pointer ${
                    isSelected
                      ? 'bg-accent text-[var(--color-accent-contrast)]'
                      : 'bar-control text-white/80 hover:text-white'
                  }`}
                >
                  {t('player.sleepMinutes', { count: min })}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={setAfterTrack}
            className={`press mt-1.5 h-10 w-full rounded-xl text-[13px] font-semibold cursor-pointer ${
              afterTrack
                ? 'bg-accent text-[var(--color-accent-contrast)]'
                : 'bar-control text-white/80 hover:text-white'
            }`}
          >
            {t('player.sleepAfterTrack')}
          </button>

          {isActive && (
            <button
              type="button"
              onClick={cancel}
              className="ui-icon press mt-1.5 h-10 w-full rounded-xl text-[13px] font-semibold text-white/55 hover:text-white cursor-pointer"
            >
              {t('player.sleepCancel')}
            </button>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
});

export const TuningBtn = React.memo(() => {
  const { t } = useTranslation();
  const playbackRate = usePlayerStore((s) => s.playbackRate);
  const pitchSemitones = usePlayerStore((s) => s.pitchSemitones);
  const pitchMode = usePlayerStore((s) => s.pitchControlMode);
  const isActive =
    Math.abs(playbackRate - 1) >= 0.001 ||
    (pitchMode === 'manual' && Math.abs(pitchSemitones) >= 0.001);

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" title={t('player.soundTuning')} className={btnClass(isActive, 'sm')}>
          {slidersHorizontal16}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="top"
          align="end"
          sideOffset={10}
          collisionPadding={12}
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="z-[200] w-[300px] origin-bottom-right rounded-[22px] app-surface p-4 outline-none"
        >
          <p className="flex items-center gap-2 px-1 pb-3 text-[14px] font-semibold text-white">
            <span className="text-white/60">{slidersHorizontal16}</span>
            {t('player.soundTuning')}
          </p>
          <div className="space-y-2">
            <PitchModeToggle />
            <PlaybackRateSlider />
            <PitchSlider />
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
});

/* ── Edit Track Info Dialog ──────────────────────────────────── */

const EditTrackInfoDialog = React.memo(function EditTrackInfoDialog({
  track,
  onClose,
  motion,
}: {
  track: Track;
  onClose: () => void;
  motion: ReturnType<typeof useLeaving<HTMLDivElement>>['props'];
}) {
  const { t } = useTranslation();
  const { getOverride, setOverride, clearOverride } = useTrackOverridesStore();
  const qc = useQueryClient();
  const existing = getOverride(track.urn);

  const [titleVal, setTitleVal] = useState(existing?.title ?? track.title);
  const [artistVal, setArtistVal] = useState(existing?.artist ?? getArtistDisplay(track).primary);

  const handleSave = () => {
    setOverride(track.urn, {
      title: titleVal.trim() || undefined,
      artist: artistVal.trim() || undefined,
    });
    // Invalidate lyrics cache so next open re-fetches with new metadata
    void qc.invalidateQueries({ queryKey: ['lyrics', 'track', track.urn] });
    onClose();
  };

  const handleClear = () => {
    clearOverride(track.urn);
    setTitleVal(track.title);
    setArtistVal(getArtistDisplay(track).primary);
    void qc.invalidateQueries({ queryKey: ['lyrics', 'track', track.urn] });
    onClose();
  };

  return (
    // Dense fill: inside the player bar its own blur can't reach the page behind.
    <div
      {...motion}
      data-up
      className="pop app-surface absolute bottom-full left-0 mb-2 z-50 w-[300px] rounded-[22px] bg-[#17171c]! p-4"
    >
      <div className="flex items-center justify-between mb-3">
        <span className="text-[12px] font-semibold text-white/70">{t('track.editInfo')}</span>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('common.close')}
          className="ui-icon flex h-7 w-7 items-center justify-center rounded-full text-white/55 hover:text-white cursor-pointer"
        >
          <X size={14} />
        </button>
      </div>

      <div className="space-y-2">
        <div>
          <label className="text-[13px] text-white/70 mb-1.5 block">{t('track.editTitle')}</label>
          <input
            value={titleVal}
            onChange={(e) => setTitleVal(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSave()}
            className="bar-control w-full rounded-xl px-3 py-2 text-[13px] text-white/90 placeholder:text-white/25 outline-none focus:outline focus:outline-1 focus:outline-white/25"
            placeholder={track.title}
            autoFocus
          />
        </div>
        <div>
          <label className="text-[13px] text-white/70 mb-1.5 block">{t('track.editArtist')}</label>
          <input
            value={artistVal}
            onChange={(e) => setArtistVal(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSave()}
            className="bar-control w-full rounded-xl px-3 py-2 text-[13px] text-white/90 placeholder:text-white/25 outline-none focus:outline focus:outline-1 focus:outline-white/25"
            placeholder={getArtistDisplay(track).primary}
          />
        </div>
      </div>

      <div className="flex gap-2 mt-3">
        <button
          type="button"
          onClick={handleSave}
          className="press flex-1 h-9 rounded-full ui-primary text-[13px] font-semibold cursor-pointer"
        >
          {t('common.save')}
        </button>
        {existing && (
          <button
            type="button"
            onClick={handleClear}
            className="bar-control press h-9 px-4 rounded-[10px] text-[13px] font-semibold text-white/70 hover:text-white cursor-pointer"
          >
            {t('common.reset')}
          </button>
        )}
      </div>

      <p className="text-[10px] text-white/55 mt-2 leading-relaxed">{t('track.editInfoHint')}</p>
    </div>
  );
});

/* ── Track Info (left section) ───────────────────────────────── */

const TrackInfo = React.memo(({ onArtworkClick }: { onArtworkClick?: () => void }) => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const artworkSmall = useTrackCover(currentTrack, 't200x200');

  if (!currentTrack) {
    return (
      <div className="flex min-w-0 items-center gap-3.5">
        <div className="h-14 w-14 shrink-0 rounded-[12px] bg-white/[0.06]" />
        <p className="truncate text-[14px] font-medium text-white/55 select-none">
          {t('player.nothingPlaying')}
        </p>
      </div>
    );
  }

  return (
    <TrackInfoBody
      track={currentTrack}
      artworkSmall={artworkSmall}
      navigate={navigate}
      onArtworkClick={onArtworkClick}
    />
  );
});

/**
 * Direction and outgoing cover for the track-change animation: +1 when the queue moved
 * forward, -1 when it went back; the previous artwork is kept for the slide-out.
 */
function useTrackSwap(urn: string, artwork: string | null) {
  const queueIndex = usePlayerStore((s) => s.queueIndex);
  const last = useRef({ urn, artwork, queueIndex });
  const [state, setState] = useState<{ dir: number; prevArt: string | null }>({
    dir: 1,
    prevArt: null,
  });
  useEffect(() => {
    const prev = last.current;
    last.current = { urn, artwork, queueIndex };
    if (prev.urn === urn) return;
    setState({ dir: queueIndex < prev.queueIndex ? -1 : 1, prevArt: prev.artwork });
    const id = setTimeout(() => setState((s) => ({ ...s, prevArt: null })), 600);
    return () => clearTimeout(id);
  }, [urn, artwork, queueIndex]);
  return state;
}

const TrackInfoBody = React.memo(function TrackInfoBody({
  track,
  artworkSmall,
  navigate,
  onArtworkClick,
}: {
  track: Track;
  artworkSmall: string | null;
  navigate: ReturnType<typeof useNavigate>;
  onArtworkClick?: () => void;
}) {
  const openLyricsPanel = useLyricsStore((s) => s.openPanel);
  const handleArtworkClick = onArtworkClick ?? (() => openLyricsPanel({ rightPanelOpen: false }));
  const artistDisplay = useArtistDisplay(track);
  const displayTitle = useDisplayTitle(track);
  const { t } = useTranslation();
  // Renaming is for tracks on disk: the edit stays local and drives the lyrics search.
  const onDisk = useCachedUrnsStore((s) => s.urns.has(track.urn));
  const [editOpen, setEditOpen] = useState(false);
  const edit = useLeaving<HTMLDivElement>(editOpen);
  const override = useTrackOverridesStore((s) => s.getOverride(track.urn));
  const swap = useTrackSwap(track.urn, artworkSmall);
  const artistTarget =
    track.enrichment?.primary_artist?.id && artistDisplay.verified
      ? `/artist/${encodeURIComponent(track.enrichment.primary_artist.id)}`
      : track.user?.urn
        ? `/user/${encodeURIComponent(track.user.urn)}`
        : null;
  return (
    <div
      className="relative flex min-w-0 items-center gap-3"
      style={{ ['--swap-dir' as string]: swap.dir }}
    >
      {edit.there && (
        <EditTrackInfoDialog track={track} motion={edit.props} onClose={() => setEditOpen(false)} />
      )}
      <div
        data-flies
        className="group/art relative h-14 w-14 shrink-0 cursor-pointer overflow-hidden rounded-[12px] shadow-[0_6px_18px_-4px_rgba(0,0,0,0.6)]"
        onClick={handleArtworkClick}
      >
        {/* The old cover slides out while the new one slides in from the side we're heading. */}
        {swap.prevArt && (
          <img
            key={`out-${swap.prevArt}`}
            src={swap.prevArt}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover track-swap-art-out"
          />
        )}
        {artworkSmall ? (
          <img
            key={track.urn}
            src={artworkSmall}
            alt=""
            className="w-full h-full object-cover track-swap-art"
          />
        ) : (
          <Sleeve name={track.title} />
        )}
        <div
          className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 group-hover/art:bg-black/40 group-hover/art:opacity-100 transition-all duration-200"
          style={{ zIndex: 4 }}
        >
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" className="text-white">
            <path
              d="M3 7V3h4M11 3h4v4M15 11v4h-4M7 15H3v-4"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>
      <div key={track.urn} className="min-w-0 track-swap-text">
        <div className="flex items-center gap-1.5 min-w-0 group/title">
          <p
            className="truncate text-[14.5px] font-semibold leading-tight tracking-[-0.01em] text-white cursor-pointer"
            onClick={() => navigate(`/track/${encodeURIComponent(track.urn)}`)}
          >
            {displayTitle}
          </p>
          {track.publisher_metadata?.explicit && (
            <span className="bar-control shrink-0 inline-flex items-center text-[8px] font-bold px-1 py-0.5 rounded text-white/55 tracking-widest uppercase leading-none">
              E
            </span>
          )}
          {/* Pencil: rename a downloaded track (local only; lyrics are searched by it). */}
          {onDisk && (
            <button
              type="button"
              onClick={() => setEditOpen((v) => !v)}
              title={t('track.editInfo')}
              aria-label={t('track.editInfo')}
              className={`ui-icon shrink-0 w-5 h-5 flex items-center justify-center rounded-md transition-all! duration-200 cursor-pointer opacity-0 group-hover/title:opacity-100 ${
                editOpen ? 'opacity-100 text-accent' : 'text-white/55 hover:text-white/70'
              } ${override ? '!opacity-70' : ''}`}
            >
              <Pencil size={11} />
            </button>
          )}
        </div>
        <p
          className="mt-1 flex items-center gap-1 truncate text-[13px] text-white/60 cursor-pointer hover:text-white transition-colors"
          onClick={artistTarget ? () => navigate(artistTarget) : undefined}
        >
          <UploadKindDot kind={artistDisplay.uploadKind} />
          <span className="truncate">{artistDisplay.primary}</span>
        </p>
      </div>
      {/* Dislike on the left, like on the right — the same order everywhere in the app. */}
      {/* In the smallest window the title needs the room; the track's menu has the same action. */}
      <span className="hidden min-[900px]:inline-flex">
        <NowBarDislikeButton trackUrn={track.urn} />
      </span>
      <LikeButton trackUrn={track.urn} />
      <PlaybackQualityBadge />
    </div>
  );
});

/* ── NowPlayingBar ───────────────────────────────────────────── */

/** The bar broke: the song can still be stopped, and left if it is the one that broke the bar. */
export function NowPlayingBarCrash({ onRetry }: { onRetry: () => void }) {
  return (
    <div data-ui="player-bar" className="z-[50]">
      <div className="flex h-[84px] items-center gap-6 px-5">
        <div className="flex items-center gap-1">
          <PrevBtn />
          <PlayPauseBtn />
          <NextBtn />
        </div>
        <PanelCrash name="player bar" onRetry={onRetry} />
      </div>
    </div>
  );
}

export const NowPlayingBar = React.memo(
  ({ onQueueToggle, queueOpen }: { onQueueToggle: () => void; queueOpen: boolean }) => {
    // Hydrate currentTrack if it lacks publisher_metadata.artist (e.g. from SoundWave / playlists)
    useCurrentTrackHydration();
    const [fsOpen, setFsOpen] = useState(false);
    const openFs = useCallback(() => setFsOpen(true), []);
    const closeFs = useCallback(() => setFsOpen(false), []);

    return (
      <>
        <div data-ui="player-bar" className="z-[50]">
          <div className="relative" style={{ isolation: 'isolate' }}>
            <DownloadProgressPanel />
            <div className="relative grid h-[84px] grid-cols-[minmax(0,1fr)_minmax(200px,300px)_auto] items-center gap-3 px-4 min-[1180px]:grid-cols-[minmax(0,1fr)_minmax(280px,440px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_560px_minmax(0,1fr)] xl:gap-6">
              <TrackInfo onArtworkClick={openFs} />

              <div className="flex min-w-0 flex-col items-center">
                <div className="flex h-12 items-center gap-1">
                  <ShuffleBtn />
                  <PrevBtn />
                  <PlayPauseBtn />
                  <NextBtn />
                  <RepeatBtn />
                </div>
                <div className="flex w-full items-center gap-2">
                  <ProgressTime part="played" />
                  <ProgressSlider />
                  <ProgressTime part="total" />
                </div>
              </div>

              <div className="flex min-w-0 items-center justify-end gap-0.5">
                <SleepTimerBtn />
                <TuningBtn />
                <EqBtn />
                <LyricsBtn />
                <QueueBtn onClick={onQueueToggle} active={queueOpen} />
                {/* The column itself needs this much width. */}
                <span className="hidden lg:inline-flex">
                  <NowPlayingPanelButton className={(active) => btnClass(active, 'sm')} />
                </span>
                <ControlVolumeBtn size="sm" />
                <VolumeSlider className="hidden w-[48px] min-[900px]:block lg:w-[76px] xl:w-[92px] shrink-0" />
                <VolumeLabel />
              </div>
            </div>
          </div>
        </div>
        <FloatingPanel name="full screen" open={fsOpen} onClose={closeFs}>
          <FullscreenPlayer open={fsOpen} onClose={closeFs} />
        </FloatingPanel>
      </>
    );
  },
);
