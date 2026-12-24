import type React from 'react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useArtworkColor } from '../../hooks/useArtworkColor';
import { coverLight, coverVars } from '../../lib/cover-light';
import { art } from '../../lib/formatters';
import { ALL_LIKES_PAGE_SIZE, useLikedTracks } from '../../lib/hooks';
import { X } from '../../lib/icons';
import { type LikedGenre, likedGenres } from '../../lib/liked-genres';
import { useSearchHistoryStore } from '../../stores/searchHistory';
import { Button } from '../ui/Button';

const GENRES = 9;

function Genre({ genre, onPick }: { genre: LikedGenre; onPick: (query: string) => void }) {
  const { t } = useTranslation();
  const covers = genre.covers.slice(0, 3).map((cover) => art(cover, 't200x200'));
  const colors = useArtworkColor(covers[0] ?? null);
  const light = useMemo(() => coverVars(coverLight(colors)) as React.CSSProperties, [colors]);
  return (
    <button type="button" className="genre" style={light} onClick={() => onPick(genre.name)}>
      <span className="genre-name">{genre.name}</span>
      <span className="genre-count">{t('import.tracksCount', { count: genre.count })}</span>
      <span className="genre-covers" aria-hidden="true">
        {covers.map((cover) => (
          <img key={cover} src={cover ?? ''} alt="" loading="lazy" />
        ))}
      </span>
    </button>
  );
}

/** Before anything is typed: what was looked for lately and the genres of the listener's likes. */
export function SearchStart({ onPick }: { onPick: (query: string) => void }) {
  const { t } = useTranslation();
  const { queries, removeQuery, clearHistory } = useSearchHistoryStore();
  // The same query as the sidebar's: nothing more is asked of the server.
  const { tracks } = useLikedTracks(ALL_LIKES_PAGE_SIZE, true);
  const genres = useMemo(() => likedGenres(tracks, GENRES), [tracks]);

  return (
    <div className="space-y-12">
      {queries.length > 0 && (
        <section>
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2 className="search-heading">{t('search.history')}</h2>
            <Button kind="quiet" className="px-3 text-[14px]" onClick={clearHistory}>
              {t('search.clearHistory')}
            </Button>
          </div>
          <ul className="recent">
            {queries.map((query) => (
              <li key={query}>
                <button type="button" onClick={() => onPick(query)}>
                  {query}
                </button>
                <button
                  type="button"
                  onClick={() => removeQuery(query)}
                  title={t('search.forget')}
                  aria-label={`${t('search.forget')}: ${query}`}
                >
                  <X size={14} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {genres.length > 0 && (
        <section>
          <h2 className="search-heading mb-4">{t('search.likedGenres')}</h2>
          <div className="genres">
            {genres.map((genre) => (
              <Genre key={genre.name} genre={genre} onPick={onPick} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
