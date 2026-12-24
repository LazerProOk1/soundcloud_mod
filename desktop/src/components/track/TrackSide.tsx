import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { cancelPreload, preloadTrack } from '../../lib/audio';
import { art, dur, fc, formOf } from '../../lib/formatters';
import { useRelatedTracks, useTrackFavoriters, useUser } from '../../lib/hooks';
import { useArtistDisplay, useDisplayTitle } from '../../lib/track-display';
import { openTrackMenu } from '../../lib/useTrackContextMenu';
import { useTrackPlay } from '../../lib/useTrackPlay';
import type { Track } from '../../stores/player';
import { IceIcon } from '../ui/IceIcon';
import { LetterAvatar } from '../ui/LetterAvatar';
import { NowTime, PlayingMark } from '../ui/PlayingMark';
import { Sleeve } from '../ui/Sleeve';
import { RowsWait } from '../ui/Waiting';
import { FollowBtn } from '../user/FollowBtn';

/** "a b "c d"" as SoundCloud stores tags: a tag of several words stands in quotes. */
function tagsOf(list?: string): string[] {
  return [...(list ?? '').matchAll(/"([^"]+)"|(\S+)/g)].map((m) => m[1] ?? m[2]);
}

const Uploader = React.memo(function Uploader({ track }: { track: Track }) {
  const { t } = useTranslation();
  const { data } = useUser(track.user.urn);
  const home = `/user/${encodeURIComponent(track.user.urn)}`;
  const followers = data?.followers_count ?? 0;
  return (
    <section className="flex items-center gap-4">
      <Link to={home} className="group shrink-0" tabIndex={-1} aria-hidden="true">
        <LetterAvatar
          name={track.user.username}
          src={art(track.user.avatar_url, 't200x200')}
          className="h-[72px] w-[72px]"
        />
      </Link>
      <div className="min-w-0">
        <Link
          to={home}
          className="block truncate text-[18px] font-bold tracking-[-0.02em] text-white hover:underline"
        >
          {track.user.username}
        </Link>
        {followers > 0 && (
          <p className="mb-2.5 mt-0.5 text-[13px] tabular-nums text-white/70">
            {fc(followers)} {t('user.statFollowers', { count: formOf(followers) })}
          </p>
        )}
        <FollowBtn userUrn={track.user.urn} />
      </div>
    </section>
  );
});

const RelatedRow = React.memo(function RelatedRow({
  track,
  queue,
}: {
  track: Track;
  queue: Track[];
}) {
  const { t } = useTranslation();
  const { isThis, isThisPlaying, togglePlay } = useTrackPlay(track, queue);
  const title = useDisplayTitle(track);
  const artist = useArtistDisplay(track);
  const cover = art(track.artwork_url, 't67x67');
  return (
    <li
      className="track-related group"
      onContextMenu={(event) => openTrackMenu(event, track)}
      onDoubleClick={togglePlay}
      onMouseEnter={() => preloadTrack(track.urn)}
      onMouseLeave={cancelPreload}
    >
      <button
        type="button"
        onClick={togglePlay}
        aria-label={t(isThisPlaying ? 'track.pause' : 'track.play')}
        data-this={isThis || undefined}
      >
        {cover ? (
          <img src={cover} alt="" loading="lazy" decoding="async" />
        ) : (
          <Sleeve name={track.title} />
        )}
        <span className="track-related-play">
          {isThis ? (
            <PlayingMark playing={isThisPlaying} />
          ) : (
            <IceIcon name="play" size={18} solid />
          )}
        </span>
      </button>
      <div className="min-w-0">
        <Link to={`/track/${encodeURIComponent(track.urn)}`} title={title}>
          {title}
        </Link>
        <p>{artist.primary}</p>
      </div>
      <span className="text-[13px] tabular-nums text-white/62">
        {isThis ? <NowTime /> : dur(track.duration)}
      </span>
    </li>
  );
});

/** Beside the talk: who put the song here, what they wrote about it, who loves it, what to hear next. */
export const TrackSide = React.memo(function TrackSide({ track }: { track: Track }) {
  const { t } = useTranslation();
  const [whole, setWhole] = useState(false);
  const { data: fans } = useTrackFavoriters(track.urn, 12);
  const { data: related, isLoading } = useRelatedTracks(track.urn, 10);
  const about = track.description?.trim();
  const long = !!about && (about.length > 260 || about.split('\n').length > 6);
  const tags = tagsOf(track.tag_list);
  const next = related?.collection ?? [];
  const listeners = fans?.collection ?? [];

  return (
    <aside className="track-side">
      <Uploader track={track} />
      {(about || tags.length > 0) && (
        <section>
          <h2 className="track-h2">{t(about ? 'track.description' : 'track.tags')}</h2>
          {about && (
            <p
              className={`whitespace-pre-line break-words text-[14px] leading-relaxed text-white/80 ${long && !whole ? 'line-clamp-6' : ''}`}
            >
              {about}
            </p>
          )}
          {long && (
            <button
              type="button"
              onClick={() => setWhole((v) => !v)}
              className="mt-1.5 cursor-pointer text-[14px] font-semibold text-white hover:underline"
            >
              {t(whole ? 'common.collapse' : 'common.expand')}
            </button>
          )}
          {tags.length > 0 && (
            <p className="mt-3.5 flex flex-wrap gap-1.5">
              {tags.map((tag) => (
                <Link key={tag} to={`/search?q=${encodeURIComponent(tag)}`} className="track-tag">
                  {tag}
                </Link>
              ))}
            </p>
          )}
        </section>
      )}
      {listeners.length > 0 && (
        <section>
          <h2 className="track-h2">{t('track.favoriters')}</h2>
          <div className="track-fans">
            {listeners.map((user) => (
              <Link
                key={user.urn}
                to={`/user/${encodeURIComponent(user.urn)}`}
                title={user.username}
                aria-label={user.username}
              >
                <LetterAvatar
                  name={user.username}
                  src={art(user.avatar_url, 'small')}
                  className="h-full w-full"
                />
              </Link>
            ))}
          </div>
        </section>
      )}
      {(isLoading || next.length > 0) && (
        <section className="track-next">
          <h2 className="track-h2">{t('track.related')}</h2>
          {isLoading ? (
            <RowsWait count={5} />
          ) : (
            <ul>
              {next.map((other) => (
                <RelatedRow key={other.urn} track={other} queue={next} />
              ))}
            </ul>
          )}
        </section>
      )}
    </aside>
  );
});
