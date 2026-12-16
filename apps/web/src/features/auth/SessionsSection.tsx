import { SETTINGS_REGISTRY } from '@azauto/shared';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useLocale } from '@/app/preferences';
import { formatDate } from '@/lib/format';
import { Badge, Button, EmptyState, ErrorState, SkeletonList, toast } from '@/ui';
import {
  type OwnSession,
  useCloseOtherSessionsMutation,
  useCloseSessionMutation,
  useOwnSessionsQuery,
} from './api';
import { Icon } from './icons';
import { describeUserAgent } from './userAgent';

/**
 * «Mening sessiyalarim» (F.4.10, F.8.1): qurilma turi, brauzer, oxirgi faollik va yopish tugmasi.
 * Joriy sessiya belgilanadi va undagi «Yopish» yo'q: shu qurilmadan chiqish — «Chiqish» tugmasi
 * (manba 1.3: serverda bekor qilinadi va cookie ham tozalanadi; `DELETE` faqat sessiyani yopardi).
 */
export function SessionsSection(props: { enabled: boolean }): ReactNode {
  const { t } = useTranslation(['account', 'common']);
  const { locale } = useLocale();
  const timeZone =
    usePublicSettingsQuery().data?.['company.timezone'] ??
    SETTINGS_REGISTRY['company.timezone'].default;
  const query = useOwnSessionsQuery(props.enabled);
  const closeOne = useCloseSessionMutation();
  const closeOthers = useCloseOtherSessionsMutation();

  const sessions = query.data ?? [];
  const others = sessions.filter((s) => !s.current);

  const browserOf = (s: OwnSession) =>
    describeUserAgent(s.userAgent) ?? t('account:sessions.unknownBrowser');

  const onClose = (s: OwnSession) =>
    closeOne.mutate(s.id, {
      onSuccess: () => toast.success(t('account:sessions.closed')),
      onError: (e) => toast.error(errorMessage(e)),
    });

  const onCloseOthers = () =>
    closeOthers.mutate(
      others.map((s) => s.id),
      {
        onSuccess: () => toast.success(t('account:sessions.othersClosed')),
        onError: (e) => toast.error(errorMessage(e)),
      },
    );

  let body: ReactNode;
  if (query.isPending) {
    // Seans qatorlari shaklida (qurilma belgisi + ikki qator matn).
    body = <SkeletonList rows={2} rowHeight={64} label={t('common:loading')} />;
  } else if (query.isError) {
    body = (
      <ErrorState
        message={errorMessage(query.error)}
        requestId={query.error.requestId}
        onRetry={() => void query.refetch()}
      />
    );
  } else if (sessions.length === 0) {
    body = <EmptyState title={t('account:sessions.empty')} />;
  } else {
    body = (
      <>
        <ul className="account-sessions">
          {sessions.map((s) => {
            const device = t(`account:sessions.device.${s.deviceType}`);
            const browser = browserOf(s);
            const closing = closeOne.isPending && closeOne.variables === s.id;
            return (
              <li key={s.id}>
                <span className="account-sessions__icon" aria-hidden="true">
                  <Icon name={s.deviceType === 'MOBILE' ? 'phone' : 'monitor'} size={18} />
                </span>
                <div className="account-sessions__main">
                  <div>
                    <strong>{device}</strong> · {browser}{' '}
                    {s.current && <Badge tone="info">{t('account:sessions.current')}</Badge>}
                  </div>
                  <div className="account-sessions__meta">
                    {t('account:sessions.lastActivity', {
                      date: formatDate(s.lastUsedAt, { locale, timeZone }),
                    })}
                  </div>
                  {s.current && (
                    <div className="account-sessions__meta">
                      {t('account:sessions.currentHint')}
                    </div>
                  )}
                </div>
                {!s.current && (
                  <Button
                    variant="secondary"
                    loading={closing}
                    disabled={closeOthers.isPending}
                    aria-label={t('account:sessions.closeLabel', { device, browser })}
                    onClick={() => onClose(s)}
                  >
                    {t('account:sessions.close')}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
        {others.length > 1 && (
          <Button
            variant="danger"
            loading={closeOthers.isPending}
            disabled={closeOne.isPending}
            onClick={onCloseOthers}
          >
            {t('account:sessions.closeOthers')}
          </Button>
        )}
      </>
    );
  }

  return (
    <section aria-labelledby="account-sessions-title">
      <h3 id="account-sessions-title">{t('account:sessions.title')}</h3>
      {body}
    </section>
  );
}
