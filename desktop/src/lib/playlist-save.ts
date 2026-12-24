import i18n from '../i18n';
import { api } from './api';
import { PlaylistAppendError, saveOwnedOrder } from './playlist-append';
import { changesOf, type PlaylistDraft } from './playlist-list';

/** SoundCloud takes a cover slower than text. */
const COVER_TIMEOUT_MS = 60_000;

/**
 * Writes a draft to SoundCloud part by part. Each part that went through is reported, so that after
 * a failure only the rest is sent again.
 */
export async function savePlaylist(
  urn: string,
  from: PlaylistDraft,
  to: PlaylistDraft,
  onSaved: (part: Partial<PlaylistDraft>) => void,
): Promise<void> {
  const changes = changesOf(from, to);
  if (!changes) return;
  const path = `/playlists/${encodeURIComponent(urn)}`;
  const put = (at: string, body: unknown, timeoutMs?: number) =>
    api(at, { method: 'PUT', silent: true, body: JSON.stringify(body) }, timeoutMs);
  const has = (field: (typeof changes.fields)[number]) => changes.fields.includes(field);

  if (changes.added || changes.removed || changes.moved) {
    const urns = (draft: PlaylistDraft) => draft.places.map((p) => p.track.urn);
    await saveOwnedOrder(urn, urns(from), urns(to));
    onSaved({ places: to.places });
  }
  if (has('title') || has('description')) {
    const { title, description } = to;
    await put(path, { playlist: { title, description } });
    onSaved({ title, description });
  }
  if (has('sharing')) {
    await put(`${path}/sharing`, { sharing: to.sharing });
    onSaved({ sharing: to.sharing });
  }
  if (to.cover) {
    await put(`${path}/artwork`, { image_data: to.cover }, COVER_TIMEOUT_MS);
    onSaved({ cover: null });
  }
}

/** Why a playlist was not saved, in words. */
export function saveFailure(error: unknown): string {
  if (!(error instanceof PlaylistAppendError)) return i18n.t('playlist.saveUnconfirmed');
  return i18n.t(error.reason === 'capacity' ? 'playlist.appendFull' : 'playlist.appendUnverified');
}
