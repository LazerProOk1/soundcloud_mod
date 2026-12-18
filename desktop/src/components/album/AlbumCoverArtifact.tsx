import { memo } from 'react';
import { Disc3 } from '../../lib/icons';

/** Album cover tile for the hero (flat, like the list-page covers). */
function AlbumCoverArtifactImpl({ title, coverUrl }: { title: string; coverUrl?: string }) {
  return (
    <div className="studio-identity-art">
      {coverUrl ? (
        <img src={coverUrl} alt={title} className="w-full h-full object-cover" decoding="async" />
      ) : (
        <div className="w-full h-full flex items-center justify-center">
          <Disc3 size={42} className="text-white/15" />
        </div>
      )}
    </div>
  );
}

export const AlbumCoverArtifact = memo(AlbumCoverArtifactImpl);
