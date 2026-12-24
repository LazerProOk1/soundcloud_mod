import { toast } from 'sonner';
import i18n from '../i18n';
import { useLibraryLocalStore } from '../stores/library-local';
import { usePlayerStore } from '../stores/player';
import { type BlockedArtist, isTrackBlocked } from './blocked-artists';

/** Takes an artist out of the queue ahead; the way back works until the queue moves on. */
function dropFromQueue(artist: BlockedArtist): () => void {
  const { queue, originalQueue, queueIndex } = usePlayerStore.getState();
  const kept = queue.filter((track, i) => i <= queueIndex || !isTrackBlocked(track, [artist]));
  if (kept.length === queue.length) return () => {};
  const heard = new Set(queue.slice(0, queueIndex + 1).map((track) => track.urn));
  const original = originalQueue?.filter(
    (track) => heard.has(track.urn) || !isTrackBlocked(track, [artist]),
  );
  usePlayerStore.setState({ queue: kept, originalQueue: original ?? null });
  return () => {
    const now = usePlayerStore.getState();
    if (now.queue === kept && now.queueIndex === queueIndex) {
      usePlayerStore.setState({ queue, originalQueue });
    }
  };
}

/** Stops playing an artist unasked, with a way back in the message. */
export function blockArtist(artist: BlockedArtist) {
  const { blockArtist: add, unblockArtist } = useLibraryLocalStore.getState();
  add(artist);
  const bringBack = dropFromQueue(artist);
  toast(i18n.t('blocked.done', { name: artist.name }), {
    description: i18n.t('blocked.doneHint'),
    duration: 8000,
    action: {
      label: i18n.t('common.bringBack'),
      onClick: () => {
        unblockArtist(artist.ids);
        bringBack();
      },
    },
  });
}

export function allowArtist(ids: string[], name: string) {
  useLibraryLocalStore.getState().unblockArtist(ids);
  toast.success(i18n.t('blocked.allowed', { name }));
}
