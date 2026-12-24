import { useTranslation } from 'react-i18next';
import { allowArtist, blockArtist } from '../../lib/block-artist';
import { type BlockedArtist, isArtistBlocked } from '../../lib/blocked-artists';
import { UserX } from '../../lib/icons';
import { useLibraryLocalStore } from '../../stores/library-local';
import { Button } from '../ui/Button';

/** Keeps an artist out of the wave and the picks, or lets them back in. */
export function BlockArtistBtn({ artist }: { artist: BlockedArtist }) {
  const { t } = useTranslation();
  const blocked = useLibraryLocalStore((s) => isArtistBlocked(s.blockedArtists, artist.ids));
  const label = t(blocked ? 'blocked.allow' : 'blocked.block');
  return (
    <Button
      title={label}
      aria-label={label}
      aria-pressed={blocked}
      icon={<UserX size={18} />}
      onClick={() => (blocked ? allowArtist(artist.ids, artist.name) : blockArtist(artist))}
    >
      {blocked && t('blocked.badge')}
    </Button>
  );
}
