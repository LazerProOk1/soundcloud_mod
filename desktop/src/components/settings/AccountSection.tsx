import React, { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { downloadProfileBackup, restoreProfileBackupFromText } from '../../lib/backup';
import { art } from '../../lib/formatters';
import { Download, Upload, User } from '../../lib/icons';
import { useAuthStore } from '../../stores/auth';
import { LetterAvatar } from '../ui/LetterAvatar';
import { SettingsSection } from './SettingsKit';

export const BackupSection = React.memo(function BackupSection() {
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
    <SettingsSection id="backup" title={t('settings.backup')} desc={t('settings.backupDesc')}>
      <p className="workspace-settings-description text-[13px]">{t('settings.backupScope')}</p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleExport}
          className="workspace-action border border-[var(--work-line)]"
        >
          <Download size={13} />
          {t('settings.exportBackup')}
        </button>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="workspace-action border border-[var(--work-line)]"
        >
          <Upload size={13} />
          {t('settings.importBackup')}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={handleFileChange}
        />
      </div>
    </SettingsSection>
  );
});

const QrLinkSheetLazy = React.lazy(() =>
  import('../auth/QrLinkSheet').then((m) => ({ default: m.QrLinkSheet })),
);

export const AccountSection = React.memo(function AccountSection() {
  const { t } = useTranslation();
  const logout = useAuthStore((s) => s.logout);
  const user = useAuthStore((s) => s.user);
  const sessionId = useAuthStore((s) => s.sessionId);
  const [transferOpen, setTransferOpen] = useState(false);

  return (
    <SettingsSection id="account" title={t('settings.account')}>
      <div className="workspace-account">
        {user ? (
          <LetterAvatar
            key={user.urn}
            name={user.username}
            src={art(user.avatar_url, 'small')}
            className="size-10 shrink-0"
          />
        ) : (
          <div className="workspace-account-placeholder" aria-hidden="true">
            <User size={18} />
          </div>
        )}
        <div className="min-w-0">
          <p className="workspace-record-title">
            {user?.username ?? t('settings.accountUnavailable')}
          </p>
          <p className="workspace-settings-description text-[13px]">
            {user ? t('settings.currentAccount') : t('settings.accountUnavailableDesc')}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setTransferOpen(true)}
          disabled={!sessionId}
          className="workspace-action border border-[var(--work-line)] disabled:opacity-50"
        >
          {t('qrLink.transferSession')}
        </button>
        <button
          type="button"
          onClick={logout}
          disabled={!sessionId}
          className="workspace-action ui-danger disabled:opacity-50"
        >
          {t('auth.signOut')}
        </button>
      </div>
      {transferOpen && (
        <React.Suspense fallback={null}>
          <QrLinkSheetLazy open={transferOpen} onOpenChange={setTransferOpen} mode="push" />
        </React.Suspense>
      )}
    </SettingsSection>
  );
});
