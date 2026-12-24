import { toast } from 'sonner';
import i18n from '../i18n';
import { usePlayerStore } from '../stores/player';
import { restoreQueue } from './queue-undo';

const UNDO_MS = 10_000;

/** Clears the queue, or only what is still to come, and offers to take it back. */
export function clearWithUndo(what: 'all' | 'upcoming') {
  const { queue, originalQueue, queueIndex, currentTrack, clearQueue, clearUpcoming } =
    usePlayerStore.getState();
  if (what === 'all') clearQueue();
  else clearUpcoming();
  const kept = usePlayerStore.getState().queue.length;
  if (queue.length === kept) return;
  const was = { queue, originalQueue, queueIndex, currentUrn: currentTrack?.urn ?? null, kept };
  toast(i18n.t('player.queueCleared', { count: queue.length - kept }), {
    // A second clearing replaces the first: only the last one can be taken back.
    id: 'queue-cleared',
    duration: UNDO_MS,
    action: {
      label: i18n.t('common.bringBack'),
      onClick: () => usePlayerStore.setState((now) => restoreQueue(was, now)),
    },
  });
}
