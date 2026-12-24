import { type ClientOptions, fetch } from '@tauri-apps/plugin-http';
import { toast } from 'sonner';
import { useAppStatusStore } from '../stores/app-status';
import { noteAuthGap, noteRateLimit, noteSuccess } from './auth-recovery';
import { API_HOSTS } from './constants';
import { logHttpError, logHttpFailure, trackAsync } from './diagnostics';
import { markHealthy, markUnhealthy, pickHealthy } from './host-health';

import { getSessionId, getSessionRevision } from './live-session';

export { getSessionId, setSessionId } from './live-session';

// ─── Error ──────────────────────────────────────────────────

export class ApiError extends Error {
  constructor(
    public status: number,
    public body: string,
  ) {
    super(`API ${status}: ${body}`);
    this.name = 'ApiError';
  }
}

// ─── Helpers ────────────────────────────────────────────────

const DEFAULT_TIMEOUT_MS = 15_000;

/**
 * Not `AbortSignal.timeout`: it cannot be called off, and the plugin fails when it is told to abort
 * a request that has ended long ago.
 */
export function fetchWithTimeout(
  url: string,
  options: RequestInit & ClientOptions,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(new DOMException('Timeout', 'TimeoutError')),
    timeoutMs,
  );

  // Forward an external AbortSignal (e.g. TanStack Query's cancellation) to our controller
  // so that navigation away from a page aborts the in-flight request immediately.
  const externalSignal = options.signal as AbortSignal | undefined | null;
  const forwardAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal?.aborted) forwardAbort();
  else externalSignal?.addEventListener('abort', forwardAbort, { once: true });

  return fetch(url, { ...options, signal: controller.signal }).finally(() => {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', forwardAbort);
  });
}

function handleApiError(err: ApiError): void {
  if (err.status >= 500) {
    // Deduplicate: same status code reuses the same toast ID
    toast.error(`Server error (${err.status})`, {
      id: `api-server-error-${err.status}`,
      duration: 4000,
    });
  } else if (err.status >= 400 && err.status !== 401 && err.status !== 404) {
    // 404 = endpoint/resource gone on the backend; not actionable, don't spam toasts.
    try {
      const parsed = JSON.parse(err.body);
      const msg: string = parsed.message || parsed.error || '';
      // Suppress subscription-gate errors — they're not actionable for the user.
      if (/star|subscription|premium|boosty/i.test(msg)) return;
      toast.error(msg || `Error ${err.status}`);
    } catch {
      toast.error(`Error ${err.status}`);
    }
  }
}

// ─── Main API client ────────────────────────────────────────

export interface ApiOptions extends RequestInit {
  /** Suppress the automatic error toast. The error is still thrown to the caller. */
  silent?: boolean;
}

export async function apiRequest<T = unknown>(
  path: string,
  options: ApiOptions = {},
  timeoutMs?: number,
): Promise<T> {
  const { silent, ...fetchOptions } = options;
  const headers = new Headers(fetchOptions.headers);
  return _apiRequestInner<T>(path, options, timeoutMs, { silent, fetchOptions, headers });
}

async function _apiRequestInner<T>(
  path: string,
  _options: ApiOptions,
  timeoutMs: number | undefined,
  ctx: {
    silent: boolean | undefined;
    fetchOptions: Omit<ApiOptions, 'silent'>;
    headers: Headers;
    retried?: boolean;
  },
): Promise<T> {
  const { silent, fetchOptions, headers } = ctx;
  // Offline mode chosen by hand: no request leaves the app; pages fall back to saved copies.
  if (useAppStatusStore.getState().offlineBypass) {
    throw new Error('Offline mode');
  }
  const revision = getSessionRevision();
  const sessionId = getSessionId();
  // Защита от попадания строки "undefined"/"null" в header при апгрейдах формата API.
  if (sessionId && sessionId !== 'undefined' && sessionId !== 'null') {
    headers.set('x-session-id', sessionId);
  }

  if (!headers.has('Content-Type') && fetchOptions.body)
    headers.set('Content-Type', 'application/json');

  const method = fetchOptions.method ?? 'GET';
  const label = `${method.toUpperCase()} ${path}`;
  const base = pickHealthy(API_HOSTS);
  const url = `${base}${path}`;

  try {
    const res = await trackAsync(
      `http:${label}`,
      fetchWithTimeout(url, { ...fetchOptions, headers }, timeoutMs),
    );

    if (revision !== getSessionRevision()) throw new DOMException('Session changed', 'AbortError');
    markHealthy(base);
    useAppStatusStore.getState().setBackendReachable(true);

    if (!res.ok) {
      const body = await res.text();
      const err = new ApiError(res.status, body);
      if (revision !== getSessionRevision())
        throw new DOMException('Session changed', 'AbortError');
      logHttpError(label, res.status, url, body);

      // 429: rate-limit — fail fast, auth-recovery counts hits and triggers
      // silent renewal after 3+ events in 15 s. No toast, no retry.
      if (res.status === 429) {
        noteRateLimit();
        console.warn(`[RateLimit] 429 on ${path} — failing fast`);
        throw err;
      }

      // 401: trigger auth-recovery orchestrator
      if (res.status === 401) {
        noteAuthGap();
        console.error(`HTTP ERROR: url: ${path}, `, err);
        throw err;
      }

      // Background loads (GET) fail quietly — the page shows its own empty/error state.
      // Only user actions (POST/PUT/DELETE) get a toast.
      if (!silent && method.toUpperCase() !== 'GET') handleApiError(err);
      console.error(`HTTP ERROR: url: ${path}, `, err);
      throw err;
    }

    noteSuccess();
    const ct = res.headers.get('content-type');
    const reply = await (ct?.includes('application/json') ? res.json() : (res.text() as T));

    if (revision !== getSessionRevision()) throw new DOMException('Session changed', 'AbortError');
    if (typeof reply === 'string') {
      try {
        return JSON.parse(reply) as T;
      } catch {}
    }

    return reply;
  } catch (error) {
    // Already handled ApiError — rethrow
    if (revision !== getSessionRevision()) throw new DOMException('Session changed', 'AbortError');
    if (error instanceof ApiError || fetchOptions.signal?.aborted) throw error;
    // Network error / timeout: this host is down. A read is tried once more on the next
    // healthy host (writes are not: the first may have reached the server).
    logHttpFailure(label, url, error);
    markUnhealthy(base);
    const next = pickHealthy(API_HOSTS);
    if (next !== base && method.toUpperCase() === 'GET' && !ctx.retried) {
      return _apiRequestInner<T>(path, _options, timeoutMs, { ...ctx, retried: true });
    }
    useAppStatusStore.getState().setBackendReachable(false);
    throw error;
  }
}

// ─── Aliases ────────────────────────────────────────────────

export const fetchWithAuthFallback = apiRequest;
