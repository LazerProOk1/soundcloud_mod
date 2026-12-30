import React, { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { downloadProfileBackup, restoreProfileBackupFromText } from '../../lib/backup';
import { fc, formOf } from '../../lib/formatters';
import { Download, Upload } from '../../lib/icons';
import { signOutOfSoundCloud } from '../../lib/like-sender';
import { useSyncQueue } from '../../lib/sync-queue';
import { syncState } from '../../lib/sync-state';
import { useAuthStore } from '../../stores/auth';
import { LikeSenderButton, LikeSenderText } from '../music/LikeSender';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { PILL_BTN } from '../ui/buttonClass';
import { SendAgainButton } from '../ui/SendAgainButton';
import { SettingRow, SettingsGroup, SettingsSection } from './SettingsKit';

function BackupRow() {
  const { t } = useTranslation();
  const fileRef = useRef<HTMLInputElement>(null);

  const handleExport = useCallback(() => {
    try {
      downloadProfileBackup();
      toast.success(t('settings.backupExported'));
    } catch {
      toast.error(t('common.error'));
    }
  }, [t]);

  const handleFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const ok = restoreProfileBackupFromText(await file.text());
        if (ok) toast.success(t('settings.backupImported'));
        else toast.error(t('settings.backupInvalid'));
      } catch {
        toast.error(t('settings.backupInvalid'));
      }
    },
    [t],
  );

  return (
    <SettingRow title={t('settings.backupFile')} desc={t('settings.backupDesc')}>
      <span className="flex flex-wrap gap-2">
        <button type="button" onClick={handleExport} className={PILL_BTN}>
          <Download size={16} />
          {t('settings.exportBackup')}
        </button>
        <button type="button" onClick={() => fileRef.current?.click()} className={PILL_BTN}>
          <Upload size={16} />
          {t('settings.importBackup')}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={handleFileChange}
        />
      </span>
    </SettingRow>
  );
}

/** What the app has changed and SoundCloud does not know of yet. */
function SyncRow() {
  const { t } = useTranslation();
  const queue = useSyncQueue();
  if (!queue) return null;
  const state = syncState(queue);
  return (
    <SettingRow
      title={t('settings.sync')}
      desc={t(`settings.syncState.${state.kind}`, { ...state })}
    >
      {state.kind === 'refused' && <SendAgainButton />}
    </SettingRow>
  );
}

/** Whose settings these are. */
function Profile() {
  const { t } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  if (!user) return null;
  return (
    <div className="flex flex-wrap items-center gap-6 p-6">
      <Avatar src={user.avatar_url} size={96} />
      <div className="min-w-[180px] flex-1">
        <p className="truncate text-[28px] font-bold leading-tight tracking-[-0.035em] text-white">
          {user.username}
        </p>
        <p className="mt-1.5 flex flex-wrap gap-x-5 text-[14px] text-white/70">
          <span>{`${fc(user.followers_count)} ${t('user.statFollowers', { count: formOf(user.followers_count) })}`}</span>
          <span>{`${fc(user.public_favorites_count)} ${t('user.statLikes', { count: formOf(user.public_favorites_count) })}`}</span>
        </p>
      </div>
      <Button className="px-4" onClick={() => navigate(`/user/${encodeURIComponent(user.urn)}`)}>
        {t('settings.openProfile')}
      </Button>
    </div>
  );
}

const QrLinkSheetLazy = React.lazy(() =>
  import('../auth/QrLinkSheet').then((m) => ({ default: m.QrLinkSheet })),
);

export const AccountSection = React.memo(function AccountSection() {
  const { t } = useTranslation();
  const logout = useAuthStore((s) => s.logout);
  const [transferOpen, setTransferOpen] = useState(false);

  return (
    <SettingsSection id="account" title={t('settings.account')} stage={<Profile />}>
      <SettingsGroup>
        <SyncRow />
        <SettingRow title={t('likeSender.title')} desc={<LikeSenderText />}>
          <LikeSenderButton />
        </SettingRow>
        <BackupRow />
        <SettingRow title={t('qrLink.transferSession')} desc={t('settings.transferDesc')}>
          <button type="button" onClick={() => setTransferOpen(true)} className={PILL_BTN}>
            {t('settings.transfer')}
          </button>
        </SettingRow>
        <SettingRow title={t('auth.signOut')} desc={t('settings.signOutDesc')}>
          <button
            type="button"
            onClick={() => {
              signOutOfSoundCloud();
              logout();
            }}
            className={`${PILL_BTN} ui-danger`}
          >
            {t('auth.signOut')}
          </button>
        </SettingRow>
      </SettingsGroup>
      {transferOpen && (
        <React.Suspense fallback={null}>
          <QrLinkSheetLazy open={transferOpen} onOpenChange={setTransferOpen} mode="push" />
        </React.Suspense>
      )}
    </SettingsSection>
  );
});
