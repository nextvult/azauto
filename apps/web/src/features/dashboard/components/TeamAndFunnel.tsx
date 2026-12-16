import { useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { Tabs } from '@/ui';
import type { DashboardDemo, DemoTeamStats } from '../demo';
import { groupDigits, initials } from '../format';
import { DashIcon } from '../icons';

type Period = 'today' | 'week';

const PAYROLL = '/payroll';

function num(v: number | null) {
  return v === null ? <td className="db-num db-faint">—</td> : <td className="db-num">{v}</td>;
}

/** «Jamoa holati» (maket: jadval, Bugun/Hafta segmenti). Namuna ma'lumot — backendda statistika yo'q. */
export function TeamTable({
  team,
  dates,
}: {
  team: DashboardDemo['team'];
  /** Haqiqiy bugungi sana va oxirgi 7 kun oralig'i (matn). */
  dates: { today: string; week: string };
}) {
  const { t } = useTranslation('dashboard');
  const navigate = useNavigate();
  const [period, setPeriod] = useState<Period>('today');
  const week = period === 'week';

  return (
    <section className="db-card db-span-8" aria-labelledby="db-team-title">
      <div className="db-card__head">
        <span className="db-card__icon">
          <DashIcon name="staff" />
        </span>
        <div className="db-card__title">
          <h3 id="db-team-title">{t('team.title')}</h3>
          <div className="db-card__hint">
            {week
              ? t('team.hintWeek', { range: dates.week })
              : t('team.hintToday', { date: dates.today })}
          </div>
        </div>
        <div className="db-card__actions db-segment-sm">
          <Tabs
            variant="segment"
            label={t('team.periodLabel')}
            items={[
              { value: 'today', label: t('team.today') },
              { value: 'week', label: t('team.week') },
            ]}
            value={period}
            onChange={setPeriod}
          />
        </div>
      </div>
      <div className="db-table-wrap">
        <table className="db-table">
          <thead>
            <tr>
              <th>{t('team.staff')}</th>
              <th>{week ? t('team.avgArrival') : t('team.arrived')}</th>
              <th className="db-num" title={t('team.repliesHint')}>
                {t('team.replies')}
              </th>
              <th className="db-num">{t('team.calls')}</th>
              <th className="db-num">{t('team.clients')}</th>
              <th className="db-num" title={t('team.overdueHint')}>
                {t('team.overdue')}
              </th>
              <th className="db-num">{t('team.sales')}</th>
            </tr>
          </thead>
          <tbody>
            {team.rows.map((r) => {
              const s: DemoTeamStats = week ? r.week : r.today;
              const late = !week && s.lateMinutes;
              return (
                <tr key={r.id} className="db-table__click" onClick={() => void navigate(PAYROLL)}>
                  <td>
                    <span className="db-person">
                      <span className="db-avatar db-avatar--sm" data-presence={r.presence}>
                        {initials(r.name)}
                      </span>
                      <span className="db-person__text">
                        <Link
                          to={PAYROLL}
                          className="db-person__name"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {r.name}
                        </Link>
                        <span className="db-person__role">
                          {r.role}
                          <span className="ui-visually-hidden">
                            , {t(`team.presence.${r.presence}`)}
                          </span>
                        </span>
                      </span>
                    </span>
                  </td>
                  <td>
                    <span
                      className={
                        late ? 'db-badge db-badge--warning db-badge--dot' : 'db-badge db-badge--dot'
                      }
                      title={late ? t('team.late', { count: s.lateMinutes }) : undefined}
                    >
                      {s.arrived}
                    </span>
                  </td>
                  {num(s.replies)}
                  {num(s.calls)}
                  {num(s.clients)}
                  <td className="db-num">
                    {r.overdue > 0 ? (
                      <span className="db-badge db-badge--accent">{r.overdue}</span>
                    ) : (
                      <span className="db-faint">0</span>
                    )}
                  </td>
                  <td className="db-num">
                    {s.sales ? (
                      <>
                        <b>{groupDigits(s.sales.amount)}</b>{' '}
                        <span className="db-faint">· {s.sales.orders}</span>
                      </>
                    ) : (
                      <span className="db-faint">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export type FunnelStage = { id: string; name: string; count: number };

/** «Savdo voronkasi»: bosqichlar sonlari haqiqiy (`GET /deals/board`), konversiya — namuna. */
export function Funnel({
  stages,
  conversion,
  wide = false,
}: {
  stages: FunnelStage[] | undefined;
  conversion: DashboardDemo['conversion'];
  /** Jamoa jadvali yo'q (ruxsat) — voronka butun qatorni egallaydi. */
  wide?: boolean;
}) {
  const { t } = useTranslation('dashboard');
  const total = stages?.reduce((a, s) => a + s.count, 0) ?? 0;
  const max = Math.max(1, ...(stages ?? []).map((s) => s.count));
  return (
    <section
      className={wide ? 'db-card db-span-12' : 'db-card db-span-4'}
      aria-labelledby="db-funnel-title"
    >
      <div className="db-card__head">
        <span className="db-card__icon">
          <DashIcon name="deals" />
        </span>
        <div className="db-card__title">
          <h3 id="db-funnel-title">
            {t('funnel.title')} {stages && <span className="db-badge">{total}</span>}
          </h3>
          <div className="db-card__hint">{t('funnel.hint')}</div>
        </div>
      </div>
      <div className="db-card__body db-funnel">
        {stages?.length === 0 && <p className="db-faint">{t('funnel.empty')}</p>}
        {stages?.map((s) => (
          <Link key={s.id} className="db-hbar" to="/deals">
            <span className="db-truncate">{s.name}</span>
            <span className="db-hbar__track">
              <span style={{ '--v': `${Math.round((s.count / max) * 100)}%` } as CSSProperties} />
            </span>
            <span className="db-num">{s.count}</span>
          </Link>
        ))}
        <hr className="db-divider" />
        <div className="db-funnel__conv" title={t('demoHint')}>
          <span className="db-muted">{t('funnel.conversion')}</span>
          <span className="db-funnel__conv-value">
            <b className="db-num">{conversion.percent.toFixed(1).replace('.', ',')}%</b>
            <span className="db-delta" data-dir={conversion.delta < 0 ? 'down' : 'up'}>
              <DashIcon name={conversion.delta < 0 ? 'trendDown' : 'trendUp'} />
              {Math.abs(conversion.delta).toFixed(1).replace('.', ',')}
            </span>
          </span>
        </div>
      </div>
    </section>
  );
}
