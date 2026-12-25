import { useQueryClient } from '@tanstack/react-query';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { handlePrev } from '../../lib/audio';
import { useDislikeStatus } from '../../lib/dislikes';
import { art } from '../../lib/formatters';
import { useCurrentTrackHydration } from '../../lib/hooks';
import {
  ExternalLink,
  Eye,
  ListPlus,
  MicVocal,
  PanelRight,
  Search,
  SkipBack,
  SkipForward,
  ThumbsDown,
  X,
} from '../../lib/icons';
import { setTrackDisliked } from '../../lib/like-toggle';
import type { LyricsVideo } from '../../lib/local-lyrics-video';
import { plainVerses } from '../../lib/lyrics-pick';
import { isMac } from '../../lib/platform';
import { useArtistDisplay, useDisplayTitle } from '../../lib/track-display';
import {
  clampLyricsSplit,
  LYRICS_SPLIT_DEFAULT,
  LYRICS_SPLIT_KEYBOARD_STEP,
  LYRICS_SPLIT_MAX,
  LYRICS_SPLIT_MIN,
  type LyricsPanelTab,
  useLyricsStore,
} from '../../stores/lyrics';
import { type Track, usePlayerStore } from '../../stores/player';
import { useSettingsStore } from '../../stores/settings';
import {
  ControlVolumeBtn,
  ProgressSlider,
  ProgressTime,
  RepeatBtn,
  ShuffleBtn,
  TuningBtn,
  VolumeSlider,
} from '../layout/NowPlayingBar';
import { Button } from '../ui/Button';
import { IceIcon } from '../ui/IceIcon';
import { Segmented } from '../ui/Segmented';
import { Sleeve } from '../ui/Sleeve';
import { useGlide } from '../ui/useGlide';
import { useLeaving } from '../ui/useLeaving';
import { AddToPlaylistDialog } from './AddToPlaylistDialog';
import { LikeButton } from './LikeButton';
import { CommentsRail } from './lyrics/CommentsRail';
import { CoverFlow } from './lyrics/CoverFlow';
import { LyricsTuner } from './lyrics/LyricsTuner';
import { PanelMenu } from './lyrics/PanelMenu';
import { SyncedLyrics } from './lyrics/SyncedLyrics';
import { TrackVideo } from './lyrics/TrackVideo';
import { type LyricsState, useLyrics } from './lyrics/useLyrics';
import { useOwnVideo } from './lyrics/useOwnVideo';
import { Visualizer } from './lyrics/Visualizer';

/* ── Track column: transport and the quiet row under it ──── */

const QUIET = 'ui-icon flex h-10 w-10 items-center justify-center rounded-full cursor-pointer';

const Transport = React.memo(() => {
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const next = usePlayerStore((s) => s.next);
  const { t } = useTranslation();
  const step = `${QUIET} !h-12 !w-12 text-white/85 hover:text-white`;
  return (
    <div className="flex w-full items-center justify-between">
      <ShuffleBtn />
      <button type="button" onClick={handlePrev} className={step}>
        <SkipBack size={26} fill="currentColor" />
      </button>
      <button
        type="button"
        onClick={togglePlay}
        aria-label={isPlaying ? t('track.pause') : t('track.play')}
        className="play-fab ui-primary flex h-16 w-16 items-center justify-center rounded-full cursor-pointer"
      >
        <IceIcon name={isPlaying ? 'pause' : 'play'} size={30} solid />
      </button>
      <button type="button" onClick={next} className={step}>
        <SkipForward size={26} fill="currentColor" />
      </button>
      <RepeatBtn />
    </div>
  );
});

const QuietRow = React.memo(({ track }: { track: Track }) => {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const close = useLyricsStore((s) => s.close);
  const disliked = useDislikeStatus(track.urn);
  const quiet = `${QUIET} text-white/60 hover:text-white`;
  return (
    <div className="flex w-full items-center gap-0.5">
      <button
        type="button"
        onClick={() => void setTrackDisliked(qc, track, !disliked)}
        title={disliked ? t('track.removeDislike') : t('track.dislike')}
        className={disliked ? `${QUIET} text-white` : quiet}
      >
        <ThumbsDown size={18} fill={disliked ? 'currentColor' : 'none'} />
      </button>
      <AddToPlaylistDialog trackUrns={[track.urn]}>
        <button type="button" title={t('playlist.addToPlaylist')} className={quiet}>
          <ListPlus size={19} />
        </button>
      </AddToPlaylistDialog>
      <button
        type="button"
        onClick={() => {
          close();
          navigate(`/track/${encodeURIComponent(track.urn)}`);
        }}
        title={t('track.openTrackPage')}
        className={quiet}
      >
        <ExternalLink size={18} />
      </button>
      <TuningBtn />
      <span className="flex-1" />
      <ControlVolumeBtn size="sm" />
      <VolumeSlider className="w-24" />
    </div>
  );
});

/* ── Artwork View Modal ───────────────────────────────────── */

const ArtworkViewModal = React.memo(
  ({
    src,
    title,
    subtitle,
    onClose,
  }: {
    src: string;
    title: string;
    subtitle: string;
    onClose: () => void;
  }) => {
    useEffect(() => {
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      };
      window.addEventListener('keydown', onKey, true);
      return () => window.removeEventListener('keydown', onKey, true);
    }, [onClose]);

    if (typeof document === 'undefined') return null;

    return createPortal(
      <div className="fixed inset-0 z-[220] flex items-center justify-center bg-black/90 p-8 backdrop-blur-xl sm:p-12">
        <div className="absolute inset-0 cursor-pointer" onClick={onClose} />
        <button
          type="button"
          onClick={onClose}
          className="absolute right-6 top-6 z-10 flex h-11 w-11 items-center justify-center rounded-full bar-control text-white cursor-pointer"
        >
          <X size={20} />
        </button>
        <div
          className="relative z-10 aspect-square w-[min(calc(100vw-4rem),calc(100vh-4rem))] max-w-full max-h-full sm:w-[min(calc(100vw-6rem),calc(100vh-6rem))]"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="h-full w-full overflow-hidden rounded-[14px] border border-white/10 bg-black/24 shadow-[0_32px_128px_rgba(0,0,0,0.8)]">
            <img
              src={src}
              alt={title}
              loading="eager"
              decoding="async"
              className="h-full w-full animate-zoom-in rounded-[14px] object-cover"
            />
          </div>
        </div>
        <div className="pointer-events-none absolute bottom-8 left-1/2 z-10 w-[min(560px,calc(100vw-3rem))] -translate-x-1/2 px-3">
          <div className="mx-auto flex w-fit max-w-full flex-col items-center gap-0.5 rounded-[14px] ui-float px-4 py-3 text-center">
            <p className="max-w-[min(480px,calc(100vw-6rem))] truncate text-lg font-bold text-white/95">
              {title}
            </p>
            <p className="max-w-[min(440px,calc(100vw-6rem))] truncate text-sm text-white/62">
              {subtitle}
            </p>
          </div>
        </div>
      </div>,
      document.body,
    );
  },
);

/* ── Track column (artwork + info + slider + controls) ────── */

const TrackColumn = React.memo(
  ({ track, own, wide }: { track: Track; own: LyricsVideo | null; wide: boolean }) => {
    const { t } = useTranslation();
    const artwork500 = art(track.artwork_url, 't500x500');
    const artwork200 = art(track.artwork_url, 't200x200');
    const artistDisplay = useArtistDisplay(track);
    const displayTitle = useDisplayTitle(track);
    const [loaded, setLoaded] = useState(false);
    const [isSwitching, setIsSwitching] = useState(false);
    const [showFullArt, setShowFullArt] = useState(false);
    const switchTimerRef = useRef<number | null>(null);

    const prevUrlRef = useRef(track.artwork_url);
    if (prevUrlRef.current !== track.artwork_url) {
      prevUrlRef.current = track.artwork_url;
      setLoaded(false);
      setShowFullArt(false);
      if (artwork200 && artwork500 && artwork200 !== artwork500) {
        setIsSwitching(true);
      }
    }

    useEffect(() => {
      if (!isSwitching) return;
      if (switchTimerRef.current !== null) window.clearTimeout(switchTimerRef.current);
      switchTimerRef.current = window.setTimeout(() => {
        setIsSwitching(false);
        switchTimerRef.current = null;
      }, 900);
      return () => {
        if (switchTimerRef.current !== null) {
          window.clearTimeout(switchTimerRef.current);
          switchTimerRef.current = null;
        }
      };
    }, [isSwitching]);

    const videoPlace = useSettingsStore((s) => s.videoPlace);
    const visualizer = useSettingsStore((s) => s.lyricsVisualizer);
    const column = useRef<HTMLDivElement>(null);
    useGlide(column, wide);

    return (
      <div
        ref={column}
        className="mx-auto flex h-full min-h-0 w-full min-w-[320px] flex-col items-center justify-center gap-5 px-6 pb-8"
        // As large as the window lets it be with everything under it still in view.
        style={{ maxWidth: `calc(min(${wide ? 520 : 420}px, 100vh - 400px) + 48px)` }}
      >
        {/* In a low window the column keeps its width and only the cover gives way. */}
        <div className="relative w-full max-w-[max(96px,calc(100vh-400px))]">
          {visualizer && <Visualizer room={wide ? 150 : 88} />}
          <div className="relative group/art aspect-square w-full overflow-hidden rounded-[18px] shadow-[0_34px_70px_-22px_rgba(0,0,0,0.85)]">
            {artwork500 ? (
              <>
                <img
                  src={artwork200 || artwork500}
                  alt=""
                  decoding="async"
                  className={`absolute inset-0 w-full h-full object-cover transition-all duration-700 ease-[var(--ease-apple)] ${
                    isSwitching ? 'blur-2xl scale-125' : 'scale-110'
                  } ${loaded ? 'opacity-0' : 'opacity-100'}`}
                />
                <img
                  src={artwork500}
                  alt=""
                  decoding="async"
                  onLoad={() => {
                    setLoaded(true);
                    setIsSwitching(false);
                  }}
                  className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-700 ease-[var(--ease-apple)] ${loaded ? 'opacity-100' : 'opacity-0'}`}
                />
                <button
                  type="button"
                  onClick={() => setShowFullArt(true)}
                  className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 transition-opacity duration-300 group-hover/art:opacity-100 cursor-pointer outline-none"
                >
                  {/* Plain dim + one flat pill: no blur, so the cover stays sharp under the cursor. */}
                  <span className="flex h-10 items-center gap-2 rounded-full bg-black/60 px-4 text-[13px] font-semibold text-white shadow-[0_6px_20px_rgba(0,0,0,0.35)]">
                    <Eye size={16} />
                    {t('track.viewArtwork')}
                  </span>
                </button>
              </>
            ) : (
              <Sleeve name={track.title} />
            )}
            {videoPlace === 'cover' && (
              <TrackVideo key={track.urn} track={track} own={own} place="cover" />
            )}
          </div>
        </div>

        {showFullArt && artwork500 && (
          <ArtworkViewModal
            src={artwork500}
            title={displayTitle}
            subtitle={artistDisplay.primary}
            onClose={() => setShowFullArt(false)}
          />
        )}

        <div className="flex w-full items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate pb-0.5 text-[26px] font-bold leading-tight tracking-[-0.035em]">
              {displayTitle}
            </p>
            <p className="truncate text-[16px] text-white/65">
              {track.access === 'preview' && <span className="text-amber-400">Preview </span>}
              {artistDisplay.primary}
            </p>
          </div>
          <LikeButton
            key={track.urn}
            track={track}
            variant="always"
            size={24}
            className="-mr-2 h-11 w-11"
          />
        </div>

        <div className="flex w-full items-center gap-2">
          <ProgressTime part="played" />
          <ProgressSlider />
          <ProgressTime part="total" />
        </div>

        <Transport />
        <QuietRow track={track} />
      </div>
    );
  },
);

/* ── Plain lyrics ─────────────────────────────────────────── */

const PlainLyrics = React.memo(({ text, improving }: { text: string; improving: boolean }) => {
  const { t } = useTranslation();
  return (
    <>
      <div
        className="flex-1 overflow-y-auto scrollbar-hide px-12 py-16"
        style={{
          maskImage: 'linear-gradient(transparent 0%, black 10%, black 90%, transparent 100%)',
        }}
      >
        <div className="text-[22px] text-white/70 font-semibold whitespace-pre-wrap leading-loose tracking-tight">
          {plainVerses(text)}
        </div>
      </div>
      {improving && (
        <p role="status" className="lyrics-improving">
          <i aria-hidden="true" />
          {t('track.lyricsImproving')}
        </p>
      )}
    </>
  );
});

/* ── Manual search edit panel ─────────────────────────────── */

const ManualSearchPanel = React.memo(
  ({
    initialArtist,
    initialTitle,
    onCancel,
    onSubmit,
  }: {
    initialArtist: string;
    initialTitle: string;
    onCancel: () => void;
    onSubmit: (artist: string, title: string) => void;
  }) => {
    const { t } = useTranslation();
    const [artist, setArtist] = useState(initialArtist);
    const [title, setTitle] = useState(initialTitle);

    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 px-12 animate-fade-in-up">
        <h3 className="text-white/80 font-bold mb-2">{t('track.manualSearch')}</h3>
        <input
          value={artist}
          onChange={(e) => setArtist(e.target.value)}
          placeholder="Artist"
          autoFocus
          className="w-full max-w-[280px] ui-card px-4 py-2.5 rounded-xl text-white text-[14px] outline-none focus-visible:ring-1 focus-visible:ring-white/25 placeholder:text-white/30"
        />
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Title"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && artist.trim() && title.trim()) {
              onSubmit(artist.trim(), title.trim());
            }
          }}
          className="w-full max-w-[280px] ui-card px-4 py-2.5 rounded-xl text-white text-[14px] outline-none focus-visible:ring-1 focus-visible:ring-white/25 placeholder:text-white/30"
        />
        <div className="flex gap-3 mt-4">
          <button
            type="button"
            onClick={onCancel}
            className="px-5 py-2 rounded-full ui-icon text-[13px] font-medium text-white/62 hover:text-white cursor-pointer"
          >
            {t('common.back')}
          </button>
          <button
            type="button"
            disabled={!artist.trim() || !title.trim()}
            onClick={() => onSubmit(artist.trim(), title.trim())}
            className="px-6 py-2 rounded-full bar-control text-[13px] font-bold text-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {t('track.search')}
          </button>
        </div>
      </div>
    );
  },
);

/* ── Resizable split divider ──────────────────────────────── */

const SplitDivider = React.memo(
  ({
    splitRatio,
    onChange,
    layoutRef,
  }: {
    splitRatio: number;
    onChange: (ratio: number) => void;
    layoutRef: React.RefObject<HTMLDivElement | null>;
  }) => {
    const { t } = useTranslation();
    const [active, setActive] = useState(false);
    const draggingRef = useRef(false);
    const splitPercent = splitRatio * 100;

    useEffect(() => {
      if (!active) return;
      const prevCursor = document.body.style.cursor;
      const prevSelect = document.body.style.userSelect;
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      return () => {
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevSelect;
      };
    }, [active]);

    const updateFromX = (clientX: number) => {
      const layout = layoutRef.current;
      if (!layout) return;
      const rect = layout.getBoundingClientRect();
      if (rect.width <= 0) return;
      onChange(clampLyricsSplit((clientX - rect.left) / rect.width));
    };

    const stop = () => {
      draggingRef.current = false;
      setActive(false);
    };

    return (
      <div
        role="separator"
        aria-label={t('track.resizeLayout')}
        aria-orientation="vertical"
        aria-valuemin={Math.round(LYRICS_SPLIT_MIN * 100)}
        aria-valuemax={Math.round(LYRICS_SPLIT_MAX * 100)}
        aria-valuenow={Math.round(splitPercent)}
        tabIndex={0}
        className="group/splitter absolute top-0 bottom-0 z-20 w-6 -translate-x-1/2 touch-none cursor-col-resize outline-none"
        style={{ left: `${splitPercent}%` }}
        onPointerDown={(event) => {
          event.preventDefault();
          draggingRef.current = true;
          setActive(true);
          event.currentTarget.setPointerCapture(event.pointerId);
          updateFromX(event.clientX);
        }}
        onDoubleClick={(event) => {
          event.preventDefault();
          draggingRef.current = false;
          setActive(false);
          onChange(LYRICS_SPLIT_DEFAULT);
        }}
        onPointerMove={(event) => {
          if (!draggingRef.current) return;
          updateFromX(event.clientX);
        }}
        onPointerUp={stop}
        onPointerCancel={stop}
        onLostPointerCapture={stop}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') {
            event.preventDefault();
            onChange(clampLyricsSplit(splitRatio - LYRICS_SPLIT_KEYBOARD_STEP));
          } else if (event.key === 'ArrowRight') {
            event.preventDefault();
            onChange(clampLyricsSplit(splitRatio + LYRICS_SPLIT_KEYBOARD_STEP));
          }
        }}
      >
        {/* Invisible until hovered: a short pill that brightens while dragging. */}
        <div
          className={`absolute left-1/2 top-1/2 h-12 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors duration-150 ${
            active ? 'bg-white/60' : 'bg-transparent group-hover/splitter:bg-white/25'
          }`}
        />
      </div>
    );
  },
);

/* ── The text, or why there is none ──────────────────────── */

const LyricsPane = React.memo(({ track, lyrics }: { track: Track; lyrics: LyricsState }) => {
  const { t } = useTranslation();
  const wordMode = useSettingsStore((s) => s.lyricsWordMode);

  if (lyrics.searching) {
    return (
      <ManualSearchPanel
        initialArtist={lyrics.guess.artist}
        initialTitle={lyrics.guess.title}
        onCancel={lyrics.stopSearch}
        onSubmit={(artist, title) => lyrics.search({ artist, title })}
      />
    );
  }
  if (lyrics.loading) {
    return (
      <div className="lyrics-wait" role="status" aria-label={t('track.lyricsLoading')}>
        {[62, 84, 46, 73, 55].map((width, i) => (
          <div
            key={width}
            className="skeleton-shimmer"
            style={{ width: `${width}%`, '--turn': i } as React.CSSProperties}
          />
        ))}
      </div>
    );
  }
  if (lyrics.synced || lyrics.plain) {
    return (
      <>
        {lyrics.synced ? (
          <SyncedLyrics
            lines={lyrics.synced}
            byWord={wordMode}
            onPick={lyrics.marks ? lyrics.markShown : undefined}
            next={lyrics.nextAt}
          />
        ) : (
          <PlainLyrics text={lyrics.plain ?? ''} improving={lyrics.improving && !lyrics.tuning} />
        )}
        {lyrics.tuning && <LyricsTuner track={track} lyrics={lyrics} />}
      </>
    );
  }
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-12 text-center">
      <MicVocal size={52} className="text-white opacity-30" />
      <p className="mt-5 text-[20px] font-semibold tracking-[-0.02em]">
        {t('track.lyricsNotFound')}
      </p>
      <p className="mt-1.5 max-w-[320px] text-[14px] leading-relaxed text-white/65">
        {t('track.lyricsNotFoundHint')}
      </p>
      <Button onClick={lyrics.startSearch} icon={<Search size={17} />} className="mt-5 px-5">
        {lyrics.renamed ? t('track.editInfoActive') : t('track.lyricsOther')}
      </Button>
    </div>
  );
});

/* ── Lyrics Panel (fullscreen) ────────────────────────────── */

export const LyricsPanel = React.memo(() => {
  // Hydrate currentTrack artist metadata if missing (catches tracks from any source)
  useCurrentTrackHydration();
  const open = useLyricsStore((s) => s.open);
  const track = usePlayerStore((s) => s.currentTrack);
  const leaving = useLeaving<HTMLDivElement>(open);
  return leaving.there && track ? <OpenPanel track={track} motion={leaving.props} /> : null;
});

type Motion = ReturnType<typeof useLeaving<HTMLDivElement>>['props'];

const OpenPanel = React.memo(({ track, motion }: { track: Track; motion: Motion }) => {
  const close = useLyricsStore((s) => s.close);
  const tab = useLyricsStore((s) => s.tab);
  const rightPanelOpen = useLyricsStore((s) => s.rightPanelOpen);
  const openPanel = useLyricsStore((s) => s.openPanel);
  const toggleRightPanel = useLyricsStore((s) => s.toggleRightPanel);
  const splitRatio = useLyricsStore((s) => s.splitRatio);
  const setSplitRatio = useLyricsStore((s) => s.setSplitRatio);
  const { t } = useTranslation();
  const splitLayoutRef = useRef<HTMLDivElement>(null);
  const videoPlace = useSettingsStore((s) => s.videoPlace);
  const lyrics = useLyrics(track);
  const own = useOwnVideo(track.urn);

  const splitPercent = splitRatio * 100;
  /** Without words there is nothing to stand beside the cover. */
  const side = rightPanelOpen && (tab === 'comments' || !lyrics.wordless || lyrics.searching);
  const panelLabel = side ? t('track.hidePanel') : t('track.showPanel');

  return (
    <div
      {...motion}
      className="curtain fixed inset-0 z-[60] flex flex-col overflow-hidden bg-[#08080a] text-white"
    >
      <CoverFlow artwork={art(track.artwork_url, 't200x200')} />
      {videoPlace === 'background' && !own.busy && (
        <TrackVideo key={track.urn} track={track} own={own.clip} place="background" />
      )}

      <header
        className={`relative z-20 flex items-center justify-between gap-4 pt-4 pr-5 pb-2 ${isMac() ? 'pl-[92px]' : 'pl-6'}`}
        data-tauri-drag-region
      >
        <Segmented
          // With the side closed neither is chosen; a click on one opens it again.
          value={rightPanelOpen ? tab : ('' as LyricsPanelTab)}
          options={[
            { id: 'lyrics', label: t(lyrics.wordless ? 'track.wordless' : 'track.lyrics') },
            { id: 'comments', label: t('track.comments') },
          ]}
          onChange={(next) => openPanel({ tab: next, rightPanelOpen: true })}
        />
        <div className="flex items-center gap-0.5">
          {rightPanelOpen && tab === 'lyrics' && lyrics.text && (
            <Button
              kind="quiet"
              onClick={lyrics.tuning ? lyrics.stopTuning : lyrics.startTuning}
              aria-pressed={lyrics.tuning}
              title={t('track.lyricsTune')}
              aria-label={t('track.lyricsTune')}
              className={lyrics.tuning ? 'text-white' : 'text-white/60'}
              icon={<MicVocal size={20} />}
            />
          )}
          <PanelMenu
            track={track}
            lyrics={rightPanelOpen && tab === 'lyrics' ? lyrics : null}
            own={own}
          />
          <Button
            kind="quiet"
            onClick={() =>
              !side && lyrics.wordless
                ? openPanel({ tab: 'comments', rightPanelOpen: true })
                : toggleRightPanel()
            }
            title={panelLabel}
            aria-label={panelLabel}
            className="text-white/60"
            icon={<PanelRight size={20} />}
          />
          <Button
            kind="quiet"
            onClick={close}
            title={t('track.videoClosePanel')}
            aria-label={t('track.videoClosePanel')}
            className="text-white/60"
            icon={<X size={20} />}
          />
        </div>
      </header>

      <div
        ref={splitLayoutRef}
        className="relative z-10 grid flex-1 min-h-0"
        style={{
          isolation: 'isolate',
          gridTemplateColumns: side ? `${splitPercent}% ${100 - splitPercent}%` : '100%',
        }}
      >
        <div className="min-w-0 min-h-0">
          <TrackColumn track={track} own={own.clip} wide={!side} />
        </div>

        {side && (
          <>
            <SplitDivider
              splitRatio={splitRatio}
              onChange={setSplitRatio}
              layoutRef={splitLayoutRef}
            />
            <div className="lyrics-side min-w-0 min-h-0 flex flex-col relative">
              {tab === 'comments' ? (
                <CommentsRail key={track.urn} trackUrn={track.urn} />
              ) : (
                <LyricsPane key={track.urn} track={track} lyrics={lyrics} />
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
});
