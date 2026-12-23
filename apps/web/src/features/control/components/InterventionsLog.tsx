import { settingDefault } from '@azauto/shared';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useLocale } from '@/app/preferences';
import { formatDate } from '@/lib/format';
import { Badge, ErrorState, SkeletonTable } from '@/ui';
import { secondsLabel } from '../helpers';
import { CtIcon } from '../icons';
import { INTERVENTIONS_LIMIT, useLatestInterventions, type InterventionRow } from '../queries';
import { Section } from './Section';

/** «Aralashuvlar jurnali» — HAQIQIY ma'lumot (`GET /interventions`). Qator — mijoz kartasi. */
export function InterventionsLog() {
  const { t } = useTranslation('control');
  const { locale } = useLocale();
  const navigate = useNavigate();
  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');
  const reasons =
    settings.data?.['messages.interventionReasons'] ??
    settingDefault('messages.interventionReasons');
  const reasonLabel = useMemo(() => {
    const map = new Map(reasons.map((r) => [r.code, locale === 'ru' ? r.nameRu : r.nameUz]));
    return (code: string) => map.get(code) ?? code;
  }, [reasons, locale]);
  const query = useLatestInterventions(true);
  const items = query.data?.items ?? [];
  const today = formatDate(new Date().toISOString(), { locale, timeZone, style: 'date' });
  const when = (iso: string) => {
    const date = formatDate(iso, { locale, timeZone, style: 'date' });
    return formatDate(iso, { locale, timeZone, style: date === today ? 'time' : 'datetime' });
  };
  const content = (e: InterventionRow) => {
    if (e.kind === 'CALL')
      return e.callDurationSec != null ? secondsLabel(t, e.callDurationSec) : '—';
    const text = e.firstText ? `«${e.firstText}»` : '—';
    return e.messageCount > 1 ? `${text} · ${t('log.messages', { count: e.messageCount })}` : text;
  };

  return (
    <Section
      icon="history"
      title={t('log.title')}
      description={t('log.description', { count: INTERVENTIONS_LIMIT })}
    >
      {query.isPending ? (
        <SkeletonTable rows={5} columns={6} />
      ) : query.isError ? (
        <ErrorState onRetry={() => void query.refetch()} />
      ) : items.length === 0 ? (
        <p className="cn-empty">{t('log.empty')}</p>
      ) : (
        <div
          className="cn-table-wrap ui-reveal"
          role="region"
          aria-label={t('log.title')}
          tabIndex={0}
        >
          <table className="ui-table cn-table">
            <thead>
              <tr>
                <th scope="col">{t('log.colTime')}</th>
                <th scope="col" title={t('log.colStaffTip')}>
                  {t('log.colStaff')}
                </th>
                <th scope="col">{t('log.colAction')}</th>
                <th scope="col">{t('log.colClient')}</th>
                <th scope="col" title={t('log.colOwnerTip')}>
                  {t('log.colOwner')}
                </th>
                <th scope="col" title={t('log.colReasonTip')}>
                  {t('log.colReason')}
                </th>
                <th scope="col" title={t('log.colTextTip')}>
                  {t('log.colText')}
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((e) => {
                const clientName = e.client.name ?? t('log.hiddenClient');
                return (
                  <tr
                    key={e.id}
                    data-clickable=""
                    onClick={() => void navigate(`/clients/${e.client.id}`)}
                  >
                    <td className="cn-num">{when(e.createdAt)}</td>
                    <td>{e.user.name ?? t('log.unknown')}</td>
                    <td>
                      <Badge>
                        <CtIcon name={e.kind === 'CALL' ? 'phone' : 'chat'} />
                        {e.kind === 'CALL' ? t('log.called') : t('log.wrote')}
                      </Badge>
                    </td>
                    <td>
                      <Link
                        to={`/clients/${e.client.id}`}
                        className="cn-link"
                        aria-label={t('log.openClient', { name: clientName })}
                        onClick={(ev) => ev.stopPropagation()}
                      >
                        {clientName}
                      </Link>
                    </td>
                    <td>{e.owner.name ?? t('log.unknown')}</td>
                    <td className="cn-reason">
                      {e.reasonCode ? (
                        reasonLabel(e.reasonCode)
                      ) : (
                        <span className="cn-zero">{t('log.noReason')}</span>
                      )}
                    </td>
                    <td>{content(e)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}
