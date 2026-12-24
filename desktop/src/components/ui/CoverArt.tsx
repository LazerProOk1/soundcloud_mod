import type React from 'react';
import { useTranslation } from 'react-i18next';
import { IceIcon } from './IceIcon';
import { PlayingMark } from './PlayingMark';
import { Sleeve } from './Sleeve';

interface CoverArtProps {
  src: string | null | undefined;
  /** The name of what is on the cover; a missing picture is printed from it. */
  alt: string;
  round?: boolean;
  /** What lies over the picture: badges, buttons, `PlayPip`. */
  children?: React.ReactNode;
}

/** A cover of a card. Pointed at (`group` on the card), it rises and lights the page under it. */
export function CoverArt({ src, alt, round, children }: CoverArtProps) {
  return (
    <div className={`cover-art ${round ? 'is-round' : ''}`}>
      {src && <img src={src} alt="" aria-hidden loading="lazy" className="cover-art-light" />}
      <div className="cover-art-face">
        {src ? (
          <img src={src} alt={alt} loading="lazy" decoding="async" />
        ) : (
          <Sleeve name={alt} round={round} />
        )}
        {children}
      </div>
    </div>
  );
}

/** The play button in the corner of a cover; while its music plays it stays and moves. */
export function PlayPip({
  playing,
  onClick,
}: {
  playing: boolean;
  onClick: (e: React.MouseEvent) => void;
}) {
  const { t } = useTranslation();
  const label = playing ? t('track.pause') : t('track.play');
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`play-pip ui-primary ${playing ? 'is-playing' : ''}`}
    >
      {playing && <PlayingMark playing />}
      <IceIcon name={playing ? 'pause' : 'play'} size={22} solid />
    </button>
  );
}
