import { useCallback, useEffect, useRef, useState } from 'react';
import { createLinkRequest, getLinkStatus } from '../../lib/qr-link';
import { isBusy, untilAnswered, WATCHED_PAUSE_MS } from '../../lib/server-busy';

interface QrLinkState {
  status: 'idle' | 'creating' | 'pending' | 'claimed' | 'failed' | 'expired';
  /** The server is too busy to give a code and is being asked again. */
  busy?: boolean;
  claimToken?: string;
  linkRequestId?: string;
  expiresAt?: Date;
  /** The session the server gave (pull only). */
  sessionId?: string;
  error?: string;
}

const POLL_INTERVAL_MS = 2000;

/**
 * Signing in with a QR code.
 *
 * pull: this device is signed out and waits for another one to scan the code and hand its session
 *       over. Once claimed, onSuccess gets the session id to keep.
 * push: this device is signed in and hands its session over; nothing changes here once claimed.
 */
export function useQrLink(mode: 'pull' | 'push', onSuccess?: (sessionId: string) => void) {
  const [state, setState] = useState<QrLinkState>({ status: 'idle' });
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The code under way: a closed window must not go on asking for one. */
  const runRef = useRef<object | null>(null);
  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;

  const stop = useCallback(() => {
    runRef.current = null;
    if (pollRef.current) {
      clearTimeout(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const reset = useCallback(() => {
    stop();
    setState({ status: 'idle' });
  }, [stop]);

  useEffect(() => stop, [stop]);

  const start = useCallback(async () => {
    stop();
    const run = {};
    runRef.current = run;
    const wanted = () => runRef.current === run;
    setState({ status: 'creating' });
    try {
      const created = await untilAnswered(
        async () => {
          try {
            return await createLinkRequest(mode);
          } catch (error) {
            if (wanted() && isBusy(error)) setState({ status: 'creating', busy: true });
            throw error;
          }
        },
        wanted,
        WATCHED_PAUSE_MS,
      );
      if (!wanted()) return;
      setState({
        status: 'pending',
        claimToken: created.claimToken,
        linkRequestId: created.linkRequestId,
        expiresAt: new Date(created.expiresAt),
      });

      const poll = async () => {
        try {
          const data = await getLinkStatus(created.linkRequestId);
          if (!wanted()) return;
          if (data.status === 'claimed') {
            setState((s) => ({ ...s, status: 'claimed', sessionId: data.sessionId }));
            if (mode === 'pull' && data.sessionId) {
              onSuccessRef.current?.(data.sessionId);
            }
            return;
          }
          if (data.status === 'failed' || data.status === 'expired') {
            setState((s) => ({
              ...s,
              status: data.status,
              error: data.error || 'QR link failed',
            }));
            return;
          }
        } catch {
          // ignore transient errors
        }
        if (wanted()) pollRef.current = setTimeout(poll, POLL_INTERVAL_MS);
      };

      pollRef.current = setTimeout(poll, POLL_INTERVAL_MS);
    } catch (err: unknown) {
      if (!wanted()) return;
      const msg = err instanceof Error ? err.message : 'Failed to create QR link';
      setState({ status: 'failed', error: msg });
    }
  }, [mode, stop]);

  return { state, start, reset };
}
