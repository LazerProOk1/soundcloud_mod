import type { QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import i18n from '../i18n';
import { useAppStatusStore } from '../stores/app-status';
import type { WaitingLikes } from '../stores/unsent-likes';
import { answerTo, type UnsentLike } from './unsent-likes';

interface Way<T> {
  ask: (like: UnsentLike<T>) => Promise<unknown>;
  /** The server has it. Neither of the two is called for a wish that a newer one has replaced. */
  done: (qc: QueryClient, like: UnsentLike<T>) => void;
  /** The server will not have it. */
  undo: (qc: QueryClient, like: UnsentLike<T>) => void;
}

/**
 * Sends what waits, one by one, so that two wishes about one thing never overtake each other.
 * Returns what the server has refused.
 */
export function senderOf<T extends { urn: string }>(waiting: WaitingLikes<T>, way: Way<T>) {
  let running: Promise<UnsentLike<T>[]> | null = null;

  async function send(qc: QueryClient) {
    const refused: UnsentLike<T>[] = [];
    const stumbled = new Set<UnsentLike<T>>();
    while (!useAppStatusStore.getState().offlineBypass) {
      const like = waiting.all().find((it) => !stumbled.has(it));
      if (!like) break;
      let answer: ReturnType<typeof answerTo> = 'done';
      let failure: unknown;
      try {
        await way.ask(like);
      } catch (error) {
        failure = error;
        // Nobody to keep it for.
        answer = like.owner ? answerTo(error, like.liked) : 'refused';
      }
      if (answer === 'stop') break;
      if (answer === 'later') {
        stumbled.add(like);
      } else if (waiting.drop(like)) {
        if (answer === 'done') {
          way.done(qc, like);
        } else {
          refused.push(like);
          way.undo(qc, like);
          const { status } = failure as { status?: number };
          if (status) toast.error(i18n.t('errors.request', { status }));
        }
      }
    }
    return refused;
  }

  return (qc: QueryClient) => {
    if (!running) {
      running = send(qc);
      void running.finally(() => {
        running = null;
      });
    }
    return running;
  };
}
