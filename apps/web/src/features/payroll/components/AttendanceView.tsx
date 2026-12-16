import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, Button } from '@/ui';
import { dayLabel, dayTip } from '../days';
import { duration, hm, monthName } from '../format';
import { Ico, type PayrollIconName } from '../icons';
import type { AttendanceDay, PayEmployee, PayrollData, TodayRow } from '../types';
import { MarkDialog } from './MarkDialog';
import { Chip, Dash, FilterPanel, Person, Section } from './parts';
import '../attendance.css';

type Group = 'all' | 'operator' | 'wholesale' | 'field';
const inGroup = (e: PayEmployee, g: Group) =>
  g === 'all' || (g === 'field' ? e.role === 'master' || e.role === 'courier' : e.role === g);

const MARK_ICON: Record<AttendanceDay['mark'], PayrollIconName | null> = {
  ok: 'check',
  kech: 'soat',
  yoq: 'x',
  dam: 'oy',
  bosh: null,
};

export function Mark({ d, tip, size }: { d: AttendanceDay; tip?: string; size?: 'legend' }) {
  const icon = MARK_ICON[d.mark];
  return (
    <span className="pr-dv" data-mark={d.mark} data-size={size} title={tip}>
      {icon && <Ico name={icon} />}
    </span>
  );
}

/** «Davomat» ko'rinishi: oy to'ri, bugungi holat, belgilash qoidalari. */
export function AttendanceView({ data }: { data: PayrollData }) {
  const { t } = useTranslation('payroll');
  const [group, setGroup] = useState<Group>('all');
  const [marking, setMarking] = useState(false);
  const byId = new Map(data.employees.map((e) => [e.id, e]));
  const rows = data.attendance.filter((a) => {
    const e = byId.get(a.id);
    return e && inGroup(e, group);
  });
  const count = (g: Group) => data.employees.filter((e) => inGroup(e, g)).length;
  const year = Number(data.month.slice(0, 4));
  const mon = Number(data.month.slice(5)) - 1;
  const days = new Date(year, mon + 1, 0).getDate();
  const dayList = Array.from({ length: days }, (_, i) => i + 1);
  const today = data.todayRows;
  const n = (s: TodayRow['status']) =>
    today.filter((r) => r.status === s || (s === 'work' && r.status === 'late')).length;

  return (
    <>
      <FilterPanel>
        <div className="pr-chips">
          {(['all', 'operator', 'wholesale', 'field'] as const).map((g) => (
            <Chip key={g} pressed={group === g} count={count(g)} onClick={() => setGroup(g)}>
              {t(`att.groups.${g}`)}
            </Chip>
          ))}
        </div>
      </FilterPanel>

      <Section
        icon="kalendar"
        title={t('att.title', { month: monthName(t, data.month, true) })}
        hint={t('att.hint')}
        actions={
          <Button variant="primary" onClick={() => setMarking(true)}>
            <Ico name="tahrir" />
            {t('att.mark')}
          </Button>
        }
        footer={<span>{t('att.footer')}</span>}
      >
        <div className="pr-legend pr-dav-legend" aria-label={t('att.legendLabel')}>
          <span className="pr-faint">{t('att.legend')}</span>
          {(['ok', 'kech', 'yoq', 'dam', 'bosh'] as const).map((m) => (
            <span key={m} className="pr-legend__item">
              <Mark d={{ mark: m }} size="legend" />
              {t(`att.marks.${m}`)}
            </span>
          ))}
        </div>
        <div className="pr-dav-wrap">
          <table className="pr-dav">
            <caption className="pr-sr">
              {t('att.title', { month: monthName(t, data.month, true) })}
            </caption>
            <thead>
              <tr>
                <th scope="col" className="pr-dav__name">
                  {t('table.employee')}
                </th>
                {dayList.map((d) => {
                  const wd = new Date(year, mon, d).getDay();
                  return (
                    <th
                      key={d}
                      scope="col"
                      data-off={wd === 0 || undefined}
                      data-today={d === data.today || undefined}
                    >
                      {d}
                      <small>{t(`weekdays.${wd}`)}</small>
                    </th>
                  );
                })}
                <th scope="col" className="pr-dav__sum">
                  <span className="pr-tip" title={t('att.cols.daysTip')}>
                    {t('att.cols.days')}
                  </span>
                </th>
                <th scope="col" className="pr-dav__sum">
                  <span className="pr-tip" title={t('att.cols.hoursTip')}>
                    {t('att.cols.hours')}
                  </span>
                </th>
                <th scope="col" className="pr-dav__sum">
                  <span className="pr-tip" title={t('att.cols.lateTip')}>
                    {t('att.cols.late')}
                  </span>
                </th>
                <th scope="col" className="pr-dav__sum">
                  <span className="pr-tip" title={t('att.cols.underTip')}>
                    {t('att.cols.under')}
                  </span>
                </th>
                <th scope="col" className="pr-dav__sum">
                  {t('att.cols.absent')}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => {
                const e = byId.get(a.id);
                if (!e) return null;
                return (
                  <tr key={a.id}>
                    <th scope="row" className="pr-dav__name">
                      <Person name={e.name} role={e.role} />
                    </th>
                    {a.days.map((d, i) => (
                      <td
                        key={i}
                        className="pr-dav__day"
                        data-today={i + 1 === data.today || undefined}
                      >
                        <Mark
                          d={d}
                          tip={d.mark === 'bosh' ? undefined : dayTip(t, data.month, i + 1, d)}
                        />
                      </td>
                    ))}
                    <td className="pr-dav__sum">
                      {a.workedDays}
                      <span className="pr-faint">/{a.planDays}</span>
                    </td>
                    <td className="pr-dav__sum">{hm(a.workedMin)}</td>
                    <td className="pr-dav__sum">
                      {a.lateDays ? (
                        t('att.lateCell', { days: a.lateDays, m: a.lateMin })
                      ) : (
                        <Dash />
                      )}
                    </td>
                    <td className="pr-dav__sum">{hm(a.underMin)}</td>
                    <td className="pr-dav__sum">
                      {a.absent ? (
                        <b className="pr-danger">{a.absent}</b>
                      ) : (
                        <span className="pr-faint">0</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <div className="pr-dav-grid">
        <Section
          icon="check"
          title={t('att.today.title', {
            label: dayLabel(t, data.month, data.today).replace(/,.*/, ''),
            wd: t(`weekdaysLong.${new Date(year, mon, data.today).getDay()}`),
          })}
          hint={t('att.today.hint', { from: data.workStart, to: data.workEnd, now: data.nowTime })}
          actions={
            <>
              <Badge tone="success">
                <span className="pr-dot" />
                {t('att.today.working', { count: n('work') })}
              </Badge>
              <Badge tone="danger">
                <span className="pr-dot" />
                {t('att.today.absent', { count: n('absent') })}
              </Badge>
              <Badge variant="outline">{t('att.today.off', { count: n('off') })}</Badge>
            </>
          }
        >
          <ul className="pr-today">
            {today.map((r) => {
              const e = byId.get(r.id);
              if (!e) return null;
              return (
                <li key={r.id} className="pr-today__row">
                  <Person name={e.name} role={e.role} />
                  <TodayStatusBadge r={r} />
                  <div className="pr-today__time">
                    {r.since ? (
                      <>
                        <b className="pr-num">{r.since}</b>{' '}
                        <span className="pr-faint">
                          {t('att.today.since', { time: duration(t, r.forMin ?? 0) })}
                        </span>
                      </>
                    ) : (
                      <span className="pr-faint">
                        {r.status === 'off'
                          ? t('att.today.offHint')
                          : t('att.today.startedAt', { time: data.workStart })}
                      </span>
                    )}
                  </div>
                  <div className="pr-today__via">
                    {r.via ? (
                      <span className="pr-via">
                        <Ico name={r.via === 'wifi' ? 'wifi' : 'telegram'} />
                        <b>{t(`att.via.${r.via}`)}</b>
                        <span className="pr-faint">
                          {r.via === 'wifi'
                            ? t('att.today.computer')
                            : t('att.today.location', { m: r.distance })}
                        </span>
                      </span>
                    ) : (
                      <span className="pr-faint">
                        {r.status === 'absent' ? t('att.today.reminded') : '—'}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>
        <Section icon="info" title={t('att.rules.title')} hint={t('att.rules.hint')}>
          <ul className="pr-rules">
            {(['wifi', 'gps', 'bot', 'manual'] as const).map((k) => (
              <li key={k}>
                <span className="pr-rules__icon">
                  <Ico
                    name={
                      k === 'wifi'
                        ? 'wifi'
                        : k === 'gps'
                          ? 'joy'
                          : k === 'bot'
                            ? 'telegram'
                            : 'tahrir'
                    }
                  />
                </span>
                <div>
                  <b>{t(`att.rules.${k}.title`)}</b> {t(`att.rules.${k}.text`)}
                </div>
              </li>
            ))}
          </ul>
        </Section>
      </div>
      <MarkDialog open={marking} data={data} onClose={() => setMarking(false)} />
    </>
  );
}

function TodayStatusBadge({ r }: { r: TodayRow }) {
  const { t } = useTranslation('payroll');
  if (r.status === 'off') return <Badge variant="outline">{t('att.today.offDay')}</Badge>;
  const tone = r.status === 'work' ? 'success' : r.status === 'late' ? 'warning' : 'danger';
  return (
    <Badge tone={tone}>
      <span className="pr-dot" />
      {r.status === 'late'
        ? t('att.today.lateBadge', { m: r.lateMin })
        : t(`att.today.${r.status}Badge`)}
    </Badge>
  );
}
