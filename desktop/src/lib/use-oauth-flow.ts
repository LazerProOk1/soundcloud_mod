import { openUrl } from '@tauri-apps/plugin-opener';
import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchWithAuthFallback } from './api-client';
import { API_HOSTS } from './constants';
import { pickHealthy } from './host-health';
import { isBusy, untilAnswered } from './server-busy';

interface LoginResponse {
  url: string;
  loginRequestId: string;
}

interface LoginStatusResponse {
  status: 'pending' | 'completed' | 'failed' | 'expired';
  step?: 'token' | 'profile' | 'session';
  sessionId?: string;
  username?: string;
  error?: string;
}

export type OAuthStep = 'waiting' | 'token' | 'profile' | 'session';
export type OAuthFlowError = { kind: 'failed' | 'expired' | 'unreachable'; message: string };

const POLL_INTERVAL_MS = 700;
const POLL_TIMEOUT_MS = 8_000;
/** A busy server is asked less often. */
const BUSY_INTERVAL_MS = 4_000;
/** No answer of any kind for this long, a busy "retry shortly" included: the server is gone. */
const UNREACHABLE_AFTER_MS = 45_000;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function useOAuthFlow(
  onSuccess: (sessionId: string) => void,
  onFailure?: (err: OAuthFlowError) => void,
) {
  const [authUrl, setAuthUrl] = useState<string | null>(null);
  const [isPolling, setIsPolling] = useState(false);
  const [step, setStep] = useState<OAuthStep>('waiting');
  /** The server has refused at least once: the page in the browser may be refused as well. */
  const [busy, setBusy] = useState(false);
  /** The sign-in under way: a cancelled one must not go on after its last answer. */
  const runRef = useRef<object | null>(null);
  const onSuccessRef = useRef(onSuccess);
  const onFailureRef = useRef(onFailure);
  onSuccessRef.current = onSuccess;
  onFailureRef.current = onFailure;

  const cancel = useCallback(() => {
    runRef.current = null;
    setIsPolling(false);
    setAuthUrl(null);
    setStep('waiting');
    setBusy(false);
  }, []);

  useEffect(() => cancel, [cancel]);

  const startLogin = useCallback(async () => {
    cancel();
    const run = {};
    runRef.current = run;
    const wanted = () => runRef.current === run;
    const fail = (error: OAuthFlowError) => {
      if (!wanted()) return;
      cancel();
      onFailureRef.current?.(error);
    };
    const ask = async <T>(path: string, host?: string): Promise<T> => {
      try {
        const timeoutMs = host ? POLL_TIMEOUT_MS : undefined;
        return await fetchWithAuthFallback<T>(path, { cache: 'no-store', host }, timeoutMs);
      } catch (error) {
        if (wanted() && isBusy(error)) setBusy(true);
        throw error;
      }
    };
    setIsPolling(true);

    let login: LoginResponse;
    try {
      login = await untilAnswered(() => ask<LoginResponse>('/auth/login'), wanted);
    } catch (error) {
      console.error('[Auth] /auth/login FAILED', error);
      fail({ kind: 'unreachable', message: String(error) });
      return;
    }
    if (!wanted()) return;

    const host = pickHealthy(API_HOSTS);
    setAuthUrl(login.url);
    // Without a browser the link can still be copied.
    await openUrl(login.url).catch((error) => console.error('[Auth] No browser opened:', error));

    const statusPath = `/auth/login/status?id=${encodeURIComponent(login.loginRequestId)}`;
    let answeredAt = performance.now();
    let interval = POLL_INTERVAL_MS;
    while (wanted()) {
      await pause(interval);
      if (!wanted()) return;

      let data: LoginStatusResponse;
      try {
        data = await ask<LoginStatusResponse>(statusPath, host);
      } catch (error) {
        // The listener may be done in the browser by now: one refusal must not end the sign-in.
        if (isBusy(error)) {
          answeredAt = performance.now();
          interval = BUSY_INTERVAL_MS;
        } else if (performance.now() - answeredAt > UNREACHABLE_AFTER_MS) {
          console.error('[Auth] No answer for', UNREACHABLE_AFTER_MS, 'ms:', error);
          fail({ kind: 'unreachable', message: 'Backend not responding' });
        }
        continue;
      }
      if (!wanted()) return;
      answeredAt = performance.now();
      interval = POLL_INTERVAL_MS;
      if (data.step) setStep(data.step);

      if (data.status === 'completed' && data.sessionId) {
        cancel();
        onSuccessRef.current(data.sessionId);
      } else if (data.status === 'failed' || data.status === 'expired') {
        console.error(`[Auth] Login ${data.status}:`, data.error);
        fail({ kind: data.status, message: data.error ?? 'Login failed' });
      }
    }
  }, [cancel]);

  return { startLogin, authUrl, isPolling, step, busy, cancel };
}
