import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { useLocale } from '@/app/preferences';
import { usePermission } from '@/auth/usePermission';
import { Badge } from '@/ui';
import { ControlLayout } from '../components/ControlLayout';
import { minutesLabel, num } from '../helpers';
import { CtIcon, type CtIconName } from '../icons';
import { useLatestInterventions, useOverdueTasks } from '../queries';

function Stat({
  icon,
  name,
  value,
  sub,
  danger,
}: {
  icon: CtIconName;
  name: string;
  value: ReactNode;
  sub: ReactNode;
  danger?: boolean;
}) {
  return (
    <article className="ct-stat">
      <h3 className="ct-stat__name">
        <span className="ct-stat__icon" aria-hidden="true">
          <CtIcon name={icon} />
        </span>
        {name}
      </h3>
      <div className={danger ? 'ct-stat__value ct-stat__value--danger' : 'ct-stat__value'}>
        {value}
      </div>
      <div className="ct-stat__sub">{sub}</div>
    </article>
  );
}

type Jump = {
  to: string;
  icon: CtIconName;
  title: string;
  hint: string;
  count?: ReactNode;
};

/**
 * `/control` — Xodim nazorati, umumiy ko'rinish (maket `#/nazorat` boshi): ko'rsatkichlar va har
 * bo'limga havola (sanoq bilan). Bo'limlar — `/control/staff`, `/alerts`, `/interventions`,
 * `/coach`, `/system`.
 */
export default function ControlPage() {
  const { t } = useTranslation('control');
  const { locale } = useLocale();
  const { search } = useLocation();
  const canReadLog = usePermission('interventions.read');
  const overdue = useOverdueTasks();
  const overdueCount = overdue.data?.tasksOverdue;
  const log = useLatestInterventions(canReadLog);

  return (
    <ControlLayout>
      {({ data, staffRows, alerts, coach, warnCount }) => {
        const jumps: Jump[] = [
          {
            to: '/control/staff',
            icon: 'staff',
            title: t('pages.staff'),
            hint: t('pages.staffHint'),
            count: <Badge>{staffRows.length}</Badge>,
          },
          {
            to: '/control/alerts',
            icon: 'warning',
            title: t('pages.alerts'),
            hint: t('pages.alertsHint'),
            count: <Badge tone={alerts.length ? 'danger' : undefined}>{alerts.length}</Badge>,
          },
          ...(canReadLog
            ? [
                {
                  to: '/control/interventions',
                  icon: 'history' as const,
                  title: t('pages.log'),
                  hint: t('pages.logHint'),
                  count: log.data && (
                    <Badge>
                      {log.data.items.length}
                      {log.data.nextCursor ? '+' : ''}
                    </Badge>
                  ),
                },
              ]
            : []),
          {
            to: '/control/coach',
            icon: 'robot',
            title: t('pages.coach'),
            hint: t('pages.coachHint', { score: coach.summary.average }),
            count: <Badge>{coach.calls.length}</Badge>,
          },
          {
            to: '/control/system',
            icon: 'shield',
            title: t('pages.system'),
            hint: t('pages.systemHint'),
            count: warnCount > 0 && <Badge tone="warning">{warnCount}</Badge>,
          },
        ];
        return (
          <>
            <div className="ct-stats">
              <Stat
                icon="staff"
                name={t('stats.online')}
                value={
                  <>
                    {num(data.stats.online, locale)}
                    <small>/ {num(data.stats.staffTotal, locale)}</small>
                  </>
                }
                sub={t('stats.onlineSub', { absent: data.stats.absent, dayOff: data.stats.dayOff })}
              />
              <Stat
                icon="reply"
                name={t('stats.replies')}
                value={num(data.stats.replies, locale)}
                sub={t('stats.repliesSub')}
              />
              <Stat
                icon="clock"
                name={t('stats.avgReply')}
                value={
                  <>
                    {num(data.stats.avgReplyMin, locale)}
                    <small>{t('stats.min')}</small>
                  </>
                }
                sub={
                  <Badge tone="danger">{t('stats.slow', { count: data.stats.slowReplies })}</Badge>
                }
              />
              <Stat
                icon="phone"
                name={t('stats.calls')}
                value={num(data.stats.calls, locale)}
                sub={t('stats.callsSub', { time: minutesLabel(t, data.stats.callMin) })}
              />
              <Stat
                icon="tasks"
                name={t('stats.overdue')}
                value={overdueCount === undefined ? '—' : num(overdueCount, locale)}
                danger={Boolean(overdueCount)}
                sub={t('stats.overdueSub')}
              />
            </div>

            <nav className="ct-jumps" aria-label={t('pages.moreLabel')}>
              {jumps.map((j) => (
                <Link key={j.to} to={`${j.to}${search}`} className="ct-jump">
                  <span className="ct-jump__icon" aria-hidden="true">
                    <CtIcon name={j.icon} />
                  </span>
                  <span className="ct-jump__text">
                    <b>{j.title}</b>
                    <span>{j.hint}</span>
                  </span>
                  <span className="ct-jump__count">{j.count}</span>
                  <span className="ct-jump__more">{t('pages.open')} →</span>
                </Link>
              ))}
            </nav>
          </>
        );
      }}
    </ControlLayout>
  );
}
