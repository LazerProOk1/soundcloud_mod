import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Loader2, Music } from '../../lib/icons';

/** A terminal failure must leave the app shell and a usable way forward. */
export function StudioRouteState({
  pending = false,
  missing = false,
  retry,
}: {
  pending?: boolean;
  missing?: boolean;
  retry?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <section className="studio-page studio-route-state">
      <div className="studio-feedback" role={pending ? 'status' : 'alert'} aria-busy={pending}>
        {pending ? (
          <Loader2 className="animate-spin" size={23} aria-hidden="true" />
        ) : (
          <Music size={23} aria-hidden="true" />
        )}
        <div>
          <h1>
            {t(
              pending ? 'routeState.loading' : missing ? 'routeState.missing' : 'routeState.error',
            )}
          </h1>
          {!pending && (
            <>
              <p>{t(missing ? 'routeState.missingHint' : 'routeState.errorHint')}</p>
              <div className="studio-actions">
                {retry && (
                  <button type="button" className="studio-control" onClick={retry}>
                    {t('common.retry')}
                  </button>
                )}
                <Link to="/home" className="studio-control">
                  {t('routeState.home')}
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
