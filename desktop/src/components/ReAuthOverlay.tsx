import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ClipboardCopy, Loader2, Power } from '../lib/icons';
import { queryClient } from '../lib/query-client';
import { useOAuthFlow } from '../lib/use-oauth-flow';
import { useAuthStore } from '../stores/auth';
import { useSessionExpiryStore } from '../stores/session-expiry';
import { Button } from './ui/Button';
import { Sheet } from './ui/Sheet';

export const ReAuthOverlay = React.memo(() => {
  const { t } = useTranslation();
  const sessionExpired = useSessionExpiryStore((s) => s.sessionExpired);
  const setSessionExpired = useSessionExpiryStore((s) => s.setSessionExpired);
  const markReAuthed = useSessionExpiryStore((s) => s.markReAuthed);
  const setSession = useAuthStore((s) => s.setSession);
  const fetchUser = useAuthStore((s) => s.fetchUser);
  const logout = useAuthStore((s) => s.logout);
  const [copied, setCopied] = useState(false);

  const { startLogin, authUrl, isPolling, step } = useOAuthFlow((sessionId) => {
    markReAuthed();
    setSession(sessionId);
    setSessionExpired(false);
    fetchUser().catch(() => {});
    queryClient.invalidateQueries();
  });

  const stepLabel =
    step === 'token'
      ? t('auth.stepToken')
      : step === 'profile'
        ? t('auth.stepProfile')
        : step === 'session'
          ? t('auth.stepSession')
          : t('reauth.signingIn');

  const handleLogin = async () => {
    try {
      await startLogin();
    } catch (e) {
      console.error('Re-auth failed:', e);
    }
  };

  const handleLogout = () => {
    setSessionExpired(false);
    logout();
  };

  return (
    <Sheet
      open={sessionExpired}
      onOpenChange={(open) => !open && setSessionExpired(false)}
      title={t('reauth.title')}
      desc={t('reauth.description')}
      width={440}
      footer={
        <>
          <Button
            kind="quiet"
            className="-ml-3 px-3"
            icon={<Power size={17} />}
            onClick={handleLogout}
          >
            {t('reauth.logout')}
          </Button>
          <Button
            kind="main"
            className="px-6"
            disabled={isPolling}
            icon={isPolling ? <Loader2 size={17} className="animate-spin" /> : undefined}
            onClick={handleLogin}
          >
            {isPolling ? stepLabel : t('reauth.signIn')}
          </Button>
        </>
      }
    >
      {isPolling && authUrl && (
        <Button
          className="px-4"
          icon={copied ? <Check size={17} /> : <ClipboardCopy size={17} />}
          onClick={() => {
            navigator.clipboard.writeText(authUrl);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
        >
          {t(copied ? 'reauth.copied' : 'reauth.copyLink')}
        </Button>
      )}
    </Sheet>
  );
});
