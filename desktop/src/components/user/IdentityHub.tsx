import { useTranslation } from 'react-i18next';
import { countryName, formOf, monthYear } from '../../lib/formatters';
import { BlockArtistBtn } from '../artist/BlockArtistBtn';
import { CopyLinkButton } from '../ui/CopyLinkButton';
import { FollowBtn } from './FollowBtn';
import { PersonHero } from './PersonHero';
import { getWebIcon } from './web-icon';

interface IdentityHubProps {
  user: {
    urn: string;
    username: string;
    full_name?: string | null;
    description?: string | null;
    avatar_url?: string | null;
    permalink_url?: string | null;
    plan?: string | null;
    verified?: boolean;
    created_at?: string | null;
    city?: string | null;
    country_code?: string | null;
    followers_count?: number | null;
    followings_count?: number | null;
    track_count?: number | null;
    public_favorites_count?: number | null;
  };
  webProfiles:
    | Array<{ id: number | string; url: string; service: string; title: string }>
    | undefined;
  isOwnProfile: boolean;
}

export function IdentityHub({ user, webProfiles, isOwnProfile }: IdentityHubProps) {
  const { t, i18n } = useTranslation();
  const since = monthYear(user.created_at);
  const fact = (value: number | null | undefined, key: string) => ({
    value,
    label: t(`user.${key}`, { count: formOf(value ?? 0) }),
  });

  return (
    <PersonHero
      name={user.username}
      under={user.full_name !== user.username ? user.full_name : null}
      photo={user.avatar_url}
      verified={user.verified ? t('user.verifiedArtist') : null}
      facts={[
        fact(user.followers_count, 'statFollowers'),
        fact(user.followings_count, 'statFollowing'),
        fact(user.track_count, 'statTracks'),
        fact(user.public_favorites_count, 'statLikes'),
      ]}
      notes={[
        [user.city, countryName(user.country_code, i18n.language)].filter(Boolean).join(', '),
        since && t('user.since', { date: since }),
        user.plan && user.plan !== 'Free' ? user.plan : null,
      ]}
      about={user.description}
    >
      {!isOwnProfile && <FollowBtn userUrn={user.urn} />}
      {!isOwnProfile && (
        <BlockArtistBtn
          artist={{ ids: [user.urn], name: user.username, avatar: user.avatar_url }}
        />
      )}
      {user.permalink_url && <CopyLinkButton url={user.permalink_url} />}
      {!!webProfiles?.length &&
        webProfiles.map((link) => (
          <a
            key={link.id}
            href={link.url}
            target="_blank"
            rel="noreferrer"
            title={link.title}
            aria-label={link.title}
            className="ice-button ice-round w-[var(--control)] p-0"
          >
            {getWebIcon(link.service)}
          </a>
        ))}
    </PersonHero>
  );
}
