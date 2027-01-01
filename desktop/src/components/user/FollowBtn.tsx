import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Loader2 } from '../../lib/icons';
import { setMark, useMark } from '../../lib/marks';
import { PILL_BTN } from '../ui/buttonClass';

interface FollowBtnProps {
  userUrn: string;
}

export function FollowBtn({ userUrn }: FollowBtnProps) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { on: following, isLoading } = useMark(userUrn);

  return (
    <button
      type="button"
      onClick={() => void setMark(qc, userUrn, !following)}
      disabled={isLoading}
      className={
        following
          ? PILL_BTN
          : 'press inline-flex h-9 items-center justify-center gap-2 rounded-[10px] ui-primary px-5 text-[13px] font-semibold text-black cursor-pointer disabled:opacity-60'
      }
    >
      {isLoading ? (
        <Loader2 size={14} className="animate-spin" />
      ) : following ? (
        t('user.followingBtn')
      ) : (
        t('user.follow')
      )}
    </button>
  );
}
