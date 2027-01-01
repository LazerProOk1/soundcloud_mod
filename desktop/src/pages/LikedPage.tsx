import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  LikeSenderButton,
  LikeSenderText,
  useLikeSenderState,
} from '../components/music/LikeSender';
import { LikesRing, ringTracks } from '../components/music/LikesRing';
import { TrackListPage } from '../components/music/TrackListPage';
import { HorizontalScroll } from '../components/ui/HorizontalScroll';
import { LetterAvatar } from '../components/ui/LetterAvatar';
import { PageLight } from '../components/ui/PageLight';
import { PageTitle } from '../components/ui/PageTitle';
import { art } from '../lib/formatters';
import { useLikedTracks } from '../lib/hooks';
import { Loader2 } from '../lib/icons';
import { type ListArtist, listArtists } from '../lib/list-artists';
import { useSyncQueue } from '../lib/sync-queue';
import { likesOnTheWay } from '../lib/sync-state';
import { getArtistDisplay } from '../lib/track-display';
import { useAuthStore } from '../stores/auth';
import { orderLikes, useLibraryLocalStore } from '../stores/library-local';
import type { Track } from '../stores/player';
import { useUnsentLikes } from '../stores/unsent-likes';

const artistOf = (track: Track) => getArtistDisplay(track).primary;

/** Whose tracks are liked most; a click leaves only that artist in the list. */
function Faces({
  artists,
  chosen,
  onChoose,
}: {
  artists: ListArtist[];
  chosen: string | null;
  onChoose: (key: string | null) => void;
}) {
  return (
    <HorizontalScroll className="!gap-2">
      {artists.map((artist) => (
        <button
          key={artist.key}
          type="button"
          aria-pressed={chosen === artist.key}
          onClick={() => onChoose(chosen === artist.key ? null : artist.key)}
          className={`flex h-11 shrink-0 items-center gap-2.5 rounded-full pr-4 pl-1.5 text-[14px] font-medium cursor-pointer ${
            chosen === artist.key ? 'ui-selected' : 'bar-control text-white/85 hover:text-white'
          }`}
        >
          <LetterAvatar
            name={artist.name}
            src={art(artist.picture, 't200x200')}
            className="size-8"
          />
          {artist.name}
          <span className="opacity-65 tabular-nums">{artist.count}</span>
        </button>
      ))}
    </HorizontalScroll>
  );
}

export function LikedPage() {
  const { t } = useTranslation();
  const total = useAuthStore((s) => s.user?.public_favorites_count);
  const [chosen, setChosen] = useState<string | null>(null);
  // Every page loads in the background: shuffle covers all likes and scrolling never waits.
  const likes = useLikedTracks();
  const likesTop = useLibraryLocalStore((s) => s.likesTop);
  const likesBottom = useLibraryLocalStore((s) => s.likesBottom);
  const all = useMemo(
    () => orderLikes(likes.tracks, likesTop, likesBottom),
    [likes.tracks, likesTop, likesBottom],
  );
  const artists = useMemo(() => listArtists(all, artistOf), [all]);
  // The last track of the chosen artist may have been unliked: the whole list comes back.
  const artist = artists.some((a) => a.key === chosen) ? chosen : null;
  const tracks = useMemo(
    () => (artist ? all.filter((tr) => artistOf(tr).trim().toLowerCase() === artist) : all),
    [all, artist],
  );

  const pagesCome = likes.isLoading || (likes.hasNextPage && !likes.isFetchNextPageError);
  // The copy on the disk stands in for the pages that have not come, and the site may add to them.
  const rest =
    pagesCome && !likes.full
      ? 'soon'
      : pagesCome || likes.partial || likes.site.isLoading
        ? 'later'
        : undefined;

  const queued = likesOnTheWay(useSyncQueue()) + useUnsentLikes().length;
  const { state: sender } = useLikeSenderState();
  // The server counts a like that has gone from here until its own turn comes.
  const onTheWay = sender === 'off' || sender === 'proxy' ? queued : 0;
  const notes = [
    likes.site.isError && likes.complete && t('library.likesLate'),
    onTheWay > 0 && t('library.likesOnTheWay', { count: onTheWay }),
  ].filter(Boolean);

  const ring = useMemo(() => ringTracks(all), [all]);
  const [light, setLight] = useState<string | null>(null);

  return (
    <TrackListPage
      header={
        ring.length > 0
          ? (meta) => (
              <header className="relative flex min-h-[clamp(330px,46vh,470px)] flex-col justify-end px-8 pb-6">
                <PageLight cover={art(light, 't300x300')} />
                <LikesRing tracks={ring} queue={all} onLight={setLight} />
                <div className="pointer-events-none relative">
                  <PageTitle>{t('library.likedTracks')}</PageTitle>
                  <p className="mt-2 text-[14px] text-white/70">{meta}</p>
                </div>
              </header>
            )
          : undefined
      }
      title={t('library.likedTracks')}
      tracks={tracks}
      // SoundCloud's profile count skips private and removed uploads that the likes list
      // still returns: once every page is in, the real list length is the count.
      totalCount={
        !artist && (likes.hasNextPage || likes.isLoading)
          ? Math.max(total ?? 0, tracks.length)
          : tracks.length
      }
      isLoading={likes.isLoading}
      busy={likes.busy}
      late={likes.partial}
      onRetry={likes.isError ? () => void likes.refetch() : undefined}
      onRetryMore={
        likes.isFetchNextPageError && likes.fetchStatus === 'idle'
          ? () => void likes.fetchNextPage({ cancelRefetch: false })
          : undefined
      }
      downloadable={`likes ${artist ?? ''}`}
      rest={rest}
      description={notes.join('\n') || undefined}
      banner={
        <>
          {(onTheWay > 0 || !['off', 'proxy', 'rest'].includes(sender)) && (
            <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
              <p role="status" className="max-w-xl text-[13px] leading-relaxed text-white/70">
                <LikeSenderText />
              </p>
              <LikeSenderButton />
            </div>
          )}
          {artists.length > 2 && <Faces artists={artists} chosen={artist} onChoose={setChosen} />}
        </>
      }
      footer={
        <div className="h-12 flex items-center justify-center">
          {likes.isFetchingNextPage && <Loader2 size={20} className="text-white/55 animate-spin" />}
        </div>
      }
    />
  );
}
