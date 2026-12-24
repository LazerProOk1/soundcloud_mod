import { useTranslation } from 'react-i18next';
import { useCacheKind } from '../../lib/cache-kind';
import { ArrowDownToLine } from '../../lib/icons';

/**
 * Marks a track that plays without the network. Saved for offline it is a green disc; one that only
 * lies in the temporary cache, where the limit may clean it out, has the bare arrow.
 */
export function CacheBadge({
  urn,
  size = 14,
  onCover,
}: {
  urn: string;
  size?: number;
  /** Lies on artwork: the bare arrow then needs a ground. */
  onCover?: boolean;
}) {
  const { t } = useTranslation();
  const kind = useCacheKind(urn);
  if (!kind) return null;
  const saved = kind === 'liked';
  const look = saved ? 'bg-emerald-400 text-black' : onCover ? 'bg-black/55 text-white' : '';
  return (
    <span
      title={t(saved ? 'offline.cachedBadge' : 'offline.tempCachedBadge')}
      className={`grid shrink-0 place-items-center rounded-full ${look}`}
      style={{ width: size, height: size }}
    >
      <ArrowDownToLine size={look ? Math.round(size * 0.72) : size} />
    </span>
  );
}
