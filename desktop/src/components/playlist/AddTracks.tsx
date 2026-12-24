import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { art, dur } from '../../lib/formatters';
import {
  ALL_LIKES_PAGE_SIZE,
  useLikedTracks,
  useRelatedTracks,
  useSearchTracks,
} from '../../lib/hooks';
import { Check, Plus } from '../../lib/icons';
import type { Place } from '../../lib/playlist-list';
import { useArtistDisplay, useDisplayTitle } from '../../lib/track-display';
import { useTrackPlay } from '../../lib/useTrackPlay';
import type { Track } from '../../stores/player';
import { Button } from '../ui/Button';
import { IceIcon } from '../ui/IceIcon';
import { SearchField } from '../ui/SearchField';
import { Segmented } from '../ui/Segmented';
import { Sleeve } from '../ui/Sleeve';
import { RowsWait } from '../ui/Waiting';

const STEP = 12;
/** Typing pauses this long before SoundCloud is asked. */
const TYPING_MS = 280;

const Offer = React.memo(function Offer({
  track,
  inside,
  queue,
  onAdd,
}: {
  track: Track;
  inside: boolean;
  queue: Track[];
  onAdd: (track: Track) => void;
}) {
  const { t } = useTranslation();
  const { isThisPlaying, togglePlay } = useTrackPlay(track, queue);
  const title = useDisplayTitle(track);
  const artist = useArtistDisplay(track).primary;
  const cover = art(track.artwork_url, 't67x67');
  return (
    <div className="pl-offer">
      <button
        type="button"
        className="pl-thumb"
        aria-label={t(isThisPlaying ? 'track.pause' : 'track.play')}
        onClick={togglePlay}
      >
        {cover ? <img src={cover} alt="" loading="lazy" /> : <Sleeve name={track.title} />}
        <span className="pl-thumb-play">
          <IceIcon name={isThisPlaying ? 'pause' : 'play'} size={18} solid />
        </span>
      </button>
      <div className="min-w-0">
        <p className="truncate text-[14px] font-medium text-white">{title}</p>
        <p className="truncate text-[12.5px] text-white/60">
          {artist}, {dur(track.duration)}
        </p>
      </div>
      <button
        type="button"
        className="pl-add-one"
        data-inside={inside || undefined}
        disabled={inside}
        aria-label={inside ? t('playlist.alreadyAdded') : t('playlist.addTrack', { title })}
        onClick={() => onAdd(track)}
      >
        {inside ? <Check size={16} /> : <Plus size={16} />}
      </button>
    </div>
  );
});

/** Where new songs come from: the search, the liked ones, and what goes with the list. */
export function AddTracks({ places, onAdd }: { places: Place[]; onAdd: (track: Track) => void }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [asked, setAsked] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setAsked(query.trim()), query ? TYPING_MS : 0);
    return () => clearTimeout(timer);
  }, [query]);

  const inside = useMemo(() => new Set(places.map((p) => p.track.urn)), [places]);
  // The suggestions follow one song of the list, not every change of it.
  const [seed] = useState(
    () => places[Math.floor(Math.random() * places.length)]?.track.urn as string | undefined,
  );
  const [wanted, setSource] = useState<'fitting' | 'liked'>(seed ? 'fitting' : 'liked');
  const source = asked ? 'search' : wanted;
  const [count, setCount] = useState(STEP);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another list starts from its top
  useEffect(() => setCount(STEP), [asked, source]);

  const found = useSearchTracks(asked);
  const likes = useLikedTracks(ALL_LIKES_PAGE_SIZE, true);
  const related = useRelatedTracks(seed, 30);
  // What was in the list from the start is no news here; a song added now stays, with its tick.
  const [had] = useState(inside);
  const list = useMemo(() => {
    if (source === 'search') return found.tracks;
    const all = source === 'liked' ? likes.tracks : (related.data?.collection ?? []);
    return all.filter((track) => !had.has(track.urn));
  }, [source, found.tracks, likes.tracks, related.data, had]);
  const shown = useDeferredValue(useMemo(() => list.slice(0, count), [list, count]));
  const loading =
    source === 'search'
      ? found.isLoading
      : source === 'liked'
        ? likes.isLoading
        : related.isLoading;

  return (
    <section className="pl-add ui-card">
      <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-white">
        {t('playlist.addTracks')}
      </h2>
      <SearchField wide value={query} onChange={setQuery} placeholder={t('playlist.findTrack')} />
      {source !== 'search' && seed && (
        <Segmented
          value={wanted}
          options={[
            { id: 'fitting', label: t('playlist.fitting') },
            { id: 'liked', label: t('playlist.fromLiked') },
          ]}
          onChange={setSource}
        />
      )}
      <div className="pl-offers">
        {loading && list.length === 0 ? (
          <RowsWait count={5} />
        ) : list.length === 0 ? (
          <p className="px-2 py-6 text-[14px] text-white/62">
            {t(source === 'search' ? 'library.noMatches' : 'playlist.nothingToOffer')}
          </p>
        ) : (
          shown.map((track) => (
            <Offer
              key={track.urn}
              track={track}
              inside={inside.has(track.urn)}
              queue={shown}
              onAdd={onAdd}
            />
          ))
        )}
        {list.length > count && (
          <Button kind="quiet" className="mt-1 w-full" onClick={() => setCount((n) => n + STEP)}>
            {t('playlist.showMore')}
          </Button>
        )}
      </div>
    </section>
  );
}
