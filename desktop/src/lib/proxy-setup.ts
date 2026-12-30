import { useAppStatusStore } from '../stores/app-status';
import { useSettingsStore } from '../stores/settings';
import { useTrackVideoStore } from '../stores/track-video';
import { API_HOSTS } from './constants';
import { trackedInvoke as invoke } from './diagnostics';
import { fetch } from './net';
import { proxyChanged, proxyInUse, proxyKnown, proxyUrl, setProxyInUse } from './proxy';
import { queryClient } from './query-client';

const ANSWER_MS = 8000;

/** Tells both sides of the chosen proxy, and follows the settings after that. They have been read. */
export async function setupProxy() {
  const url = proxyUrl(useSettingsStore.getState().proxy);
  setProxyInUse(url);
  if (url) await invoke('set_proxy', { url });
  useSettingsStore.subscribe((s) => {
    const next = proxyUrl(s.proxy);
    if (next === proxyInUse()) return;
    setProxyInUse(next);
    void invoke('set_proxy', { url: next })
      .catch((e) => console.error('[Proxy]', e))
      .then(() => {
        // What did not load the old way is asked for again.
        useAppStatusStore.getState().setBackendReachable(true);
        useTrackVideoStore.setState({ failed: {} });
        proxyChanged();
        return queryClient.invalidateQueries();
      });
  });
  proxyKnown();
}

/** Whether anything answers through the proxy; any answer of any server will do. */
export function proxyAnswers(): Promise<boolean> {
  return new Promise((resolve) => {
    const asked = API_HOSTS.map((host) =>
      fetch(host, { method: 'HEAD' }).then(() => resolve(true)),
    );
    void Promise.allSettled(asked).then(() => resolve(false));
    setTimeout(() => resolve(false), ANSWER_MS);
  });
}
