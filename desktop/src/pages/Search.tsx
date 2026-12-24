import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PlaylistCard } from '../components/music/PlaylistCard';
import { TrackTableRow } from '../components/music/TrackTableRow';
import { SearchStart } from '../components/search/SearchStart';
import { TopResult } from '../components/search/TopResult';
import '../components/search/search.css';
import { Button } from '../components/ui/Button';
import { PageLight } from '../components/ui/PageLight';
import { Segmented } from '../components/ui/Segmented';
import { VirtualList } from '../components/ui/VirtualList';
import { CardsWait, Nothing, RowsWait } from '../components/ui/Waiting';
import { UserCard } from '../components/user/UserCard';
import { api } from '../lib/api';
import { art } from '../lib/formatters';
import {
  useInfiniteScroll,
  useSearchPlaylists,
  useSearchTracks,
  useSearchUsers,
} from '../lib/hooks';
import { LinkIcon, Loader2, Search as SearchIcon, WifiOff, X } from '../lib/icons';
import { useSearchHistoryStore } from '../stores/searchHistory';

/* ── URL Detection ───────────────────────────────────────── */

const SC_URL_RE = /^https?:\/\/(www\.|m\.|on\.)?soundcloud\.com\/.+/i;

function isSoundCloudUrl(input: string): boolean {
  return SC_URL_RE.test(input.trim());
}

/* ── Resolve Card ────────────────────────────────────────── */

function ResolveCard({ url, onDone }: { url: string; onDone: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [failed, setFailed] = useState<'link' | 'server' | null>(null);

  useEffect(() => {
    let cancelled = false;
    setFailed(null);

    api<{ kind: string; urn: string }>(`/resolve?url=${encodeURIComponent(url.trim())}`)
      .then((res) => {
        if (cancelled) return;
        const kind = res.kind;
        const urn = res.urn;
        if (kind === 'track') {
          navigate(`/track/${encodeURIComponent(urn)}`);
        } else if (kind === 'playlist' || kind === 'system-playlist') {
          navigate(`/playlist/${encodeURIComponent(urn)}`);
        } else if (kind === 'user') {
          navigate(`/user/${encodeURIComponent(urn)}`);
        } else {
          setFailed('link');
          return;
        }
        onDone();
      })
      .catch((e) => {
        if (cancelled) return;
        setFailed(e?.body ? 'link' : 'server');
      });

    return () => {
      cancelled = true;
    };
  }, [url, navigate, onDone]);

  return (
    <div role="status">
      <Nothing
        icon={failed ? <LinkIcon size={40} /> : <Loader2 size={40} className="animate-spin" />}
        title={t(failed ? 'search.linkFailed' : 'search.linkOpening')}
        desc={failed ? t(failed === 'link' ? 'search.linkNotFound' : 'search.error') : url.trim()}
      />
    </div>
  );
}

function Failed({ text, onRetry }: { text: string; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <Nothing icon={<WifiOff size={40} />} title={text}>
      <Button kind="main" className="px-5" onClick={onRetry}>
        {t('common.retry')}
      </Button>
    </Nothing>
  );
}

function NotFound({ query }: { query: string }) {
  const { t } = useTranslation();
  return (
    <Nothing
      icon={<SearchIcon size={40} />}
      title={t('search.noResults')}
      desc={t('search.noResultsDesc', { query })}
    />
  );
}

/* ── Isolated Search Results ──────────────────────────────── */

const SearchTracksTab = React.memo(function SearchTracksTab({ query }: { query: string }) {
  const { t } = useTranslation();
  const tracksQuery = useSearchTracks(query);
  const sentinelRef = useInfiniteScroll(
    !!tracksQuery.hasNextPage,
    !!tracksQuery.isFetchingNextPage,
    tracksQuery.fetchNextPage,
  );

  return (
    <div className="min-h-[400px]">
      {tracksQuery.isLoading ? (
        <RowsWait count={10} />
      ) : tracksQuery.isError ? (
        <Failed text={t('search.error')} onRetry={() => void tracksQuery.refetch()} />
      ) : tracksQuery.tracks.length === 0 ? (
        <NotFound query={query} />
      ) : (
        <>
          <TopResult track={tracksQuery.tracks[0]} queue={tracksQuery.tracks} query={query} />
          <VirtualList
            items={tracksQuery.tracks.slice(1)}
            rowHeight={56}
            overscan={8}
            disabled={tracksQuery.tracks.length < 40}
            getItemKey={(track) => track.urn}
            renderItem={(track, index) => (
              <TrackTableRow track={track} index={index + 1} queue={tracksQuery.tracks} />
            )}
          />
        </>
      )}
      <div ref={sentinelRef} className="h-20 flex items-center justify-center mt-6">
        {tracksQuery.isFetchingNextPage && (
          <Loader2 size={24} className="text-white/55 animate-spin" />
        )}
      </div>
    </div>
  );
});

const SearchPlaylistsTab = React.memo(function SearchPlaylistsTab({ query }: { query: string }) {
  const { t } = useTranslation();
  const playlistsQuery = useSearchPlaylists(query);
  const sentinelRef = useInfiniteScroll(
    !!playlistsQuery.hasNextPage,
    !!playlistsQuery.isFetchingNextPage,
    playlistsQuery.fetchNextPage,
  );

  return (
    <div className="min-h-[400px]">
      {playlistsQuery.isLoading ? (
        <CardsWait />
      ) : playlistsQuery.isError ? (
        <Failed
          text={t('search.playlistsUnavailable')}
          onRetry={() => void playlistsQuery.refetch()}
        />
      ) : playlistsQuery.playlists.length === 0 ? (
        <NotFound query={query} />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
          {playlistsQuery.playlists.map((p, i) => (
            <PlaylistCard key={`${p.urn}-${i}`} playlist={p} />
          ))}
        </div>
      )}
      <div ref={sentinelRef} className="h-20 flex items-center justify-center mt-6">
        {playlistsQuery.isFetchingNextPage && (
          <Loader2 size={24} className="text-white/55 animate-spin" />
        )}
      </div>
    </div>
  );
});

const SearchUsersTab = React.memo(function SearchUsersTab({ query }: { query: string }) {
  const { t } = useTranslation();
  const usersQuery = useSearchUsers(query);
  const sentinelRef = useInfiniteScroll(
    !!usersQuery.hasNextPage,
    !!usersQuery.isFetchingNextPage,
    usersQuery.fetchNextPage,
  );

  return (
    <div className="min-h-[400px]">
      {usersQuery.isLoading ? (
        <CardsWait round />
      ) : usersQuery.isError ? (
        <Failed text={t('search.error')} onRetry={() => void usersQuery.refetch()} />
      ) : usersQuery.users.length === 0 ? (
        <NotFound query={query} />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {usersQuery.users.map((u, i) => (
            <UserCard key={`${u.urn}-${i}`} user={u} />
          ))}
        </div>
      )}
      <div ref={sentinelRef} className="h-20 flex items-center justify-center mt-6">
        {usersQuery.isFetchingNextPage && (
          <Loader2 size={24} className="text-white/55 animate-spin" />
        )}
      </div>
    </div>
  );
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

  // The light of the page is the light of the first find.
  const first = useSearchTracks(activeTab === 'tracks' ? debouncedQuery : '').tracks[0];

  return (
    <div className="relative">
      <PageLight cover={art(first?.artwork_url, 't300x300')} />
      <div className="search-page space-y-10">
        <div className="search-line">
          <input
            type="text"
            value={inputValue}
            data-long={inputValue.length > 18 || undefined}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder={t('search.placeholder')}
            aria-label={t('nav.search')}
            autoFocus
          />
          {inputValue && (
            <Button
              kind="quiet"
              title={t('common.clear')}
              aria-label={t('common.clear')}
              icon={<X size={24} />}
              onClick={() => {
                setInputValue('');
                setResolveUrl(null);
              }}
            />
          )}
          {isUrl && !resolveUrl && (
            <p className="absolute top-full left-0 mt-1 flex items-center gap-2 text-[14px] text-white/75">
              <LinkIcon size={15} />
              {t('search.pressEnterToOpen')}
            </p>
          )}
        </div>

        {debouncedQuery && (
          <Segmented value={activeTab} options={[...tabs]} onChange={setActiveTab} />
        )}

        {resolveUrl && (
          <ResolveCard
            url={resolveUrl}
            onDone={() => {
              setInputValue('');
              setResolveUrl(null);
            }}
          />
        )}

        {!inputValue && !resolveUrl && <SearchStart onPick={handleHistorySelect} />}

        {!resolveUrl && debouncedQuery && activeTab === 'tracks' && (
          <SearchTracksTab query={debouncedQuery} />
        )}
        {!resolveUrl && debouncedQuery && activeTab === 'playlists' && (
          <SearchPlaylistsTab query={debouncedQuery} />
        )}
        {!resolveUrl && debouncedQuery && activeTab === 'users' && (
          <SearchUsersTab query={debouncedQuery} />
        )}
      </div>
    </div>
  );
});
