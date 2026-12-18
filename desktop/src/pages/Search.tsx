import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PlaylistCard } from '../components/music/PlaylistCard';
import { TrackTableRow } from '../components/music/TrackTableRow';
import { Segmented } from '../components/ui/Segmented';
import { VirtualList } from '../components/ui/VirtualList';
import { UserCard } from '../components/user/UserCard';
import { api } from '../lib/api';
import {
  useInfiniteScroll,
  useSearchPlaylists,
  useSearchTracks,
  useSearchUsers,
} from '../lib/hooks';
import { Clock, ExternalLink, Loader2, Search as SearchIcon, Trash2, X } from '../lib/icons';
import { useSearchHistoryStore } from '../stores/searchHistory';

/* ── Components ───────────────────────────────────────────── */

/* ── URL Detection ───────────────────────────────────────── */

const SC_URL_RE = /^https?:\/\/(www\.|m\.|on\.)?soundcloud\.com\/.+/i;

function isSoundCloudUrl(input: string): boolean {
  return SC_URL_RE.test(input.trim());
}

/* ── Resolve Card ────────────────────────────────────────── */

function ResolveCard({ url, onDone }: { url: string; onDone: () => void }) {
  const [attempt, setAttempt] = useState(0);
  return (
    <ResolveAttempt
      key={attempt}
      url={url}
      onDone={onDone}
      retry={() => setAttempt((next) => next + 1)}
    />
  );
}

function ResolveAttempt({
  url,
  onDone,
  retry,
}: {
  url: string;
  onDone: () => void;
  retry: () => void;
}) {
  const navigate = useNavigate();
  const [state, setState] = useState<'loading' | 'error' | 'success'>('loading');
  const { t } = useTranslation();
  useEffect(() => {
    let cancelled = false;
    setState('loading');

    api<{ kind: string; urn: string }>(`/resolve?url=${encodeURIComponent(url.trim())}`)
      .then((res) => {
        if (cancelled) return;
        setState('success');
        const kind = res.kind;
        const urn = res.urn;
        if (kind === 'track') {
          navigate(`/track/${encodeURIComponent(urn)}`);
        } else if (kind === 'playlist' || kind === 'system-playlist') {
          navigate(`/playlist/${encodeURIComponent(urn)}`);
        } else if (kind === 'user') {
          navigate(`/user/${encodeURIComponent(urn)}`);
        } else {
          setState('error');
          return;
        }
        onDone();
      })
      .catch(() => {
        if (!cancelled) setState('error');
      });

    return () => {
      cancelled = true;
    };
  }, [url, navigate, onDone]);

  return (
    <SearchFeedback
      title={t(state === 'error' ? 'search.studioLinkError' : 'search.studioResolving')}
      description={state === 'error' ? t('search.studioLinkHint') : url}
      loading={state !== 'error'}
      retry={state === 'error' ? retry : undefined}
    />
  );
}

function SearchFeedback({
  title,
  description,
  loading = false,
  retry,
}: {
  title: string;
  description: string;
  loading?: boolean;
  retry?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="studio-feedback" role={retry ? 'alert' : 'status'} aria-busy={loading}>
      {loading ? (
        <Loader2 className="animate-spin" size={23} aria-hidden="true" />
      ) : (
        <SearchIcon size={23} aria-hidden="true" />
      )}
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
        {retry && (
          <button className="studio-control" type="button" onClick={retry}>
            {t('common.retry')}
          </button>
        )}
      </div>
    </div>
  );
}

function SearchResultState({ loading = false, retry }: { loading?: boolean; retry?: () => void }) {
  const { t } = useTranslation();
  return (
    <SearchFeedback
      loading={loading}
      retry={retry}
      title={t(
        loading ? 'search.studioLoading' : retry ? 'search.studioSearchError' : 'search.noResults',
      )}
      description={t(
        loading
          ? 'search.studioLoadingHint'
          : retry
            ? 'search.studioSearchErrorHint'
            : 'search.studioNoResultsHint',
      )}
    />
  );
}

/* ── Search History ──────────────────────────────────────── */

const SearchHistory = React.memo(function SearchHistory({
  onSelect,
}: {
  onSelect: (query: string) => void;
}) {
  const { t } = useTranslation();
  const { queries, removeQuery, clearHistory } = useSearchHistoryStore();

  if (queries.length === 0) return null;

  return (
    <div className="studio-search-history">
      <div className="flex items-center justify-between mb-3 px-1">
        <span className="text-[12px] font-semibold text-white/30 uppercase tracking-wider">
          {t('search.history')}
        </span>
        <button
          type="button"
          onClick={clearHistory}
          className="flex items-center gap-1.5 text-[11px] text-white/25 hover:text-white/60 transition-colors cursor-pointer"
        >
          <Trash2 size={11} />
          {t('search.clearHistory')}
        </button>
      </div>
      <div className="flex flex-col gap-0.5">
        {queries.map((query) => (
          <div
            key={query}
            className="group flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.04] transition-all duration-200 cursor-pointer"
            onClick={() => onSelect(query)}
          >
            <Clock size={13} className="text-white/20 shrink-0" />
            <span className="flex-1 text-[13px] text-white/60 group-hover:text-white/90 transition-colors truncate">
              {query}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                removeQuery(query);
              }}
              className="opacity-0 group-hover:opacity-100 w-5 h-5 flex items-center justify-center text-white/20 hover:text-white/60 transition-all cursor-pointer shrink-0"
            >
              <X size={11} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
});

/* ── Isolated Search Results ──────────────────────────────── */

const SearchTracksTab = React.memo(function SearchTracksTab({ query }: { query: string }) {
  const tracksQuery = useSearchTracks(query);
  const sentinelRef = useInfiniteScroll(
    !!tracksQuery.hasNextPage,
    !!tracksQuery.isFetchingNextPage,
    tracksQuery.fetchNextPage,
  );

  return (
    <div className="studio-search-results">
      {tracksQuery.isLoading ? (
        <SearchResultState loading />
      ) : tracksQuery.isError && tracksQuery.tracks.length === 0 ? (
        <SearchResultState retry={() => void tracksQuery.refetch()} />
      ) : tracksQuery.tracks.length === 0 ? (
        <SearchResultState />
      ) : (
        <VirtualList
          items={tracksQuery.tracks}
          rowHeight={56}
          overscan={8}
          disabled={tracksQuery.tracks.length < 40}
          getItemKey={(track) => track.urn}
          renderItem={(track, index) => (
            <TrackTableRow track={track} index={index} queue={tracksQuery.tracks} />
          )}
        />
      )}
      <div ref={sentinelRef} className="min-h-6 flex items-center justify-center mt-4">
        {tracksQuery.isFetchingNextPage && (
          <Loader2 size={24} className="text-white/20 animate-spin" />
        )}
      </div>
    </div>
  );
});

const SearchPlaylistsTab = React.memo(function SearchPlaylistsTab({ query }: { query: string }) {
  const playlistsQuery = useSearchPlaylists(query);
  const sentinelRef = useInfiniteScroll(
    !!playlistsQuery.hasNextPage,
    !!playlistsQuery.isFetchingNextPage,
    playlistsQuery.fetchNextPage,
  );

  return (
    <div className="studio-search-results">
      {playlistsQuery.isLoading ? (
        <SearchResultState loading />
      ) : playlistsQuery.isError && playlistsQuery.playlists.length === 0 ? (
        <SearchResultState retry={() => void playlistsQuery.refetch()} />
      ) : playlistsQuery.playlists.length === 0 ? (
        <SearchResultState />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
          {playlistsQuery.playlists.map((p, i) => (
            <PlaylistCard key={`${p.urn}-${i}`} playlist={p} />
          ))}
        </div>
      )}
      <div ref={sentinelRef} className="min-h-6 flex items-center justify-center mt-4">
        {playlistsQuery.isFetchingNextPage && (
          <Loader2 size={24} className="text-white/20 animate-spin" />
        )}
      </div>
    </div>
  );
});

const SearchUsersTab = React.memo(function SearchUsersTab({ query }: { query: string }) {
  const usersQuery = useSearchUsers(query);
  const sentinelRef = useInfiniteScroll(
    !!usersQuery.hasNextPage,
    !!usersQuery.isFetchingNextPage,
    usersQuery.fetchNextPage,
  );

  return (
    <div className="studio-search-results">
      {usersQuery.isLoading ? (
        <SearchResultState loading />
      ) : usersQuery.isError && usersQuery.users.length === 0 ? (
        <SearchResultState retry={() => void usersQuery.refetch()} />
      ) : usersQuery.users.length === 0 ? (
        <SearchResultState />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {usersQuery.users.map((u, i) => (
            <UserCard key={`${u.urn}-${i}`} user={u} />
          ))}
        </div>
      )}
      <div ref={sentinelRef} className="min-h-6 flex items-center justify-center mt-4">
        {usersQuery.isFetchingNextPage && (
          <Loader2 size={24} className="text-white/20 animate-spin" />
        )}
      </div>
    </div>
  );
});

const SearchEmpty = React.memo(function SearchEmpty() {
  const { t } = useTranslation();
  return <SearchFeedback title={t('search.studioIdleTitle')} description={t('search.hint')} />;
});

/* ── Search Page ──────────────────────────────────────────── */

export const Search = React.memo(() => {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const urlQuery = searchParams.get('q')?.trim() ?? '';
  const [inputValue, setInputValue] = useState(urlQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(() =>
    urlQuery && !isSoundCloudUrl(urlQuery) ? urlQuery : '',
  );
  const [activeTab, setActiveTab] = useState<'tracks' | 'playlists' | 'users'>('tracks');
  const [resolveUrl, setResolveUrl] = useState<string | null>(() =>
    urlQuery && isSoundCloudUrl(urlQuery) ? urlQuery : null,
  );

  const addQuery = useSearchHistoryStore((s) => s.addQuery);

  useEffect(() => {
    if (!urlQuery) return;
    setInputValue(urlQuery);
    if (isSoundCloudUrl(urlQuery)) {
      setDebouncedQuery('');
      setResolveUrl(urlQuery);
    } else {
      setResolveUrl(null);
      setDebouncedQuery(urlQuery);
      addQuery(urlQuery);
    }
  }, [urlQuery, addQuery]);

  const isUrl = isSoundCloudUrl(inputValue);

  // Debounce logic — skip debounce for URLs
  useEffect(() => {
    if (isUrl) {
      setDebouncedQuery('');
      return;
    }
    setResolveUrl(null);
    const handler = setTimeout(() => {
      const q = inputValue.trim();
      setDebouncedQuery(q);
      if (q) addQuery(q);
    }, 500);
    return () => clearTimeout(handler);
  }, [inputValue, isUrl, addQuery]);

  // Handle Enter for URL resolve
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && isUrl) {
      setResolveUrl(inputValue.trim());
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const pasted = e.clipboardData.getData('text');
    if (isSoundCloudUrl(pasted)) {
      e.preventDefault();
      setInputValue(pasted);
      setResolveUrl(pasted.trim());
    }
  };

  const handleHistorySelect = (query: string) => {
    setInputValue(query);
    setDebouncedQuery(query);
  };

  const tabs = [
    { id: 'tracks', label: t('search.tracks') },
    { id: 'playlists', label: t('search.playlists') },
    { id: 'users', label: t('search.users') },
  ] as const;

  const historyQueries = useSearchHistoryStore((s) => s.queries);
  const showHistory = !inputValue && !resolveUrl && historyQueries.length > 0;
  const showEmpty = !inputValue && !resolveUrl && historyQueries.length === 0;

  const finishResolve = useCallback(() => {
    setInputValue('');
    setResolveUrl(null);
  }, []);

  return (
    <section className="studio-page studio-search" aria-labelledby="studio-search-title">
      <header className="studio-page-heading">
        <div>
          <h1 id="studio-search-title">{t('search.studioTitle')}</h1>
          <p>{t('search.studioDescription')}</p>
        </div>
      </header>
      <div className="studio-search-form">
        {isUrl ? (
          <ExternalLink size={21} aria-hidden="true" />
        ) : (
          <SearchIcon size={21} aria-hidden="true" />
        )}
        <input
          type="search"
          aria-label={t('search.placeholder')}
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          placeholder={t('search.placeholder')}
          className="[&::-webkit-search-cancel-button]:hidden"
          autoFocus
        />
        {inputValue && (
          <button
            type="button"
            onClick={() => {
              setInputValue('');
              setResolveUrl(null);
            }}
            aria-label={t('common.clear')}
            className="studio-control studio-square"
          >
            <X size={18} />
          </button>
        )}
      </div>
      {isUrl && !resolveUrl && <p className="studio-search-hint">{t('search.pressEnterToOpen')}</p>}

      {/* Tabs */}
      {debouncedQuery && (
        <div className="studio-search-tabs">
          <Segmented value={activeTab} options={[...tabs]} onChange={setActiveTab} />
        </div>
      )}

      {resolveUrl && <ResolveCard url={resolveUrl} onDone={finishResolve} />}

      {/* History (when input is empty) */}
      {showHistory && <SearchHistory onSelect={handleHistorySelect} />}

      {/* Empty state (when input is empty and no history) */}
      {showEmpty && <SearchEmpty />}

      {/* Results */}
      {!resolveUrl && debouncedQuery && activeTab === 'tracks' && (
        <SearchTracksTab query={debouncedQuery} />
      )}
      {!resolveUrl && debouncedQuery && activeTab === 'playlists' && (
        <SearchPlaylistsTab query={debouncedQuery} />
      )}
      {!resolveUrl && debouncedQuery && activeTab === 'users' && (
        <SearchUsersTab query={debouncedQuery} />
      )}
    </section>
  );
});
