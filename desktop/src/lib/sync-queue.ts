import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { api } from './api';
import { getSessionRevision, subscribeSession } from './live-session';
import type { SyncQueue } from './sync-state';

const CHECK_MS = 60_000;

/** What was changed in the app and has not reached SoundCloud yet: the server sends it in turn. */
export function useSyncQueue() {
  const revision = useSyncExternalStore(subscribeSession, getSessionRevision);
  return useQuery({
    queryKey: ['me', 'sync', revision],
    queryFn: () => api<SyncQueue>('/me/sync', { silent: true }),
    staleTime: CHECK_MS,
    refetchInterval: CHECK_MS,
  }).data;
}

/** Sends again what SoundCloud has refused. */
export function useSendAgain() {
  const qc = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: () => api('/me/sync/retry', { method: 'POST' }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['me', 'sync'] }),
  });
}
