import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { SocialIcon } from '../components/artist/socials';
import { QrLinkSheet } from '../components/auth/QrLinkSheet';
import { ProxyRows } from '../components/settings/ProxyRows';
import { SettingsGroup } from '../components/settings/SettingsKit';
import { Button } from '../components/ui/Button';
import { Sheet } from '../components/ui/Sheet';
import { Check, ClipboardCopy, Smartphone } from '../lib/icons';
import { queryClient } from '../lib/query-client';
import type { OAuthFlowError } from '../lib/use-oauth-flow';
import { useOAuthFlow } from '../lib/use-oauth-flow';
import { useAppStatusStore } from '../stores/app-status';
import { useAuthStore } from '../stores/auth';
import { LoginScene } from './LoginScene';
import './login.css';

export function Login() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const setOfflineBypass = useAppStatusStore((s) => s.setOfflineBypass);
  const [copied, setCopied] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [proxyOpen, setProxyOpen] = useState(false);
  const [flowError, setFlowError] = useState<OAuthFlowError | null>(null);

  const handleEnterOffline = () => {
    setOfflineBypass(true);
    navigate('/offline', { replace: true });
  };

  // The profile is asked for by App, which waits for a busy server.
  const onLoginSuccess = (sessionId: string) => {
    setSession(sessionId);
    queryClient.invalidateQueries();
  };

  const { startLogin, authUrl, isPolling, step, busy, cancel } = useOAuthFlow(
    onLoginSuccess,
    setFlowError,
  );

  const handleLogin = async () => {
    setFlowError(null);
    try {
      await startLogin();
    } catch (e) {
      console.error('Login failed:', e);
    }
  };

  return (
    <div className="login">
      <LoginScene playing={isPolling} />
      <div className="login-words">
        <h1>SoundCloud Mod</h1>
        {isPolling ? (
          <div role="status">
            <p className="login-lead">
              {t(
                step !== 'waiting'
                  ? 'auth.almost'
                  : busy && !authUrl
                    ? 'auth.busyTitle'
                    : 'auth.waitingTitle',
              )}
            </p>
            <p className="login-note">
              {t(
                step !== 'waiting'
                  ? 'auth.almostDesc'
                  : !busy
                    ? 'auth.waitingDesc'
                    : authUrl
                      ? 'auth.busyBrowser'
                      : 'auth.busyDesc',
              )}
            </p>
            <div className="login-ways">
              {authUrl && (
                <Button
                  icon={copied ? <Check size={18} /> : <ClipboardCopy size={18} />}
                  onClick={() => {
                    navigator.clipboard.writeText(authUrl);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                >
                  {t(copied ? 'auth.copied' : 'auth.copyLink')}
                </Button>
              )}
              <Button kind="quiet" onClick={cancel}>
                {t('common.cancel')}
              </Button>
            </div>
          </div>
        ) : (
          <>
            {flowError ? (
              <div role="alert">
                <p className="login-lead">{t(`auth.error_${flowError.kind}`)}</p>
                <p className="login-note">{t(`auth.errorDesc_${flowError.kind}`)}</p>
              </div>
            ) : (
              <p className="login-lead">{t('auth.tagline')}</p>
            )}
            <div className="login-ways">
              <Button
                kind="main"
                icon={<SocialIcon kind="soundcloud" size={20} />}
                onClick={handleLogin}
              >
                {t(flowError ? 'auth.retry' : 'auth.signIn')}
              </Button>
              <Button icon={<Smartphone size={18} />} onClick={() => setQrOpen(true)}>
                {t('qrLink.scanQr')}
              </Button>
              <Button kind="quiet" onClick={handleEnterOffline}>
                {t('auth.continueOffline')}
              </Button>
              {/* Where the server opens only through a proxy, it is needed before the sign-in. */}
              <Button kind="quiet" onClick={() => setProxyOpen(true)}>
                {t('settings.proxy')}
              </Button>
            </div>
            <p className="login-note">{t('auth.safe')}</p>
          </>
        )}
      </div>
      <Sheet open={proxyOpen} onOpenChange={setProxyOpen} title={t('settings.proxy')} width={680}>
        <SettingsGroup>
          <ProxyRows />
        </SettingsGroup>
      </Sheet>
      <QrLinkSheet open={qrOpen} onOpenChange={setQrOpen} mode="pull" onSuccess={onLoginSuccess} />
    </div>
  );
}
