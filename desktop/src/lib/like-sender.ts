import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useAppStatusStore } from '../stores/app-status';
import { useAuthStore } from '../stores/auth';
import { useLikeSenderStore } from '../stores/like-sender';
import type { Track } from '../stores/player';
import { useSettingsStore } from '../stores/settings';
import { trackedInvoke as invoke } from './diagnostics';
import { useLikedTracks } from './hooks';
import { type LikeOutcome, likesToSend, stopAfter } from './like-queue';
import { getSessionRevision } from './live-session';
import { proxyInUse, proxyUnread } from './proxy';
import { likesReached, likesTakenBack, noteReached } from './site-lists';

const PAUSE_MS = 4_000;
const TRY_AGAIN_MS = 10 * 60_000;
/** A trial of the app has a real account behind it: a few likes are enough there. */
const MOST = import.meta.env.DEV ? 5 : Number.POSITIVE_INFINITY;
/** One song takes about ten seconds, which is no reason to warn of a slow command. */
const SLOW_MS = 60_000;

const idOf = (urn: string) => Number(urn.split(':').pop());
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const { getState, setState } = useLikeSenderStore;

/** The account whose likes go from this computer, if it is the one in the app. */
const sender = () => {
  const { ownerUrn } = useAuthStore.getState();
  return ownerUrn && getState().owner === ownerUrn && !proxyInUse() ? ownerUrn : null;
};

let likes: Track[] = [];
let running = false;
let sentHere = 0;
/** What SoundCloud would not take today, or did not answer about. */
const refused = new Set<string>();

async function toSend() {
  const [reached, takenBack] = await Promise.all([likesReached(), likesTakenBack()]);
  return likesToSend({ likes, reached, takenBack }).filter(({ urn }) => !refused.has(urn));
}

/**
 * Sends the likes that SoundCloud does not have, one by one, until nothing is left or it stops
 * taking them. Called with a newer list, a sending that goes on takes it from there.
 */
export async function sendLikes(shown: Track[], pauseMs = PAUSE_MS) {
  likes = shown;
  if (running || sentHere >= MOST) return;
  running = true;
  const revision = getSessionRevision();
  const outcomes: LikeOutcome[] = [];
  await proxyUnread();
  // A page of SoundCloud that has changed may look like a song that is gone.
  let gone: string[] = [];
  let sent = 0;
  let opened = false;
  try {
    while (sentHere < MOST) {
      const owner = sender();
      const changes = await toSend();
      if (!owner || changes.length === 0 || useAppStatusStore.getState().offlineBypass) break;
      if (revision !== getSessionRevision()) break;
      setState({ state: 'sending', sent, left: changes.length });
      const { urn, address, liked } = changes[0];
      opened = true;
      const outcome = await invoke<LikeOutcome>(
        'soundcloud_like',
        { address, account: idOf(owner), song: idOf(urn), liked },
        SLOW_MS,
      ).catch((): LikeOutcome => 'noAnswer');
      if (revision !== getSessionRevision() || sender() !== owner) break;
      outcomes.push(outcome);
      if (outcome === 'done' || outcome === 'already') {
        await noteReached([urn], liked);
        await noteReached(gone);
        gone = [];
        sent++;
        sentHere++;
      } else if (['gone', 'refused', 'noButton', 'noAnswer'].includes(outcome)) {
        // The next song shows whether it is only about this one.
        refused.add(urn);
        if (outcome === 'gone') gone.push(urn);
      }
      const stop = stopAfter(outcomes);
      if (stop) {
        setState({ state: stop, ...(stop === 'signedOut' && { owner: null }) });
        if (stop === 'offline') setTimeout(resumeLikes, TRY_AGAIN_MS);
        break;
      }
      await pause(pauseMs);
    }
  } finally {
    running = false;
    if (getState().state === 'sending') setState({ state: 'rest' });
    // The page that asks for a check waits for the listener.
    if (opened && getState().state !== 'check') void invoke('soundcloud_rest');
  }
}

/** Keeps the sending up while the app is open. */
export function useLikeSender() {
  const qc = useQueryClient();
  const { tracks, full, site } = useLikedTracks();
  const owner = useAuthStore((s) => s.ownerUrn);
  const proxied = useSettingsStore((s) => s.proxy.on);
  const ready = useLikeSenderStore(
    (s) => !!owner && s.owner === owner && (s.state === 'rest' || s.state === 'sending'),
  );
  const on = ready && !proxied;
  // Only the list of the site tells what is missing there.
  const known = full && site.isSuccess;

  useEffect(() => {
    if (on && known) void sendLikes(tracks);
  }, [tracks, on, known]);

  // The window of SoundCloud knows nothing of the proxy, so it closes at once.
  useEffect(() => {
    if (proxied) void invoke('soundcloud_rest');
  }, [proxied]);

  const sending = useLikeSenderStore((s) => s.state === 'sending');
  useEffect(() => {
    if (!sending) return;
    return () => void qc.invalidateQueries({ queryKey: ['me', 'sync'] });
  }, [sending, qc]);
}

export async function signInToSoundCloud() {
  const { ownerUrn } = useAuthStore.getState();
  if (!ownerUrn || getState().state === 'signingIn') return;
  setState({ state: 'signingIn' });
  const outcome = await invoke<LikeOutcome>(
    'soundcloud_sign_in',
    { account: idOf(ownerUrn) },
    Number.POSITIVE_INFINITY,
  ).catch((): LikeOutcome => 'closed');
  if (outcome === 'done') setState({ owner: ownerUrn, state: 'rest' });
  else setState({ state: outcome === 'otherAccount' ? outcome : 'rest' });
}

export function signOutOfSoundCloud() {
  if (!getState().owner) return;
  setState({ owner: null, state: 'rest' });
  void invoke('soundcloud_forget');
}

/** Goes on after a stop; a check is shown to the listener first. */
export async function resumeLikes() {
  if (getState().state === 'check') {
    setState({ state: 'checking' });
    await invoke('soundcloud_show', {}, Number.POSITIVE_INFINITY).catch(() => {});
  }
  refused.clear();
  if (getState().state !== 'sending') setState({ state: 'rest' });
}
