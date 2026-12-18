import React from 'react';
import { art } from '../../lib/formatters';
import { Users } from '../../lib/icons';

/** Square avatar tile for the profile / artist hero (flat, like the list-page covers). */
function AvatarArtifactImpl({
  username,
  avatarUrl,
}: {
  username: string;
  avatarUrl: string | null | undefined;
}) {
  const url = art(avatarUrl, 't500x500');
  return (
    <div className="studio-identity-art">
      {url ? (
        <img src={url} alt={username} className="w-full h-full object-cover" />
      ) : (
        <div className="w-full h-full flex items-center justify-center">
          <Users size={42} className="text-white/15" />
        </div>
      )}
    </div>
  );
}

export const AvatarArtifact = React.memo(AvatarArtifactImpl);
