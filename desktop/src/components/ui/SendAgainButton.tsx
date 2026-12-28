import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useSendAgain } from '../../lib/sync-queue';
import { PILL_BTN } from './buttonClass';

/** Sends again what SoundCloud has refused. */
export function SendAgainButton() {
  const { t } = useTranslation();
  const again = useSendAgain();
  return (
    <button
      type="button"
      disabled={again.isPending}
      onClick={() => again.mutate(undefined, { onError: () => toast.error(t('common.error')) })}
      className={PILL_BTN}
    >
      {t('settings.syncAgain')}
    </button>
  );
}
