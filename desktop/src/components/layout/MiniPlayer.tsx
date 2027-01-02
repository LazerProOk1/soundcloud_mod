/**
 * The window shrunk to a card that stays over other programs. The cover lights it the way it lights
 * the lyrics; under the controls runs the line being sung, or the whole text.
 */

import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { IconName } from '../../ice/index.js';
import { getCurrentTime, getDuration, handlePrev, seek } from '../../lib/audio';
import { useCurrentTrackHydration } from '../../lib/hooks';
import { SkipBack, SkipForward } from '../../lib/icons';
import { useTrackCover } from '../../lib/track-cover';
import { getArtistDisplay, getDisplayTitle } from '../../lib/track-display';
import { useMiniPlayerStore } from '../../stores/mini-player';
import { type Track, usePlayerStore } from '../../stores/player';
import { useTrackLight } from '../DynamicBackground/useTrackLight';
import { LikeButton } from '../music/LikeButton';
import { CoverFlow } from '../music/lyrics/CoverFlow';
import { SyncedLyrics } from '../music/lyrics/SyncedLyrics';
import { useLyrics } from '../music/lyrics/useLyrics';
import { IceIcon } from '../ui/IceIcon';
import { Sleeve } from '../ui/Sleeve';
import { ProgressSlider, ProgressTime } from './NowPlayingBar';
import './mini-player.css';

const Quiet = ({
  icon,
  label,
  onClick,
  on,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  on?: boolean;
}) => (
  <button
    type="button"
    onClick={onClick}
    title={label}
    aria-label={label}
    aria-pressed={on}
    className={`ui-icon -mx-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full cursor-pointer ${on ? 'text-white' : 'text-white/60 hover:text-white'}`}
  >
    <IceIcon name={icon} size={17} />
  </button>
);

/** Without a timed text: what plays after this one. */
const NextUp = React.memo(function NextUp({
  loading,
  wordless,
}: {
  loading: boolean;
  wordless: boolean;
}) {
  const { t } = useTranslation();
  const next = usePlayerStore((s) => s.queue[s.queueIndex + 1]);
  if (loading) return <p className="mini-next text-white/55">{t('track.lyricsLoading')}</p>;
  if (!next)
    return (
      <p className="mini-next text-white/55">
        {t(wordless ? 'track.wordless' : 'track.lyricsNotFound')}
      </p>
    );
  return (
    <button
      type="button"
      onClick={() => usePlayerStore.getState().next()}
      className="mini-next cursor-pointer text-left"
    >
      <span className="block text-[12px] text-white/60">{t('window.nextUp')}</span>
      <span className="block truncate text-[15px] font-semibold text-white">
        {getDisplayTitle(next)}
        <span className="font-normal text-white/60">
          {'  '}
          {getArtistDisplay(next).primary}
        </span>
      </span>
    </button>
  );
});

const Words = React.memo(function Words({ track, whole }: { track: Track; whole: boolean }) {
  const lyrics = useLyrics(track);
  if (lyrics.synced)
    return (
      <div className={whole ? 'mini-text' : 'mini-line'}>
        <SyncedLyrics lines={lyrics.synced} byWord small still={lyrics.still} />
      </div>
    );
  if (whole && lyrics.plain)
    return (
      <div className="mini-text">
        <p className="lyrics-scroll scrollbar-hide whitespace-pre-wrap text-[16px] leading-relaxed text-white/75">
          {lyrics.plain}
        </p>
      </div>
    );
  return <NextUp loading={lyrics.loading} wordless={lyrics.wordless} />;
});

/** The wheel over the controls is the volume; the number is shown while it turns. */
function useVolumeWheel(ref: React.RefObject<HTMLElement | null>) {
  const [volume, setVolume] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const turn = (event: WheelEvent) => {
      event.preventDefault();
      const player = usePlayerStore.getState();
      const next = Math.min(100, Math.max(0, player.volume - Math.sign(event.deltaY) * 2));
      player.setVolume(next);
      setVolume(Math.round(next));
      clearTimeout(timer);
      timer = setTimeout(setVolume, 900, null);
    };
    el.addEventListener('wheel', turn, { passive: false });
    return () => {
      el.removeEventListener('wheel', turn);
      clearTimeout(timer);
    };
  }, [ref]);
  return volume;
}

function useMiniKeys(exit: () => Promise<void>) {
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const player = usePlayerStore.getState();
      const acts: Record<string, () => void> = {
        Space: player.togglePlay,
        ArrowRight: () => seek(Math.min(getCurrentTime() + 5, getDuration())),
        ArrowLeft: () => seek(Math.max(getCurrentTime() - 5, 0)),
        ArrowUp: () => player.setVolume(Math.min(100, player.volume + 5)),
        ArrowDown: () => player.setVolume(Math.max(0, player.volume - 5)),
        KeyN: player.next,
        KeyP: handlePrev,
        Escape: () => void exit(),
      };
      const act = acts[event.code];
      if (!act || event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      act();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [exit]);
}

export const MiniPlayer = React.memo(function MiniPlayer() {
  const { t } = useTranslation();
  useCurrentTrackHydration();
  const track = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const next = usePlayerStore((s) => s.next);
  const mode = useMiniPlayerStore((s) => s.mode);
  const nextMode = useMiniPlayerStore((s) => s.nextMode);
  const exit = useMiniPlayerStore((s) => s.exit);
  const head = useRef<HTMLDivElement>(null);
  const volume = useVolumeWheel(head);
  useMiniKeys(exit);
  const artwork = useTrackCover(track, 't300x300');
  useTrackLight(artwork);

  const step =
    'ui-icon flex h-9 w-9 items-center justify-center rounded-full text-white/85 hover:text-white cursor-pointer';
  return (
    <div className="mini-player" data-mode={mode}>
      <CoverFlow artwork={artwork} />
      <div ref={head} className="relative shrink-0" data-tauri-drag-region>
        <div className="flex items-center gap-3 px-3.5 pt-3.5" data-tauri-drag-region>
          <button
            type="button"
            onClick={() => void exit()}
            title={t('window.exitMiniPlayer')}
            aria-label={t('window.exitMiniPlayer')}
            className="mini-cover cursor-pointer"
          >
            {artwork ? (
              <img key={artwork} src={artwork} alt="" draggable={false} />
            ) : (
              track && <Sleeve name={track.title} />
            )}
            <span className="mini-cover-back">
              <IceIcon name="expand" size={18} />
            </span>
          </button>
          <div className="pointer-events-none min-w-0 flex-1">
            <p className="truncate text-[16px] leading-tight font-bold tracking-[-0.02em]">
              {track ? getDisplayTitle(track) : t('window.nothingPlays')}
            </p>
            <p className="mt-0.5 truncate text-[13px] text-white/65">
              {volume === null
                ? track && getArtistDisplay(track).primary
                : t('window.volumeNow', { volume })}
            </p>
          </div>
          <Quiet
            icon="lyrics"
            label={t(`window.miniMode.${mode}`)}
            on={mode !== 'bar'}
            onClick={() => void nextMode()}
          />
          {track && (
            <LikeButton
              key={track.urn}
              track={track}
              variant="always"
              size={18}
              className="-mx-2 h-8 w-8"
            />
          )}
          <Quiet icon="expand" label={t('window.exitMiniPlayer')} onClick={() => void exit()} />
        </div>
        <div className="flex items-center gap-1 px-3 pt-1.5 pb-2" data-tauri-drag-region>
          <button
            type="button"
            onClick={handlePrev}
            className={step}
            aria-label={t('tray.previous')}
          >
            <SkipBack size={18} fill="currentColor" />
          </button>
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? t('track.pause') : t('track.play')}
            className="play-fab ui-primary flex h-10 w-10 shrink-0 items-center justify-center rounded-full cursor-pointer"
          >
            <IceIcon name={isPlaying ? 'pause' : 'play'} size={20} solid />
          </button>
          <button type="button" onClick={next} className={step} aria-label={t('tray.next')}>
            <SkipForward size={18} fill="currentColor" />
          </button>
          <ProgressTime part="played" />
          <ProgressSlider />
          <ProgressTime part="total" />
        </div>
      </div>
      {mode !== 'bar' && track && <Words key={track.urn} track={track} whole={mode === 'text'} />}
    </div>
  );
});
