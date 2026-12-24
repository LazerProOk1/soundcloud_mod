import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { SocialIcon } from '../components/artist/socials';
import { QrLinkSheet } from '../components/auth/QrLinkSheet';
import { Button } from '../components/ui/Button';
import { Check, ClipboardCopy, Loader2, Smartphone } from '../lib/icons';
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
  const fetchUser = useAuthStore((s) => s.fetchUser);
  const setOfflineBypass = useAppStatusStore((s) => s.setOfflineBypass);
  const [copied, setCopied] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [flowError, setFlowError] = useState<OAuthFlowError | null>(null);

  const handleEnterOffline = () => {
    setOfflineBypass(true);
    navigate('/offline', { replace: true });
  };

  const onLoginSuccess = async (sessionId: string) => {
    setSession(sessionId);
    await fetchUser();
    queryClient.invalidateQueries();
  };

  const handleFlowError = (err: OAuthFlowError) => {
    setFlowError(err);
  };

  const { startLogin, authUrl, isPolling, step } = useOAuthFlow(onLoginSuccess, handleFlowError);

  const handleLogin = async () => {
    setFlowError(null);
    try {
      await startLogin();
    } catch (e) {
      console.error('Login failed:', e);
    }
  };

  const stepLabel =
    step === 'token'
      ? t('auth.stepToken')
      : step === 'profile'
        ? t('auth.stepProfile')
        : step === 'session'
          ? t('auth.stepSession')
          : t('auth.stepWaiting');

  return (
    <div className="login">
      <LoginScene />
      <div className="login-words">
        <img src="/app-icon.webp" alt="" width={72} height={72} />
        <h1>SoundCloud Mod</h1>
        <p className="mt-4 max-w-[360px] text-[17px] leading-relaxed text-white/80">
          {t(isPolling ? 'auth.signingIn' : 'auth.tagline')}
        </p>

        {flowError && (
          <div role="alert" className="login-error">
            <p className="text-[15px] font-semibold text-white">
              {flowError.kind === 'expired'
                ? t('auth.errorExpiredTitle')
                : flowError.kind === 'unreachable'
                  ? t('auth.errorServerTitle')
                  : t('auth.errorFailedTitle')}
            </p>
            <p className="mt-1 break-words text-[14px] text-white/75">
              {flowError.kind === 'unreachable' ? t('auth.errorServerDesc') : flowError.message}
            </p>
          </div>
        )}

        {isPolling ? (
          <div className="mt-9 flex flex-wrap items-center gap-4">
            <Loader2 size={22} className="animate-spin text-white" />
            <p className="text-[15px] text-white">{stepLabel}</p>
            {authUrl && (
              <Button
                className="px-4"
                icon={copied ? <Check size={17} /> : <ClipboardCopy size={17} />}
                onClick={() => {
                  navigator.clipboard.writeText(authUrl);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
              >
                {t(copied ? 'auth.copied' : 'auth.copyLink')}
              </Button>
            )}
          </div>
        ) : (
          <>
            <div className="mt-9 flex flex-wrap gap-2.5">
              <Button
                kind="main"
                className="h-12 px-6 text-[15px]"
                icon={<SocialIcon kind="soundcloud" size={20} />}
                onClick={handleLogin}
              >
                {t(flowError ? 'auth.retry' : 'auth.signIn')}
              </Button>
              <Button
                className="h-12 px-5 text-[15px]"
                icon={<Smartphone size={18} />}
                onClick={() => setQrOpen(true)}
              >
                {t('qrLink.scanQr')}
              </Button>
            </div>
            <button
              type="button"
              onClick={handleEnterOffline}
              className="mt-8 block max-w-[380px] cursor-pointer text-left text-[14px] text-white/75 hover:text-white"
            >
              <span className="font-semibold text-white underline decoration-white/35 underline-offset-4">
                {t('auth.continueOffline')}
              </span>
              <span className="mt-1 block leading-relaxed">{t('auth.continueOfflineDesc')}</span>
            </button>
          </>
        )}
      </div>
      <QrLinkSheet open={qrOpen} onOpenChange={setQrOpen} mode="pull" onSuccess={onLoginSuccess} />
    </div>
  );
}
