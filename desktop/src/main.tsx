import { QueryClientProvider } from '@tanstack/react-query';
import { getCurrentWindow } from '@tauri-apps/api/window';
import React from 'react';
import ReactDOM from 'react-dom/client';
// First: keeps recent warnings and errors for "Report a problem".
import './lib/report';
import App from './App';
import { AppErrorBoundary, CrashScreen } from './components/AppErrorBoundary';
import { changeAppLanguage } from './i18n';
import { setupCacheMaintenance } from './lib/cache';
import { setServerPorts } from './lib/constants';
import { trackedInvoke as invoke, setupUiWatchdog } from './lib/diagnostics';
import { setupProxy } from './lib/proxy-setup';
import { queryClient } from './lib/query-client';
import { startupStep, waitForHydration } from './lib/startup-runtime';
import { initUiScale } from './lib/ui-scale';
import { useAuthStore } from './stores/auth';
import './index.css';
import { setupIce } from './lib/ice-setup';
import { keepAppMenus } from './lib/native-menu';
import { useSettingsStore } from './stores/settings';

function scheduleAfterFirstPaint(task: () => void) {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if ('requestIdleCallback' in window) {
        window.requestIdleCallback(() => task(), { timeout: 1500 });
      } else {
        setTimeout(task, 1);
      }
    });
  });
}

function startDeferredRuntime() {
  scheduleAfterFirstPaint(() => {
    setupUiWatchdog();
    setupCacheMaintenance();
    void initUiScale().catch((error) => console.warn('[Startup] zoom unavailable:', error));
    void import('./lib/tray');
    void import('./lib/audio');
    void import('./lib/discord');
    void import('./lib/global-shortcut-runtime').then(({ restoreGlobalShortcuts }) =>
      restoreGlobalShortcuts(),
    );
  });
}

/** Set by bootstrap right before React takes over, so a late failure does not mount twice. */
let appRendered = false;

function showStartupFailure(error: unknown) {
  console.error('[Startup] bootstrap failed:', error);
  const root = document.getElementById('root');
  if (!root || appRendered) return;
  // Render immediately, even when loading the locale was itself the failure.
  ReactDOM.createRoot(root).render(<CrashScreen error={error} />);
}

async function bootstrap() {
  // The tray popup window loads this page too but only needs its menu.
  if (getCurrentWindow().label === 'tray-menu') {
    const root = document.getElementById('root')!;
    root.style.background = 'transparent';
    const { TrayMenu } = await import('./components/TrayMenu');
    setupIce();
    keepAppMenus();
    ReactDOM.createRoot(root).render(<TrayMenu />);
    return;
  }
  // Persist starts both reads on import. Do not start a second settings read or wait
  // on optional window zoom before the user can see the shell. Auth and settings
  // must really be hydrated; proceeding with empty defaults could overwrite local data.
  const [ports] = await Promise.all([
    startupStep('native services', invoke<[number, number, string]>('get_server_ports')),
    waitForHydration(useAuthStore.persist, 'saved session'),
    waitForHydration(useSettingsStore.persist, 'saved settings'),
    // Install capture listeners before any first-frame <img> can fail.
    startupStep('artwork handlers', import('./lib/scproxy')),
  ]);
  setServerPorts(...ports);
  await startupStep('proxy', setupProxy());
  await startupStep('language', changeAppLanguage(useSettingsStore.getState().language));

  setupIce();
  keepAppMenus();
  appRendered = true;
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <AppErrorBoundary>
          <App />
        </AppErrorBoundary>
      </QueryClientProvider>
    </React.StrictMode>,
  );

  void startDeferredRuntime();
}

void bootstrap().catch(showStartupFailure);
