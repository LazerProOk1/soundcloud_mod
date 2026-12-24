import { useQueryClient } from '@tanstack/react-query';
import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { invalidateAllLikesCache } from '../../lib/hooks';
import { Heart } from '../../lib/icons';
import { optimisticToggleLike, setLikedUrn, useLiked } from '../../lib/likes';
import type { Track } from '../../stores/player';
import { useBurst } from '../ui/useBurst';

export const LikeButton = React.memo(function LikeButton({
  track,
  variant = 'inline',
  size,
  className = '',
}: {
  track: Track;
  variant?: 'overlay' | 'inline' | 'always';
  size?: number;
  className?: string;
}) {
  const { t } = useTranslation();
  const liked = useLiked(track.urn);
  const title = t(liked ? 'trackMenu.unlike' : 'trackMenu.like');
  const ref = useRef<HTMLButtonElement>(null);
  useBurst(ref, liked);

  // Seed from API data when available
  useEffect(() => {
    if (track.user_favorite) setLikedUrn(track.urn, true);
  }, [track.urn, track.user_favorite]);

  const qc = useQueryClient();

  const toggle = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !liked;
    optimisticToggleLike(qc, track, next);
    invalidateAllLikesCache();
    try {
      await api(`/likes/tracks/${encodeURIComponent(track.urn)}`, {
        method: next ? 'POST' : 'DELETE',
        body: next ? JSON.stringify(track) : undefined,
      });
    } catch {
      optimisticToggleLike(qc, track, !next);
    }
  };

  if (variant === 'overlay') {
    return (
      <button
        ref={ref}
        type="button"
        data-ice-burst
        onClick={toggle}
        title={title}
        aria-label={title}
        className={`press absolute top-2 left-2 w-8 h-8 rounded-full flex items-center justify-center bg-black/55 hover:bg-black/75 cursor-pointer transition-opacity duration-200 ${
          liked ? 'text-white' : 'text-white opacity-0 group-hover:opacity-100'
        } ${className}`}
      >
        <Heart size={size ?? 14} fill={liked ? 'currentColor' : 'none'} />
      </button>
    );
  }

  if (variant === 'always') {
    return (
      <button
        ref={ref}
        type="button"
        data-ice-burst
        onClick={toggle}
        title={title}
        aria-label={title}
        className={`cursor-pointer rounded-full flex items-center justify-center transition-all duration-200 active:scale-90 shrink-0 ${
          liked
            ? 'text-accent hover:bg-white/[0.08]'
            : 'text-white/65 hover:text-white hover:bg-white/[0.08]'
        } ${className || 'w-9 h-9'}`}
      >
        <Heart size={size ?? 18} fill={liked ? 'currentColor' : 'none'} />
      </button>
    );
  }

  return (
    <button
      ref={ref}
      type="button"
      data-ice-burst
      onClick={toggle}
      title={title}
      aria-label={title}
      className={`cursor-pointer w-8 h-8 rounded-lg flex items-center justify-center transition-all duration-200 shrink-0 ${
        liked
          ? 'opacity-100 text-accent'
          : 'opacity-0 group-hover:opacity-100 text-white/60 hover:text-white'
      } ${className}`}
    >
      <Heart size={size ?? 16} fill={liked ? 'currentColor' : 'none'} />
    </button>
  );
});
