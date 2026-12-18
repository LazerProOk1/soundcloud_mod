/** Fullscreen listening surface: artwork, one transport, and an intentional exit. */
import * as Dialog from '@radix-ui/react-dialog';
import React, { useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { rgbToCss, useArtworkColor } from '../../hooks/useArtworkColor';
import { handlePrev } from '../../lib/audio';
import { art } from '../../lib/formatters';
import { pauseBlack22, playBlack22, SkipBack, SkipForward, X } from '../../lib/icons';
import { useArtistDisplay, useDisplayTitle } from '../../lib/track-display';
import { useLyricsStore } from '../../stores/lyrics';
import { type Track, usePlayerStore } from '../../stores/player';
import { ProgressSlider, ProgressTime } from '../layout/NowPlayingBar';
import { PopIcon } from '../ui/PopIcon';
import { LikeButton } from './LikeButton';
import { LiveSpectrumCanvas } from './LiveSpectrumCanvas';

/* ── Inner content (track guaranteed non-null) ──────────────── */

interface FsContentProps {
  track: Track;
  onClose: () => void;
}

const FsContent = React.memo(({ track, onClose }: FsContentProps) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const openLyricsPanel = useLyricsStore((s) => s.openPanel);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const next = usePlayerStore((s) => s.next);

  const artworkLg = art(track.artwork_url, 't500x500');
  const colors = useArtworkColor(artworkLg);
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

  const opener = useRef<HTMLElement | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Content
          className="studio-dialog studio-full-player fixed inset-0 z-[70] overflow-y-auto"
          style={
            {
              '--full-paper': colors ? rgbToCss(colors.dominant, 0.18) : 'transparent',
            } as React.CSSProperties
          }
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            opener.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null;
            closeButton.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            if (useLyricsStore.getState().open) event.preventDefault();
            else if (opener.current?.isConnected) {
              event.preventDefault();
              opener.current.focus();
            }
          }}
        >
          <Dialog.Title className="sr-only">{t('nowPlaying.title')}</Dialog.Title>
          <Dialog.Close asChild>
            <button
              type="button"
              ref={closeButton}
              aria-label={t('kb.close')}
              className="studio-control studio-square absolute top-4 right-4 z-20"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </Dialog.Close>
          <div className="studio-full-layout">
            <div className="studio-full-art">
              {artworkLg ? (
                <img
                  src={artworkLg}
                  alt={track.title}
                  className="w-full h-full object-cover"
                  decoding="async"
                />
              ) : (
                <div className="w-full h-full bg-white/[0.06]" />
              )}
            </div>

            <div className="studio-full-copy">
              <h2>
                <button
                  type="button"
                  onClick={() => navigateAndClose(`/track/${encodeURIComponent(track.urn)}`)}
                >
                  {displayTitle}
                </button>
              </h2>
              {artistTarget ? (
                <button
                  type="button"
                  className="studio-full-credit"
                  onClick={() => navigateAndClose(artistTarget)}
                >
                  {artistDisplay.primary}
                </button>
              ) : (
                <p className="studio-full-credit">{artistDisplay.primary}</p>
              )}
              <div className="studio-full-timeline">
                {isPlaying && <LiveSpectrumCanvas active bars={36} height={16} />}
                <ProgressSlider />
                <ProgressTime />
              </div>

              {/* Playback controls */}
              <div className="studio-actions">
                <button
                  type="button"
                  onClick={handlePrev}
                  aria-label={t('kb.prevTrack')}
                  className="studio-control studio-square"
                >
                  <SkipBack size={22} fill="currentColor" />
                </button>

                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={t(isPlaying ? 'track.pause' : 'track.play')}
                  className="studio-control studio-cta studio-square"
                >
                  <PopIcon on={isPlaying}>{isPlaying ? pauseBlack22 : playBlack22}</PopIcon>
                </button>

                <button
                  type="button"
                  onClick={next}
                  aria-label={t('kb.nextTrack')}
                  className="studio-control studio-square"
                >
                  <SkipForward size={22} fill="currentColor" />
                </button>
              </div>

              <div className="studio-actions studio-full-extra">
                <LikeButton
                  track={track}
                  variant="always"
                  size={18}
                  className="studio-control studio-square"
                  aria-label={t('tray.like')}
                />
                <button
                  type="button"
                  onClick={() => {
                    openLyricsPanel({ tab: 'lyrics', rightPanelOpen: true });
                    onClose();
                  }}
                  className="studio-control"
                >
                  {t('player.openLyrics')}
                </button>
              </div>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
});

interface FullscreenPlayerProps {
  open: boolean;
  onClose: () => void;
}

export const FullscreenPlayer = React.memo(({ open, onClose }: FullscreenPlayerProps) => {
  const track = usePlayerStore((s) => s.currentTrack);
  return open && track ? <FsContent track={track} onClose={onClose} /> : null;
});
