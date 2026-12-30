import { useTranslation } from 'react-i18next';
import {
  resumeLikes,
  signInToSoundCloud,
  signOutOfSoundCloud,
  useLikeSender,
} from '../../lib/like-sender';
import { useAuthStore } from '../../stores/auth';
import { useLikeSenderStore } from '../../stores/like-sender';
import { PILL_BTN } from '../ui/buttonClass';

/** Keeps the likes going to SoundCloud whatever page is open. */
export function LikeSender() {
  useLikeSender();
  return null;
}

/** What the sending of likes from this computer is busy with; `off` while nobody has signed in. */
export function useLikeSenderState() {
  const owner = useAuthStore((s) => s.ownerUrn);
  const { state, ...rest } = useLikeSenderStore();
  const off = rest.owner !== owner && state === 'rest';
  return { ...rest, state: off ? ('off' as const) : state };
}

export function LikeSenderText() {
  const { t } = useTranslation();
  const { state, sent, left } = useLikeSenderState();
  return t(`likeSender.${state}`, { sent, total: sent + left });
}

export function LikeSenderButton() {
  const { t } = useTranslation();
  const { state } = useLikeSenderState();
  if (state === 'signingIn' || state === 'checking') return null;
  const [text, act] =
    state === 'off' || state === 'signedOut' || state === 'otherAccount'
      ? ['signIn', signInToSoundCloud]
      : state === 'check'
        ? ['openCheck', resumeLikes]
        : state === 'refused' || state === 'offline' || state === 'page'
          ? ['goOn', resumeLikes]
          : ['turnOff', signOutOfSoundCloud];
  return (
    <button type="button" className={PILL_BTN} onClick={() => void act()}>
      {t(`likeSender.button.${text}`)}
    </button>
  );
}
