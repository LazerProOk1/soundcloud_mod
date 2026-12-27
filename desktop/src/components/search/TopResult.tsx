import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { art, fc, formOf } from '../../lib/formatters';
import { useSearchUsers } from '../../lib/hooks';
import { useTrackCover } from '../../lib/track-cover';
import { getArtistTarget, useArtistDisplay, useDisplayTitle } from '../../lib/track-display';
import { useTrackPlay } from '../../lib/useTrackPlay';
import type { Track } from '../../stores/player';
import { LikeButton } from '../music/LikeButton';
import { Button } from '../ui/Button';
import { CoverArt } from '../ui/CoverArt';
import { IceIcon } from '../ui/IceIcon';
import { LetterAvatar } from '../ui/LetterAvatar';

const PEOPLE = 4;

/** The people of the same query, next to the best track: a name is typed as often as a song. */
function People({ query }: { query: string }) {
  const { t } = useTranslation();
  const people = useSearchUsers(query).users.slice(0, PEOPLE);
  if (people.length === 0) return null;
  return (
    <ul className="top-people" aria-label={t('search.users')}>
      {people.map((user) => (
        <li key={user.urn}>
          <Link to={`/user/${encodeURIComponent(user.urn)}`} className="group">
            <LetterAvatar
              name={user.username}
              src={art(user.avatar_url, 't200x200')}
              className="h-12 w-12 shrink-0"
            />
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-semibold text-white">
                {user.username}
              </span>
              <span className="block truncate text-[13px] text-white/62">
                {fc(user.followers_count)}{' '}
                {t('user.statFollowers', { count: formOf(user.followers_count ?? 0) })}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The first find, large: most searches end with it. */
export function TopResult({
  track,
  queue,
  query,
}: {
  track: Track;
  queue: Track[];
  query: string;
}) {
  const { t } = useTranslation();
  const title = useDisplayTitle(track);
  const artist = useArtistDisplay(track);
  const cover = useTrackCover(track, 't300x300');
  const target = getArtistTarget(track);
  const { isThisPlaying, togglePlay } = useTrackPlay(track, queue);
  return (
    <section className="top-result">
      <div className="top-track group">
        <Link to={`/track/${encodeURIComponent(track.urn)}`} className="top-cover">
          <CoverArt src={cover} alt={title} />
        </Link>
        <div className="min-w-0 flex-1">
          <Link
            to={`/track/${encodeURIComponent(track.urn)}`}
            className="top-title"
            data-long={title.length > 24 || undefined}
          >
            {title}
          </Link>
          {target ? (
            <Link to={target} className="top-artist">
              {artist.primary}
            </Link>
          ) : (
            <span className="top-artist">{artist.primary}</span>
          )}
          <div className="mt-5 flex items-center gap-2">
            <Button
              kind="main"
              className="px-6"
              onClick={togglePlay}
              icon={<IceIcon name={isThisPlaying ? 'pause' : 'play'} size={20} solid />}
            >
              {t(isThisPlaying ? 'track.pause' : 'track.play')}
            </Button>
            <LikeButton track={track} />
          </div>
        </div>
      </div>
      <People query={query} />
    </section>
  );
}
