import {
  type ComponentType,
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { Toaster } from 'sonner';
import { useShallow } from 'zustand/shallow';
import { AppShell } from './components/layout/AppShell';
import { MiniPlayer } from './components/layout/MiniPlayer';
import { ReAuthOverlay } from './components/ReAuthOverlay';
import { ThemeProvider } from './components/ThemeProvider';
import { AppTooltip } from './components/ui/AppTooltip';
import { Button } from './components/ui/Button';
import { LiquidGlassDefs } from './components/ui/LiquidGlassDefs';
import { Nothing, PageWait } from './components/ui/Waiting';
import { ApiError } from './lib/api';
import { CHECK_UPDATES } from './lib/constants';
import { AlertCircle, Check, Info, WifiOff } from './lib/icons';
import { resumeImports } from './lib/link-import';
import { isBusy, untilAnswered } from './lib/server-busy';
import { initSleepTimer } from './lib/sleep-timer';
import { checkForAppUpdate, type GithubRelease } from './lib/update-check';
import { getAppMode, useAppStatusStore } from './stores/app-status';
import { useAuthStore } from './stores/auth';
import { useCachedUrnsStore } from './stores/cached-urns';
import { useMiniPlayerStore } from './stores/mini-player';
import { useSessionExpiryStore } from './stores/session-expiry';
import { type StartupPage, useSettingsStore } from './stores/settings';

// Start the 1-second sleep-timer tick immediately (safe to call multiple times)
initSleepTimer();
// Imports that were still searching when the app closed carry on in the background.
resumeImports();

const pages: (() => Promise<unknown>)[] = [];
/** A page in its own file, so the window opens fast; all of them are read soon after (below). */
function page(load: () => Promise<{ default: ComponentType }>) {
  const Late = lazy(load);
  let ready: ComponentType | undefined;
  pages.push(async () => {
    ready = (await load()).default;
  });
  // `lazy` shows the loading screen even for a file it already has. A page keeps the kind it
  // started with: changing it under way would draw the page anew.
  return function Page() {
    const [View] = useState(() => ready ?? Late);
    return <View />;
  };
}
const Home = page(() => import('./pages/Home').then((module) => ({ default: module.Home })));
const Library = page(() =>
  import('./pages/Library').then((module) => ({ default: module.Library })),
);
const Login = page(() => import('./pages/Login').then((module) => ({ default: module.Login })));
const PlaylistPage = page(() =>
  import('./pages/PlaylistPage').then((module) => ({ default: module.PlaylistPage })),
);
const OfflinePage = page(() =>
  import('./pages/OfflinePage').then((module) => ({ default: module.OfflinePage })),
);
const Search = page(() => import('./pages/Search').then((module) => ({ default: module.Search })));
const Settings = page(() =>
  import('./pages/Settings').then((module) => ({ default: module.Settings })),
);
const TrackPage = page(() =>
  import('./pages/TrackPage').then((module) => ({ default: module.TrackPage })),
);
const UserPage = page(() =>
  import('./pages/UserPage').then((module) => ({ default: module.UserPage })),
);
const ArtistPage = page(() =>
  import('./pages/ArtistPage').then((module) => ({ default: module.ArtistPage })),
);
const ImportPage = page(() =>
  import('./pages/ImportPage').then((module) => ({ default: module.ImportPage })),
);
const AlbumPage = page(() =>
  import('./pages/AlbumPage').then((module) => ({ default: module.AlbumPage })),
);
const Discover = page(() =>
  import('./pages/Discover').then((module) => ({ default: module.Discover })),
);
const LikedPage = page(() =>
  import('./pages/LikedPage').then((module) => ({ default: module.LikedPage })),
);
const HistoryPage = page(() =>
  import('./pages/HistoryPage').then((module) => ({ default: module.HistoryPage })),
);
const UpdateChecker = lazy(() =>
  import('./components/UpdateChecker').then((module) => ({ default: module.UpdateChecker })),
);

// The files lie on this disk: read ahead, a click opens the page without a loading screen between.
setTimeout(() => {
  for (const load of pages) void load().catch(() => {});
}, 1500);

const STARTUP_PAGE_ROUTES: Record<StartupPage, string> = {
  home: '/home',
  search: '/search',
  library: '/library',
  settings: '/settings',
};

function StartPageRedirect() {
  const startupPage = useSettingsStore((s) => s.startupPage);
  return <Navigate to={STARTUP_PAGE_ROUTES[startupPage]} replace />;
}

export default function App() {
  const { isAuthenticated, sessionId, fetchUser } = useAuthStore(
    useShallow((s) => ({
      isAuthenticated: s.isAuthenticated,
      sessionId: s.sessionId,
      fetchUser: s.fetchUser,
    })),
  );
  const [availableRelease, setAvailableRelease] = useState<GithubRelease | null>(null);
  const dismissedReleaseTagRef = useRef<string | null>(null);
  const handleUpdateDismiss = useCallback(() => {
    setAvailableRelease((prev) => {
      if (prev) dismissedReleaseTagRef.current = prev.tag_name;
      return null;
    });
  }, []);
  const appMode = useAppStatusStore((s) =>
    s.offlineBypass || !s.navigatorOnline || !s.backendReachable ? 'offline' : 'online',
  );
  // Offline-only shell (limited routes + forced /offline redirect) should only appear when
  // the device is actually offline OR the user explicitly chose offline bypass. A transient
  // backend failure should NOT block the login page — the user must be able to retry.
  const showOfflineOnlyShell = useAppStatusStore(
    (s) => !isAuthenticated && !sessionId && (!s.navigatorOnline || s.offlineBypass),
  );

  const isMini = useMiniPlayerStore((s) => s.isMini);
  const panelStyle = useSettingsStore((s) => s.panelStyle);
  const hasLocalSession = Boolean(sessionId);
  const canUseMainShell = isAuthenticated || hasLocalSession;
  // Toggle body.mini so CSS can make #root transparent (enables real backdrop-filter glass)
  // Also clip <html> to border-radius so WebView corners are truly transparent (not square cutouts)
  useEffect(() => {
    document.body.classList.toggle('mini', isMini);
  }, [isMini]);

  // Panel style: html.no-glass = flat, html.liquid-glass = see-through glass, neither = gloss.
  useEffect(() => {
    const root = document.documentElement.classList;
    root.toggle('no-glass', panelStyle === 'flat');
    root.toggle('liquid-glass', panelStyle === 'liquid');
  }, [panelStyle]);

  useEffect(() => {
    void useCachedUrnsStore.getState().hydrate();
  }, []);

  useEffect(() => {
    const syncOnline = () => {
      const online = navigator.onLine;
      const appStatus = useAppStatusStore.getState();
      appStatus.setNavigatorOnline(online);
      // When the browser comes back online, optimistically assume the backend is reachable
      // so that the fetchUser effect can re-run and re-authenticate.
      if (online) {
        appStatus.setBackendReachable(true);
      }
    };

    syncOnline();
    window.addEventListener('online', syncOnline);
    window.addEventListener('offline', syncOnline);
    return () => {
      window.removeEventListener('online', syncOnline);
      window.removeEventListener('offline', syncOnline);
    };
  }, []);

  useEffect(() => {
    if (!sessionId || appMode !== 'online') {
      return;
    }

    let cancelled = false;

    // A busy server holds back the profile, not the app: it opens with the saved session meanwhile.
    const askProfile = () =>
      fetchUser().catch((error) => {
        if (!cancelled && isBusy(error)) useAuthStore.setState({ isAuthenticated: true });
        throw error;
      });

    untilAnswered(askProfile, () => !cancelled).catch((error) => {
      if (cancelled) return;

      if (error instanceof ApiError && error.status === 401) {
        useSessionExpiryStore.getState().setSessionExpired(true);
        return;
      }

      if (getAppMode() !== 'online') {
        return;
      }

      console.warn('[Auth] Keeping local session after /me bootstrap failure:', error);
      useAuthStore.setState({ isAuthenticated: true });
    });

    void import('./lib/dislikes').then(({ loadAllDislikedIds }) => {
      if (!cancelled) void loadAllDislikedIds();
    });

    return () => {
      cancelled = true;
    };
  }, [appMode, fetchUser, sessionId]);

  // Periodic connectivity recovery: if the backend became unreachable but the browser is still
  // online, retry every 15 s so that a transient server blip doesn't leave the app in offline
  // mode forever (the retry just marks backendReachable=true optimistically; the next real API
  // call will confirm or deny).
  useEffect(() => {
    if (appMode === 'online') return; // already online, nothing to do

    const id = setInterval(() => {
      const { navigatorOnline, offlineBypass } = useAppStatusStore.getState();
      if (navigatorOnline && !offlineBypass) {
        useAppStatusStore.getState().setBackendReachable(true);
      }
    }, 15_000);

    return () => clearInterval(id);
  }, [appMode]);

  useEffect(() => {
    if (!CHECK_UPDATES || !isAuthenticated || appMode !== 'online') {
      setAvailableRelease(null);
      return;
    }

    let cancelled = false;
    const checkUpdates = () => {
      checkForAppUpdate()
        .then((release) => {
          if (cancelled) return;
          if (release && release.tag_name === dismissedReleaseTagRef.current) return;
          setAvailableRelease(release);
        })
        .catch(() => {});
    };

    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(checkUpdates, { timeout: 1200 });
      return () => {
        cancelled = true;
        window.cancelIdleCallback(id);
      };
    }

    const id = setTimeout(checkUpdates, 1);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [appMode, isAuthenticated]);

  // Mini-player: render a compact standalone view, bypassing all routing/shell
  if (isMini) {
    return (
      <ThemeProvider>
        <LiquidGlassDefs />
        <MiniPlayer />
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider>
      <LiquidGlassDefs />
      <AppTooltip />
      <Toaster
        theme="dark"
        position="top-center"
        offset={56}
        // Laid out from the start: under the cursor nothing moves, the messages only stay longer.
        expand
        visibleToasts={2}
        gap={8}
        icons={{
          success: <Check size={14} />,
          info: <Info size={20} />,
          error: <AlertCircle size={20} />,
        }}
        toastOptions={{ className: 'app-toast' }}
      />
      <ReAuthOverlay />
      <BrowserRouter>
        {showOfflineOnlyShell ? (
          <Routes>
            <Route element={<AppShell />}>
              <Route index element={<Navigate to="/offline" replace />} />
              <Route
                path="offline"
                element={
                  <RouteLoader>
                    <OfflinePage />
                  </RouteLoader>
                }
              />
              <Route
                path="settings"
                element={
                  <RouteLoader>
                    <Settings />
                  </RouteLoader>
                }
              />
              <Route path="*" element={<Navigate to="/offline" replace />} />
            </Route>
          </Routes>
        ) : !canUseMainShell ? (
          <Suspense fallback={<AppLoadingScreen fullscreen />}>
            <Login />
          </Suspense>
        ) : (
          <>
            {availableRelease && (
              <Suspense fallback={null}>
                <UpdateChecker release={availableRelease} onDismiss={handleUpdateDismiss} />
              </Suspense>
            )}
            <Routes>
              <Route element={<AppShell />}>
                <Route index element={<StartPageRedirect />} />
                <Route
                  path="home"
                  element={
                    <RouteLoader online>
                      <Home />
                    </RouteLoader>
                  }
                />
                <Route
                  path="search"
                  element={
                    <RouteLoader online>
                      <Search />
                    </RouteLoader>
                  }
                />
                <Route
                  path="liked"
                  element={
                    <RouteLoader>
                      <LikedPage />
                    </RouteLoader>
                  }
                />
                <Route
                  path="history"
                  element={
                    <RouteLoader>
                      <HistoryPage />
                    </RouteLoader>
                  }
                />
                <Route
                  path="library"
                  element={
                    <RouteLoader>
                      <Library />
                    </RouteLoader>
                  }
                />
                <Route
                  path="offline"
                  element={
                    <RouteLoader>
                      <OfflinePage />
                    </RouteLoader>
                  }
                />
                <Route
                  path="track/:urn"
                  element={
                    <RouteLoader online>
                      <TrackPage />
                    </RouteLoader>
                  }
                />
                <Route
                  path="playlist/:urn"
                  element={
                    <RouteLoader>
                      <PlaylistPage />
                    </RouteLoader>
                  }
                />
                <Route
                  path="user/:urn"
                  element={
                    <RouteLoader online>
                      <UserPage />
                    </RouteLoader>
                  }
                />
                <Route
                  path="artist/:id"
                  element={
                    <RouteLoader online>
                      <ArtistPage />
                    </RouteLoader>
                  }
                />
                <Route
                  path="import/:id"
                  element={
                    <RouteLoader>
                      <ImportPage />
                    </RouteLoader>
                  }
                />
                <Route
                  path="album/:id"
                  element={
                    <RouteLoader online>
                      <AlbumPage />
                    </RouteLoader>
                  }
                />
                <Route
                  path="discover"
                  element={
                    <RouteLoader online>
                      <Discover />
                    </RouteLoader>
                  }
                />
                {/* SoundWave lives at the top of Home; the old separate page redirects there. */}
                <Route path="soundwave" element={<Navigate to="/home" replace />} />
                <Route
                  path="settings"
                  element={
                    <RouteLoader>
                      <Settings />
                    </RouteLoader>
                  }
                />
              </Route>
            </Routes>
          </>
        )}
      </BrowserRouter>
    </ThemeProvider>
  );
}

/** `online` pages only load from the server, so offline they show a notice instead. */
function RouteLoader({ children, online = false }: { children: ReactNode; online?: boolean }) {
  // Not on `backendReachable`: a server blip should leave the page able to retry.
  const offline = useAppStatusStore((s) => online && (s.offlineBypass || !s.navigatorOnline));
  if (offline) return <OfflineNotice />;
  return <Suspense fallback={<AppLoadingScreen />}>{children}</Suspense>;
}

function OfflineNotice() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const bypass = useAppStatusStore((s) => s.offlineBypass);
  return (
    <Nothing
      icon={<WifiOff size={40} />}
      title={t('offline.pageTitle')}
      desc={t('offline.pageDesc')}
    >
      <Button kind="main" className="px-5" onClick={() => navigate('/offline')}>
        {t('offline.openLibrary')}
      </Button>
      {bypass && (
        <Button
          className="px-5"
          onClick={() => useAppStatusStore.getState().setOfflineBypass(false)}
        >
          {t('offline.tryOnline')}
        </Button>
      )}
    </Nothing>
  );
}

/** The whole window waits: the same picture as in index.html, so the start is one screen. */
function AppLoadingScreen({ fullscreen = false }: { fullscreen?: boolean }) {
  const { t } = useTranslation();
  if (!fullscreen) return <PageWait />;
  return (
    <div role="status" aria-label={t('common.loading')} className="launch">
      <span>
        {['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((bar) => (
          <i key={bar} />
        ))}
      </span>
      SoundCloud Mod
    </div>
  );
}
