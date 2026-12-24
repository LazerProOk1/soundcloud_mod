/**
 * The player over the whole window, opened from the cover in the player bar. The app steps aside
 * (`fs-open` on <html>, index.css) and what stays is the light of the window with the ribbon, now
 * behind the big cover.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { handlePrev } from '../../lib/audio';
import { landCover } from '../../lib/cover-flight';
import { art } from '../../lib/formatters';
import { SkipBack, SkipForward, X } from '../../lib/icons';
import { keepTrackLight } from '../../lib/scene';
import { useArtistDisplay, useDisplayTitle } from '../../lib/track-display';
import { type Track, usePlayerStore } from '../../stores/player';
import { useSettingsStore } from '../../stores/settings';
import {
  LyricsBtn,
  ProgressSlider,
  ProgressTime,
  RepeatBtn,
  ShuffleBtn,
} from '../layout/NowPlayingBar';
import { Button } from '../ui/Button';
import { IceIcon } from '../ui/IceIcon';
import { Sleeve } from '../ui/Sleeve';
import { LikeButton } from './LikeButton';
import { TrackVideo } from './lyrics/TrackVideo';
import { LyricNow } from './soundwave/lyric-now';
import { useWaveStage } from './soundwave/wave-stage';

/* ── Inner content (track guaranteed non-null) ──────────────── */

interface FsContentProps {
  track: Track;
  visible: boolean;
  onClose: () => void;
}

const FsContent = React.memo(({ track, visible, onClose }: FsContentProps) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const next = usePlayerStore((s) => s.next);
  const videoPlace = useSettingsStore((s) => s.videoPlace);

  const [stage, setStage] = useState<HTMLElement | null>(null);
  useWaveStage(visible ? stage : null, isPlaying);
  useEffect(() => (visible ? keepTrackLight() : undefined), [visible]);
  useEffect(() => landCover('.fs-player [data-cover-target]'), []);

  const artworkLg = art(track.artwork_url, 't500x500');
  const artistDisplay = useArtistDisplay(track);
  const displayTitle = useDisplayTitle(track);

  const artistTarget = track.enrichment?.primary_artist?.id
    ? `/artist/${encodeURIComponent(track.enrichment.primary_artist.id)}`
    : track.user?.urn
      ? `/user/${encodeURIComponent(track.user.urn)}`
      : null;

  const navigateAndClose = useCallback(
    (path: string) => {
      navigate(path);
      onClose();
    },
    [navigate, onClose],
  );

  return createPortal(
    <div
      data-open={visible}
      className="fs-player fixed inset-0 z-[9000] flex flex-col items-center justify-center overflow-hidden"
    >
      {visible && videoPlace === 'background' && (
        <TrackVideo key={track.urn} track={track} place="background" />
      )}
      <div className="absolute top-5 right-5 z-20 flex items-center gap-0.5">
        <Button
          kind="quiet"
          onClick={onClose}
          title={t('kb.close')}
          aria-label={t('kb.close')}
          className="text-white/62"
          icon={<X size={20} />}
        />
      </div>

      {/* ── Content ────────────────────────────────────────────── */}
      <div className="fs-rise relative z-10 flex flex-col items-center gap-6 w-full max-w-[calc(min(440px,100vh_-_440px)+48px)] min-w-[368px] px-6">
        <div ref={setStage} className="aspect-square w-full shrink-0">
          <div data-cover-target className="deck-face">
            {artworkLg ? (
              <img
                key={track.urn}
                src={artworkLg}
                alt={track.title}
                className="h-full w-full object-cover"
                decoding="async"
              />
            ) : (
              <Sleeve name={track.title} />
            )}
            {visible && videoPlace === 'cover' && (
              <TrackVideo key={track.urn} track={track} place="cover" />
            )}
          </div>
        </div>

        <div className="flex w-full items-center gap-4">
          <div className="min-w-0 flex-1">
            <p
              className="truncate pb-1 text-[32px] font-bold leading-tight tracking-[-0.04em] text-white cursor-pointer"
              onClick={() => navigateAndClose(`/track/${encodeURIComponent(track.urn)}`)}
            >
              {displayTitle}
            </p>
            <p
              className={`truncate text-[17px] text-white/62 ${
                artistTarget ? 'cursor-pointer hover:text-white' : ''
              }`}
              onClick={artistTarget ? () => navigateAndClose(artistTarget) : undefined}
            >
              {artistDisplay.primary}
            </p>
          </div>
          <LikeButton
            track={track}
            variant="always"
            size={26}
            className="-mr-3 h-12 w-12"
            title={t('tray.like')}
          />
        </div>

        <div className="flex w-full items-center gap-2">
          <ProgressTime part="played" />
          <ProgressSlider />
          <ProgressTime part="total" />
        </div>

        <div className="flex w-full items-center justify-between">
          <ShuffleBtn />
          <button
            type="button"
            onClick={handlePrev}
            className="ui-icon flex h-14 w-14 items-center justify-center rounded-full text-white/85 hover:text-white cursor-pointer"
          >
            <SkipBack size={30} fill="currentColor" />
          </button>
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? t('track.pause') : t('track.play')}
            className="play-fab ui-primary flex h-[72px] w-[72px] items-center justify-center rounded-full cursor-pointer"
          >
            <IceIcon name={isPlaying ? 'pause' : 'play'} size={34} solid />
          </button>
          <button
            type="button"
            onClick={next}
            className="ui-icon flex h-14 w-14 items-center justify-center rounded-full text-white/85 hover:text-white cursor-pointer"
          >
            <SkipForward size={30} fill="currentColor" />
          </button>
          <RepeatBtn />
        </div>

        {/* The line being sung opens the whole text; so does the button when there is none. */}
        <div className="flex h-10 w-full items-center justify-center gap-2" onClick={onClose}>
          <LyricNow track={track} />
          <LyricsBtn />
        </div>
      </div>
    </div>,
    document.body,
  );
});

/* ── FullscreenPlayer (outer, manages mount/unmount) ────────── */

interface FullscreenPlayerProps {
  open: boolean;
  onClose: () => void;
}

export const FullscreenPlayer = React.memo(({ open, onClose }: FullscreenPlayerProps) => {
  const currentTrack = usePlayerStore((s) => s.currentTrack);

  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (open) {
      setMounted(true);
      requestAnimationFrame(() => requestAnimationFrame(() => setVisible(true)));
    } else {
      setVisible(false);
      closeTimerRef.current = setTimeout(() => setMounted(false), 420);
    }
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, [open]);

  useEffect(() => {
    document.documentElement.classList.toggle('fs-open', visible);
    return () => document.documentElement.classList.remove('fs-open');
  }, [visible]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.code === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!mounted || !currentTrack) return null;

  return <FsContent track={currentTrack} visible={visible} onClose={onClose} />;
});
