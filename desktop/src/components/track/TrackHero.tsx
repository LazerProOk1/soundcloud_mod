import { useQueryClient } from '@tanstack/react-query';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { useCacheKind } from '../../lib/cache-kind';
import { dateFormatted, fc, formOf } from '../../lib/formatters';
import {
  Check,
  Ellipsis,
  ExternalLink,
  Folder,
  Heart,
  ListPlus,
  Loader2,
  MicVocal,
} from '../../lib/icons';
import { setTrackLiked } from '../../lib/like-toggle';
import { seedLiked, useLiked } from '../../lib/likes';
import { openExternalUrl } from '../../lib/open-external';
import { cleanPermalink } from '../../lib/permalink';
import { saveTrackFile } from '../../lib/track-actions';
import { useTrackCover } from '../../lib/track-cover';
import {
  getArtistTarget,
  getParticipants,
  useArtistDisplay,
  useDisplayTitle,
} from '../../lib/track-display';
import { openTrackMenu } from '../../lib/useTrackContextMenu';
import { useAuthStore } from '../../stores/auth';
import { useLyricsStore } from '../../stores/lyrics';
import type { Track } from '../../stores/player';
import { AddToPlaylistDialog } from '../music/AddToPlaylistDialog';
import { CacheBadge } from '../music/CacheBadge';
import { OfflineDownloadButton } from '../music/OfflineDownloadButton';
import { trackAlbum } from '../music/TrackTableRow';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { CopyIconAction } from '../ui/CopyIconAction';
import { IceIcon } from '../ui/IceIcon';
import { Sleeve } from '../ui/Sleeve';
import { useBurst } from '../ui/useBurst';
import { EditOwnTrack } from './EditOwnTrack';

const LikeAction = React.memo(function LikeAction({ track }: { track: Track }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const liked = useLiked(track.urn);
  const ref = useRef<HTMLButtonElement>(null);
  useBurst(ref, liked);
  /** What the listener's own like adds to the number that came with the page. */
  const [mine, setMine] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a fresh number already counts the like
  useEffect(() => setMine(0), [track.favoritings_count, track.likes_count]);

  const toggle = async () => {
    const step = liked ? -1 : 1;
    setMine((n) => n + step);
    if (!(await setTrackLiked(qc, track, !liked))) setMine((n) => n - step);
  };
  const count = Math.max(0, (track.favoritings_count ?? track.likes_count ?? 0) + mine);

  return (
    <button
      ref={ref}
      type="button"
      data-ice-burst
      onClick={toggle}
      aria-pressed={liked}
      aria-label={t(liked ? 'trackMenu.unlike' : 'trackMenu.like')}
      title={t(liked ? 'trackMenu.unlike' : 'trackMenu.like')}
      className={`ice-button cursor-pointer px-4 tabular-nums ${liked ? 'track-liked' : ''}`}
    >
      <Heart size={19} fill={liked ? 'currentColor' : 'none'} />
      {count > 0 && fc(count)}
    </button>
  );
});

/** A copy of the song as a file, apart from the one the app keeps for itself. */
const SaveFileAction = React.memo(function SaveFileAction({ track }: { track: Track }) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const download = async () => {
    setLoading(true);
    try {
      await saveTrackFile(track);
      toast.success(t('track.fileSaved'));
    } catch (e) {
      if (e instanceof Error && e.message === 'cancelled') return;
      console.error('Download failed:', e);
      toast.error(String(e));
    } finally {
      setLoading(false);
    }
  };
  return (
    <Button
      kind="quiet"
      disabled={loading}
      onClick={download}
      title={t('track.download')}
      aria-label={t('track.download')}
      icon={loading ? <Loader2 size={20} className="animate-spin" /> : <Folder size={20} />}
    />
  );
});

const Names = ({ of }: { of: { id: string; name: string }[] }) =>
  of.map((artist, i) => (
    <React.Fragment key={artist.id || artist.name}>
      {i > 0 && ', '}
      {artist.id ? (
        <Link to={`/artist/${encodeURIComponent(artist.id)}`}>{artist.name}</Link>
      ) : (
        artist.name
      )}
    </React.Fragment>
  ));

/** Who else is on the recording and who uploaded it, in words. */
const Credits = React.memo(function Credits({ track }: { track: Track }) {
  const artist = useArtistDisplay(track);
  const people = getParticipants(track);
  const album = trackAlbum(track);
  const albumId = track.enrichment?.album?.id;
  return (
    <p className="track-credits">
      {!!people?.featured.length && (
        <span>
          feat. <Names of={people.featured} />
        </span>
      )}
      {!!people?.remixers.length && (
        <span>
          <Names of={people.remixers} /> Remix
        </span>
      )}
      {album && (
        <span>
          {albumId ? <Link to={`/album/${encodeURIComponent(albumId)}`}>{album}</Link> : album}
        </span>
      )}
      {artist.uploader && (
        <span>
          <Trans
            i18nKey="track.uploadedBy"
            values={{ name: artist.uploader }}
            components={[
              <span key="0" />,
              <Link key="1" to={`/user/${encodeURIComponent(track.user.urn)}`} />,
            ]}
          />
        </span>
      )}
    </p>
  );
});

/** The top of a song's page: its cover, its name as large as the window allows, what to do with it. */
export const TrackHero = React.memo(function TrackHero({
  track,
  playing,
  onPlay,
}: {
  track: Track;
  playing: boolean;
  onPlay: () => void;
}) {
  const { t } = useTranslation();
  const title = useDisplayTitle(track);
  const artist = useArtistDisplay(track);
  const cover = useTrackCover(track, 't500x500');
  const kind = artist.uploadKind;
  const kept = useCacheKind(track.urn);
  const alone = useMemo(() => [track], [track]);
  const mine = useAuthStore((s) => s.user?.urn === track.user.urn);

  useEffect(() => {
    seedLiked(track.urn, track.user_favorite);
  }, [track.urn, track.user_favorite]);

  const facts: Array<[number | undefined, string]> = [
    [track.playback_count, 'track.statPlays'],
    [track.reposts_count, 'track.statReposts'],
    [track.comment_count, 'track.statComments'],
  ];

  return (
    <header className="track-hero">
      <button
        type="button"
        data-cover-target
        data-playing={playing || undefined}
        onClick={onPlay}
        aria-label={t(playing ? 'track.pause' : 'track.play')}
        className="track-cover"
      >
        {cover ? <img src={cover} alt="" /> : <Sleeve name={title} />}
      </button>
      <div className="min-w-0 flex-1 basis-[320px]">
        <h1 data-size={title.length > 46 ? 'long' : title.length > 22 ? 'middle' : undefined}>
          {title}
          {track.publisher_metadata?.explicit && (
            <span className="track-explicit" title={t('track.explicit')}>
              E
            </span>
          )}
        </h1>
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Link
            to={getArtistTarget(track) ?? `/user/${encodeURIComponent(track.user.urn)}`}
            className="track-artist"
            title={
              artist.isEnriched && !artist.verified
                ? t('track.unverifiedArtist', { confidence: (artist.confidence ?? 0).toFixed(2) })
                : undefined
            }
          >
            <Avatar src={track.user.avatar_url} alt="" name={track.user.username} size={30} />
            <span className="truncate">{artist.primary}</span>
            {artist.isEnriched && artist.verified && (
              <span
                className="track-check"
                title={t('track.verifiedArtist', {
                  confidence: (artist.confidence ?? 0).toFixed(2),
                })}
              >
                <Check size={11} />
              </span>
            )}
          </Link>
          {kind && kind !== 'original' && (
            <span className="track-kind">{t(`track.uploadKind.${kind}`)}</span>
          )}
        </div>
        <Credits track={track} />
        <p className="track-facts">
          {facts.map(
            ([count, key]) =>
              !!count && (
                <span key={key}>
                  <b>{fc(count)}</b> {t(key, { count: formOf(count) })}
                </span>
              ),
          )}
          {track.genre && <span>{track.genre}</span>}
          {track.created_at && <span>{dateFormatted(track.created_at)}</span>}
          {kept && (
            <span className="inline-flex items-center gap-1.5">
              <CacheBadge urn={track.urn} size={16} />
              {t(kept === 'liked' ? 'track.saved' : 'track.cached')}
            </span>
          )}
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          <Button
            kind="main"
            className="px-6"
            icon={<IceIcon name={playing ? 'pause' : 'play'} size={18} solid />}
            onClick={onPlay}
          >
            {t(playing ? 'track.pause' : 'track.play')}
          </Button>
          <LikeAction track={track} />
          <Button
            className="px-4"
            icon={<MicVocal size={19} />}
            onClick={() => {
              if (!playing) onPlay();
              useLyricsStore.getState().openPanel('lyrics');
            }}
          >
            {t('track.lyrics')}
          </Button>
          <span className="flex items-center gap-1">
            <AddToPlaylistDialog trackUrns={[track.urn]}>
              <Button
                kind="quiet"
                title={t('playlist.addToPlaylist')}
                aria-label={t('playlist.addToPlaylist')}
                icon={<ListPlus size={20} />}
              />
            </AddToPlaylistDialog>
            {mine && <EditOwnTrack track={track} />}
            <OfflineDownloadButton tracks={alone} />
            <SaveFileAction track={track} />
            <CopyIconAction url={track.permalink_url} variant="round" />
            {track.permalink_url && (
              <Button
                kind="quiet"
                title={t('track.openOnSoundCloud')}
                aria-label={t('track.openOnSoundCloud')}
                icon={<ExternalLink size={20} />}
                onClick={() => openExternalUrl(cleanPermalink(track.permalink_url as string))}
              />
            )}
            <Button
              kind="quiet"
              title={t('trackMenu.menuLabel')}
              aria-label={t('trackMenu.menuLabel')}
              icon={<Ellipsis size={20} />}
              onClick={(event) => openTrackMenu(event, track)}
            />
          </span>
        </div>
      </div>
    </header>
  );
});
