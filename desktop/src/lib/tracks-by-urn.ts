import type { Track } from '../stores/player';
import { api } from './api';

const AT_ONCE = 50;

/**
 * Whole songs by their urns, in the same order, without those that the server does not have.
 * One request for every fifty: a request for every song makes the server turn all of them away.
 * When a later request fails, the songs found so far are returned, or the error with `allOrNothing`.
 */
export async function tracksByUrn(urns: string[], allOrNothing = false): Promise<Track[]> {
  const found = new Map<string, Track>();
  for (let i = 0; i < urns.length; i += AT_ONCE) {
    const part = urns.slice(i, i + AT_ONCE);
    // Without the limit the server sends the first thirty.
    const query = `ids=${encodeURIComponent(part.join(','))}&limit=${part.length}&page=0`;
    try {
      const { collection } = await api<{ collection: Track[] }>(`/tracks?${query}`, {
        silent: true,
      });
      for (const track of collection) found.set(track.urn, track);
    } catch (error) {
      if (allOrNothing || found.size === 0) throw error;
      break;
    }
  }
  return urns.map((urn) => found.get(urn)).filter((track): track is Track => !!track);
}
