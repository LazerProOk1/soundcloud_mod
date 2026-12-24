import { useTranslation } from 'react-i18next';
import { IceIcon } from './IceIcon';

/** The big round play / pause button of list and album pages; play flows into pause and back. */
export function PlayFab({
  playing,
  disabled,
  onClick,
}: {
  playing: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  const label = playing ? t('track.pause') : t('track.play');
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className="play-fab ui-primary flex h-14 w-14 shrink-0 items-center justify-center rounded-full cursor-pointer"
    >
      <IceIcon name={playing ? 'pause' : 'play'} size={26} solid />
    </button>
  );
}
