import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Avatar } from '../ui/Avatar';
import type { AlbumArtist } from './types';

const ROLE: Record<string, string> = {
  primary: 'album.primaryArtist',
  featured: 'album.featured',
  remixer: 'album.remixer',
  producer: 'album.producer',
};

/** Everyone on the album besides the one in its header. */
export const AlbumCast = memo(function AlbumCast({ artists }: { artists: AlbumArtist[] }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  if (artists.length === 0) return null;
  return (
    <section>
      <h2 className="mb-4 text-[24px] font-bold tracking-[-0.03em] text-white">
        {t('album.cast')}
      </h2>
      <div className="-mx-3 flex flex-wrap gap-x-2 gap-y-1">
        {artists.map((artist) => (
          <button
            key={`${artist.id}-${artist.role}`}
            type="button"
            onClick={() => navigate(`/artist/${encodeURIComponent(artist.id)}`)}
            className="flex max-w-full cursor-pointer items-center gap-3.5 rounded-full py-2 pr-6 pl-3 text-left transition-colors hover:bg-white/[0.08]"
          >
            <Avatar src={artist.avatar_url} alt="" name={artist.name} size={52} />
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-semibold text-white">
                {artist.name}
              </span>
              <span className="block text-[13px] text-white/70">
                {ROLE[artist.role] ? t(ROLE[artist.role]) : artist.role}
              </span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
});
