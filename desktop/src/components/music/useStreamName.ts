import { useTranslation } from 'react-i18next';
import { usePlayerStore } from '../../stores/player';

/** The format of the sound that plays, in words: "AAC, 160 kbit/s"; null while it is unknown. */
export function useStreamName(): string | null {
  const { t } = useTranslation();
  const stream = usePlayerStore((s) => s.stream);
  if (!stream?.codec) return null;
  if (!stream.kbps) return stream.codec;
  return t('player.streamFormat', { codec: stream.codec, kbps: stream.kbps });
}
