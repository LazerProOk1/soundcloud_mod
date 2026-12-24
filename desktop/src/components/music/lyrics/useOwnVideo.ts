import { useLayoutEffect, useRef, useState } from 'react';
import {
  attachLyricsVideo,
  changeLyricsVideoTiming,
  clipKey,
  detachLyricsVideo,
  type LyricsVideo,
  LyricsVideoError,
  type LyricsVideoFailure,
  readLyricsVideo,
} from '../../../lib/local-lyrics-video';
import { useAuthStore } from '../../../stores/auth';
import { forgetVideoFails } from '../../../stores/track-video';

interface Binding {
  key: string;
  clip: LyricsVideo | null;
  busy: boolean;
  failure: LyricsVideoFailure | null;
}

/** The video file the listener attached to this track. */
export function useOwnVideo(urn: string | null) {
  const profile = useAuthStore((s) => s.ownerUrn ?? (s.sessionId ? null : 'local'));
  const key = profile && urn ? clipKey(profile, urn) : null;
  const [binding, setBinding] = useState<Binding | null>(null);
  const lifetime = useRef<AbortController>(null);

  useLayoutEffect(() => {
    if (!key) {
      // The stored copy stays on disk, but the closed view need not hold a Blob.
      setBinding(null);
      return;
    }
    const local = new AbortController();
    lifetime.current = local;
    const { signal } = local;
    setBinding({ key, clip: null, busy: true, failure: null });
    void readLyricsVideo(key, signal).then(
      (clip) => {
        if (!signal.aborted) setBinding({ key, clip, busy: false, failure: null });
      },
      () => {
        if (!signal.aborted) setBinding({ key, clip: null, busy: false, failure: 'storage' });
      },
    );
    return () => {
      local.abort();
      lifetime.current = null;
    };
  }, [key]);

  const current = binding?.key === key ? binding : null;

  async function change(action: (id: string, signal: AbortSignal) => Promise<LyricsVideo | null>) {
    const signal = lifetime.current?.signal;
    if (!key || !urn || !current || current.busy || !signal || signal.aborted) return;
    setBinding({ ...current, busy: true, failure: null });
    try {
      const clip = await action(key, signal);
      if (signal.aborted) return;
      forgetVideoFails(urn);
      setBinding({ key, clip, busy: false, failure: null });
    } catch (error) {
      if (signal.aborted) return;
      const failure = error instanceof LyricsVideoError ? error.reason : 'storage';
      setBinding({ ...current, busy: false, failure });
    }
  }

  return {
    clip: current?.clip ?? null,
    busy: current?.busy ?? true,
    failure: current?.failure ?? null,
    attach: (file: File) =>
      change((id, signal) => attachLyricsVideo(id, file, current?.clip?.timing ?? 'clip', signal)),
    timing: (timing: LyricsVideo['timing']) =>
      change((id, signal) => changeLyricsVideoTiming(id, timing, signal)),
    detach: () => change(detachLyricsVideo),
  };
}
