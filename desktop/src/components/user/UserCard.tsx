import React from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { art, fc, formOf } from '../../lib/formatters';
import type { SCUser } from '../../lib/hooks';
import { CoverArt } from '../ui/CoverArt';

/** A person: the face, the name, how many follow. */
export const UserCard = React.memo(function UserCard({ user }: { user: SCUser }) {
  const { t } = useTranslation();
  const followers = user.followers_count ?? 0;
  return (
    <Link to={`/user/${encodeURIComponent(user.urn)}`} className="group block text-center">
      <CoverArt round src={art(user.avatar_url, 't300x300')} alt={user.username} />
      <p className="mt-3 truncate text-[14.5px] font-semibold text-white">{user.username}</p>
      <p className="mt-0.5 truncate text-[13px] text-white/62">
        {fc(followers)} {t('user.statFollowers', { count: formOf(followers) })}
      </p>
    </Link>
  );
});
