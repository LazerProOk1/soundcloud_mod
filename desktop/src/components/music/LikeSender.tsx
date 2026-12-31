import { useTranslation } from 'react-i18next';
import {
  resumeLikes,
  signInToSoundCloud,
  signOutOfSoundCloud,
  useLikeSender,
} from '../../lib/like-sender';
import { useUnsentLikeSender } from '../../lib/like-toggle';
import { useAuthStore } from '../../stores/auth';
import { useLikeSenderStore } from '../../stores/like-sender';
import { useSettingsStore } from '../../stores/settings';
import { PILL_BTN } from '../ui/buttonClass';

/** Keeps the likes going to the server and to SoundCloud whatever page is open. */
export function LikeSender() {
  useUnsentLikeSender();
  useLikeSender();
  return null;
}

/**
 * What the sending of likes from this computer is busy with; `off` while nobody has signed in,
 * `proxy` while the listener's proxy is on, since the window of SoundCloud would go past it.
 */
export function useLikeSenderState() {
  const owner = useAuthStore((s) => s.ownerUrn);
  const proxied = useSettingsStore((s) => s.proxy.on);
  const { state, ...rest } = useLikeSenderStore();
  const off = rest.owner !== owner && state === 'rest';
  return { ...rest, state: proxied ? ('proxy' as const) : off ? ('off' as const) : state };
}

export function LikeSenderText() {
  const { t } = useTranslation();
  const { state, sent, left } = useLikeSenderState();
  return t(`likeSender.${state}`, { sent, total: sent + left });
}

export function LikeSenderButton() {
  const { t } = useTranslation();
  const { state } = useLikeSenderState();
  if (state === 'signingIn' || state === 'checking' || state === 'proxy') return null;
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
