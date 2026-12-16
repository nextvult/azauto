import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { groupDigits, millions } from '../format';
import { DashIcon, type DashIconName } from '../icons';
import type { DashboardDemo } from '../demo';
import { Sparkline } from './charts';

function Stat({
  to,
  icon,
  label,
  hint,
  children,
}: {
  to: string;
  icon: DashIconName;
  label: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <Link className="db-stat" to={to} title={hint}>
      <span className="db-stat__name">
        <span className="db-stat__icon">
          <DashIcon name={icon} />
        </span>
        {label}
        <DashIcon name="chevronRight" className="db-stat__arrow" />
      </span>
      {children}
    </Link>
  );
}

export type KpiCardsProps = {
  demo: DashboardDemo;
  unsorted: number | undefined;
  openDeals: { count: number; sum: number } | undefined;
  tasks: { overdue: number; today: number; doneToday: number } | undefined;
};

/** 4 ta asosiy ko'rsatkich (maket `.grid-4 .stat`): har biri tegishli sahifaga havola. */
export function KpiCards({ demo, unsorted, openDeals, tasks }: KpiCardsProps) {
  const { t } = useTranslation('dashboard');
  const k = demo.kpi;
  const delta = k.openDeals.deltaVsYesterday;
  const totalToday = tasks ? tasks.today + tasks.doneToday : 0;
  const pct = totalToday ? Math.round(((tasks?.doneToday ?? 0) / totalToday) * 100) : 0;
  const dash = '—';

  return (
    <div className="db-grid-4">
      <Stat to="/orders" icon="money" label={t('kpi.salesToday')} hint={t('kpi.salesTodayHint')}>
        <span className="db-stat__value" title={t('demoHint')}>
          {groupDigits(k.salesToday.amount)} <small>{t('kpi.currency')}</small>
        </span>
        <span className="db-stat__foot">
          <span>{t('kpi.salesTodaySub', { count: k.salesToday.orders })}</span>
        </span>
        <Sparkline values={k.salesToday.spark} />
      </Stat>

      <Stat
        to="/deals/unsorted"
        icon="chat"
        label={t('kpi.newRequests')}
        hint={t('kpi.newRequestsHint')}
      >
        <span className="db-stat__value" title={t('demoHint')}>
          {k.newRequests.today}
        </span>
        <span className="db-stat__foot">
          {unsorted !== undefined && unsorted > 0 && (
            <span className="db-badge db-badge--accent">
              {t('kpi.unsortedBadge', { count: unsorted })}
            </span>
          )}
          {t('kpi.todayArrived')}
        </span>
        <Sparkline values={k.newRequests.spark} />
      </Stat>

      <Stat to="/deals" icon="deals" label={t('kpi.openDeals')} hint={t('kpi.openDealsHint')}>
        <span className="db-stat__value">{openDeals ? openDeals.count : dash}</span>
        <span className="db-stat__foot">
          {t('kpi.total')}{' '}
          <b className="db-stat__sum">
            {openDeals ? t('kpi.mln', { value: millions(openDeals.sum) }) : dash}
          </b>
          {delta !== 0 && (
            <span
              className="db-delta"
              data-dir={delta < 0 ? 'down' : 'up'}
              title={t(delta < 0 ? 'kpi.deltaDown' : 'kpi.deltaUp', { count: Math.abs(delta) })}
            >
              <DashIcon name={delta < 0 ? 'trendDown' : 'trendUp'} />
              {Math.abs(delta)}
            </span>
          )}
        </span>
        <Sparkline values={k.openDeals.spark} />
      </Stat>

      <Stat to="/tasks" icon="tasks" label={t('kpi.overdueTasks')} hint={t('kpi.overdueTasksHint')}>
        <span className="db-stat__value" data-tone={tasks?.overdue ? 'attention' : undefined}>
          {tasks ? tasks.overdue : dash}
        </span>
        <span className="db-stat__foot">
          <span>{t('kpi.doneOfToday', { total: totalToday, done: tasks?.doneToday ?? 0 })}</span>
        </span>
        <span
          className="db-progress"
          role="img"
          aria-label={t('kpi.doneProgress', { done: tasks?.doneToday ?? 0 })}
          style={{ '--v': `${pct}%` } as CSSProperties}
        />
      </Stat>
    </div>
  );
}
