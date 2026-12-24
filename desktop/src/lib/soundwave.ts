import type { Track } from '../stores/player';
import { api } from './api';
import { tracksByUrn } from './tracks-by-urn';

export interface RecommendResult {
  id: string | number;
  score?: number;
  payload?: Record<string, unknown>;
}

function normLanguages(langs: string[] | undefined): string | undefined {
  if (!langs || langs.length === 0) return undefined;
  return [...langs].sort().join(',');
}

/** The songs behind the recommendations, in the same order. */
export async function hydrateByIds(recs: RecommendResult[]): Promise<Track[]> {
  const ids = recs
    .map((r) => String(r.id))
    .filter((id) => id && id !== 'undefined' && id !== 'null');
  return tracksByUrn(ids.map((id) => `soundcloud:tracks:${id}`));
}

export type SmartWaveSeedKind = 'user' | 'track' | 'artist';

export interface SmartWaveBatch {
  tracks: Track[];
  cursor: string;
}

interface SmartWavePayload {
  tracks: RecommendResult[];
  cursor: string;
}

function smartWaveUrl(
  seedKind: SmartWaveSeedKind,
  seedId: string | undefined,
  qs: URLSearchParams,
): string {
  const q = qs.toString() ? `?${qs}` : '';
  switch (seedKind) {
    case 'user':
      return `/recommendations/wave${q}`;
    case 'track':
      return `/recommendations/wave/from-track/${encodeURIComponent(seedId!)}${q}`;
    case 'artist':
      return `/recommendations/wave/from-artist/${encodeURIComponent(seedId!)}${q}`;
  }
}

/**
 * Fetch a batch from the infinite SmartWave. The server holds state via cursor
 * (Redis, TTL 30 min) — pass the cursor back and get fresh tracks without repeats.
 * If cursor is absent or expired, the server starts a new session (transparent to UX).
 */
export async function fetchSmartWave(opts: {
  seedKind: SmartWaveSeedKind;
  seedId?: string;
  cursor?: string;
  limit?: number;
  languages?: string[];
}): Promise<SmartWaveBatch> {
  const qs = new URLSearchParams();
  qs.set('limit', String(opts.limit ?? 20));
  if (opts.cursor) qs.set('cursor', opts.cursor);
  const languages = normLanguages(opts.languages);
  if (languages) qs.set('languages', languages);

  const payload = await api<SmartWavePayload>(smartWaveUrl(opts.seedKind, opts.seedId, qs)).catch(
    () => ({ tracks: [], cursor: '' }) as SmartWavePayload,
  );

  if (!payload.tracks.length) return { tracks: [], cursor: payload.cursor };
  const tracks = await hydrateByIds(payload.tracks);
  return { tracks, cursor: payload.cursor };
}

/**
 * Report dis/pos outcomes from the recent wave window.
 * The server updates arm weights so the next fetchSmartWave returns better results.
 */
export async function sendWaveFeedback(opts: {
  cursor: string;
  negatives: number;
  positives: number;
}): Promise<string | null> {
  if (!opts.cursor) return null;
  try {
    const res = await api<{ ok: boolean; cursor?: string | null }>(
      '/recommendations/wave/feedback',
      {
        method: 'POST',
        silent: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(opts),
      },
    );
    return res?.cursor ?? null;
  } catch {
    return null;
  }
}
