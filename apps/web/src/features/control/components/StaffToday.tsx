import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { useLocale } from '@/app/preferences';
import { Badge } from '@/ui';
import type { StaffToday as Row } from '../demo';
import { initials, minutesLabel, num, pick } from '../helpers';
import { Section } from './Section';

/** O'rtacha javob shundan oshsa — norma buzilgan (qizil). */
const AVG_LIMIT_MIN = 10;
/** 15+ daqiqali javoblar shundan ko'p bo'lsa — qizil. */
const SLOW_LIMIT = 4;

function Presence({ row }: { row: Row }) {
  const { t } = useTranslation('control');
  if (row.presence === 'dayOff') return <Badge variant="outline">{t('staff.dayOff')}</Badge>;
  const tone =
    row.presence === 'late' ? 'warning' : row.presence === 'absent' ? 'danger' : 'neutral';
  const label =
    row.presence === 'late'
      ? t('staff.late', { min: row.lateMin ?? 0 })
      : row.presence === 'absent'
        ? t('staff.absent')
        : t('staff.working');
  return (
    <span className="cn-dot">
      <Badge tone={tone}>{label}</Badge>
    </span>
  );
}

/** «Xodimlar bugun» (namuna). Qator — xodimning oylik sahifasi (`/payroll`). */
export function StaffTodaySection({ rows }: { rows: readonly Row[] }) {
  const { t } = useTranslation('control');
  const { locale } = useLocale();
  const navigate = useNavigate();
  const level = (n: number, danger: boolean) =>
    danger ? 'cn-num cn-red' : n > 0 ? 'cn-num cn-bold' : 'cn-num cn-zero';

  return (
    <Section
      icon="staff"
      title={t('staff.title')}
      count={<Badge>{rows.length}</Badge>}
      description={t('staff.description')}
      footer={<span className="cn-faint">{t('staff.hint')}</span>}
    >
      <div className="cn-table-wrap" role="region" aria-label={t('staff.title')} tabIndex={0}>
        <table className="ui-table cn-table">
          <thead>
            <tr>
              <th scope="col">{t('staff.colStaff')}</th>
              <th scope="col" title={t('staff.colTodayTip')}>
                {t('staff.colToday')}
              </th>
              <th scope="col" className="cn-num" title={t('staff.colRepliesTip')}>
                {t('staff.colReplies')}
              </th>
              <th scope="col" className="cn-num" title={t('staff.colAvgTip')}>
                {t('staff.colAvg')}
              </th>
              <th scope="col" className="cn-num" title={t('staff.colSlowTip')}>
                {t('staff.colSlow')}
              </th>
              <th scope="col" className="cn-num" title={t('staff.colCallsTip')}>
                {t('staff.colCalls')}
              </th>
              <th scope="col" className="cn-num" title={t('staff.colClientsTip')}>
                {t('staff.colClients')}
              </th>
              <th scope="col" className="cn-num" title={t('staff.colOverdueTip')}>
                {t('staff.colOverdue')}
              </th>
              <th scope="col" className="cn-num" title={t('staff.colSalesTip')}>
                {t('staff.colSales')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={9} className="cn-empty-cell">
                  {t('staff.empty')}
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr
                  key={r.id}
                  data-clickable=""
                  onClick={() => void navigate(`/payroll?xodim=${encodeURIComponent(r.id)}`)}
                >
                  <td>
                    <div className="cn-person">
                      <span className="cn-avatar" data-online={r.online} aria-hidden="true">
                        {initials(r.name)}
                      </span>
                      <div>
                        <Link
                          to={`/payroll?xodim=${encodeURIComponent(r.id)}`}
                          className="cn-person__name"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {r.name}
                          <span className="ui-visually-hidden">
                            {' '}
                            ({r.online ? t('staff.online') : t('staff.offline')})
                          </span>
                        </Link>
                        <small>{pick(r.role, locale)}</small>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="cn-presence">
                      <Presence row={r} />
                      <span>{pick(r.note, locale)}</span>
                    </div>
                  </td>
                  <td className="cn-num">{num(r.replies, locale)}</td>
                  <td
                    className={
                      r.avgReplyMin === null
                        ? 'cn-num cn-zero'
                        : r.avgReplyMin > AVG_LIMIT_MIN
                          ? 'cn-num cn-red'
                          : 'cn-num'
                    }
                  >
                    {r.avgReplyMin === null
                      ? '—'
                      : t('staff.minutes', { value: num(r.avgReplyMin, locale) })}
                  </td>
                  <td className={level(r.slowReplies, r.slowReplies >= SLOW_LIMIT)}>
                    {num(r.slowReplies, locale)}
                  </td>
                  <td className="cn-num">
                    {num(r.calls, locale)}
                    {r.calls > 0 && <span className="cn-sub">{minutesLabel(t, r.callMin)}</span>}
                  </td>
                  <td className="cn-num">{num(r.clients, locale)}</td>
                  <td className={level(r.overdue, false)}>{num(r.overdue, locale)}</td>
                  <td className="cn-num">
                    {r.sales > 0 ? num(r.sales, locale) : '—'}
                    {r.salesMln !== null && (
                      <span className="cn-sub">
                        {t('staff.mln', { value: num(r.salesMln, locale) })}
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </Section>
  );
}
