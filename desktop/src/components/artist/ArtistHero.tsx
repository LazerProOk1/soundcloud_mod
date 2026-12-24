import { memo, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { idsOfArtist } from '../../lib/blocked-artists';
import { countryName, formOf } from '../../lib/formatters';
import { useIsPlayingFrom } from '../../lib/useTrackPlay';
import { usePlayerStore } from '../../stores/player';
import { Button } from '../ui/Button';
import { IceIcon } from '../ui/IceIcon';
import { FollowBtn } from '../user/FollowBtn';
import { PersonHero } from '../user/PersonHero';
import { BlockArtistBtn } from './BlockArtistBtn';
import { uniqueSocials } from './social-links';
import { SocialIcon, socialLabel } from './socials';
import type { ArtistDetail } from './types';
import { useArtistTracks } from './useArtistData';

/** The rest of the links wait on the About tab. */
const HERO_LINKS = 4;

export const ArtistHero = memo(function ArtistHero({ artist }: { artist: ArtistDetail }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { data: popular = artist.popular_tracks } = useArtistTracks(
    artist.id,
    'primary',
    'popular',
  );
  const tracks = useMemo(
    () => popular.filter((track) => track.enrichment?.availability !== 'wanted'),
    [popular],
  );
  const urns = useMemo(() => new Set(tracks.map((track) => track.urn)), [tracks]);
  const playing = useIsPlayingFrom(urns);

  const listen = useCallback(() => {
    const { play, pause, resume, currentTrack } = usePlayerStore.getState();
    if (playing) pause();
    else if (currentTrack && urns.has(currentTrack.urn)) resume();
    else play(tracks[0], tracks);
  }, [playing, tracks, urns]);

  const account = artist.sc_accounts.find((acc) => acc.role === 'main') ?? artist.sc_accounts[0];
  const accountUrn = account && `soundcloud:users:${account.sc_user_id}`;
  const socials = uniqueSocials(artist.socials, artist.sc_accounts.length > 0);

  return (
    <PersonHero
      name={artist.name}
      photo={artist.avatar_url}
      verified={
        artist.confidence >= 0.7
          ? t('track.verifiedArtist', { confidence: artist.confidence.toFixed(2) })
          : null
      }
      facts={[
        {
          value: artist.track_count_primary,
          label: t('user.statTracks', { count: formOf(artist.track_count_primary) }),
        },
        {
          value: artist.track_count_featured,
          label: t('artist.statFeatured', { count: formOf(artist.track_count_featured) }),
        },
        {
          value: artist.album_count,
          label: t('artist.statAlbums', { count: artist.album_count }),
        },
      ]}
      notes={[countryName(artist.country, i18n.language)]}
      about={artist.bio}
    >
      <Button
        kind="main"
        className="px-6"
        disabled={tracks.length === 0}
        icon={<IceIcon name={playing ? 'pause' : 'play'} size={18} solid />}
        onClick={listen}
      >
        {t(playing ? 'track.pause' : 'artist.listen')}
      </Button>
      {accountUrn && <FollowBtn userUrn={accountUrn} />}
      <BlockArtistBtn
        artist={{
          ids: idsOfArtist(
            artist.id,
            artist.sc_accounts.map((acc) => acc.sc_user_id),
          ),
          name: artist.name,
          avatar: artist.avatar_url,
        }}
      />
      {accountUrn && (
        <Button
          title={t('artist.scProfile')}
          aria-label={t('artist.scProfile')}
          icon={<SocialIcon kind="soundcloud" size={20} />}
          onClick={() => navigate(`/user/${encodeURIComponent(accountUrn)}`)}
        />
      )}
      {socials.slice(0, HERO_LINKS).map((link) => (
        <a
          key={link.url}
          href={link.url}
          target="_blank"
          rel="noreferrer"
          title={socialLabel(link.kind)}
          aria-label={socialLabel(link.kind)}
          className="ice-button ice-round w-[var(--control)] p-0"
        >
          <SocialIcon kind={link.kind} size={18} />
        </a>
      ))}
    </PersonHero>
  );
});
