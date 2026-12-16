import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { usePermission } from '@/auth/usePermission';
import { Badge } from '@/ui';
import {
  manualSum,
  okladUsd,
  profitShare,
  replySum,
  round2,
  taskSum,
  toSom,
  totalUsd,
} from '../calc';
import { dayLabel } from '../days';
import { duration, hm, minusUsd, monthName, num, usd } from '../format';
import { Ico, type PayrollIconName } from '../icons';
import type { AttendanceDay, PayrollData } from '../types';
import { Hint } from './parts';
import '../my.css';

/** «Mening oyligim» (oddiy xodim ko'rinishi): daromad, kunlik savdo, ushlanmalar, davomat. */
export function MyPayView({ data }: { data: PayrollData }) {
  const canAll = usePermission('payroll.readAll');
  const { t } = useTranslation('payroll');
  const e = data.employees.find((x) => x.id === data.me.id);
  const att = data.attendance.find((x) => x.id === data.me.id);
  if (!e || e.calc.kind !== 'salary' || !att) return null;
  const c = e.calc;
  const rate = data.rate;
  const oklad = okladUsd(c, rate);
  const profit = profitShare(c);
  const fines = round2(replySum(c) + taskSum(c) + manualSum(e));
  const deductions = round2(c.underUsd + fines);
  const total = totalUsd(e, rate);
  const positive = oklad + c.salesUsd + profit;
  const pct = (v: number) => `${((v / positive) * 100).toFixed(1)}%`;
  const closed = data.closed.some((x) => x.month === data.month);
  const month = monthName(t, data.month, true);
  const year = Number(data.month.slice(0, 4));
  const mon = Number(data.month.slice(5)) - 1;
  const days = new Date(year, mon + 1, 0).getDate();
  // Dushanbadan boshlanadigan hafta: birinchi kungacha bo'sh kataklar.
  const lead = (new Date(year, mon, 1).getDay() + 6) % 7;
  const max = Math.max(...data.me.daily.map((d) => d.usd));
  const lastDay = data.me.daily[data.me.daily.length - 1]?.day ?? data.today;

  const bars: {
    key: string;
    color: string;
    label: string;
    value: string;
    hint: string;
    neg?: boolean;
    v: number;
  }[] = [
    {
      key: 'oklad',
      color: 'var(--color-chart-1)',
      label: t('detail.oklad'),
      value: usd(oklad),
      hint: t('detail.okladHint', { som: num(c.okladSom), rate: num(rate) }),
      v: oklad,
    },
    {
      key: 'sales',
      color: 'var(--color-chart-2)',
      label: t('detail.sales'),
      value: usd(c.salesUsd, { plus: true }),
      hint: t('mine.salesHint', { count: c.salesOrders }),
      v: c.salesUsd,
    },
    {
      key: 'profit',
      color: 'var(--color-chart-3)',
      label: t('detail.profit'),
      value: usd(profit, { plus: true }),
      hint: t('detail.profitHint', { profit: usd(c.profitUsd), pct: c.profitPct }),
      v: profit,
    },
    {
      key: 'minus',
      color: 'var(--color-attention)',
      label: t('mine.deductions'),
      value: minusUsd(deductions),
      hint: t('mine.deductionsHint', { under: minusUsd(c.underUsd), fines: minusUsd(fines) }),
      neg: true,
      v: deductions,
    },
  ];

  const fineRows: {
    icon: PayrollIconName;
    tone: string;
    title: string;
    text: string;
    usd: number;
  }[] = [
    {
      icon: 'trend-past',
      tone: 'muted',
      title: t('detail.under'),
      text: t('mine.underText', { time: duration(t, c.underMin), rate: c.underRate }),
      usd: c.underUsd,
    },
    ...c.reply.map((r) => ({
      icon: 'chat' as const,
      tone: 'muted',
      title: t('detail.reply'),
      text: [
        r.at,
        r.client,
        r.replyMin === null ? t('detail.noAnswer') : t('mine.answeredIn', { m: r.replyMin }),
      ].join(' · '),
      usd: r.usd,
    })),
    ...c.tasks.map((x) => ({
      icon: 'vazifa' as const,
      tone: 'danger',
      title: t('detail.task'),
      text: [
        x.task,
        x.client,
        t('mine.due', { due: x.due }),
        t('mine.late', { count: x.days }),
        ...(x.open ? [t('mine.open')] : []),
      ].join(' · '),
      usd: x.usd,
    })),
    ...c.manual.map((m) => ({
      icon: 'ogohlantirish' as const,
      tone: 'muted',
      title: t('mine.manual'),
      text: [m.date, m.reason, t('mine.byAdmin')].filter(Boolean).join(' · '),
      usd: m.usd,
    })),
  ];

  return (
    <>
      <Hint icon="koz">
        {canAll ? (
          <>
            {t('mine.preview')} · <b>{e.name}</b>. {t('mine.previewText')}
          </>
        ) : (
          // Oddiy xodim: bu UNING oyligi emas — namuna xodimniki (backend kelguncha).
          <>{t('mine.demoOther', { name: e.name })}</>
        )}
      </Hint>
      <div className="pr-my">
        <div className="pr-my__col">
          <div className="pr-card pr-hero">
            <div className="pr-hero__top">
              <div>
                <div className="pr-hero__name">
                  <Ico name="pul" />
                  {t('mine.income', { month })}
                </div>
                <div className="pr-hero__value">{usd(total)}</div>
                <div className="pr-hero__som">{t('som', { v: num(toSom(total, rate)) })}</div>
              </div>
              <div className="pr-hero__side">
                <Badge variant="outline">{closed ? t('state.closed') : t('mine.estimate')}</Badge>
                <div className="pr-fl__hint pr-mt-2">{t('mine.rate', { rate: num(rate) })}</div>
              </div>
            </div>
            {bars.map((b) => (
              <div key={b.key} className="pr-part">
                <div className="pr-part__head">
                  <span className="pr-part__name">
                    <i className="pr-part__dot" style={{ '--r': b.color } as CSSProperties} />
                    {b.label}
                  </span>
                  <span className={`pr-num${b.neg ? ' pr-neg' : ''}`}>{b.value}</span>
                </div>
                <div className="pr-progress" role="presentation">
                  <span style={{ '--v': pct(b.v), '--r': b.color } as CSSProperties} />
                </div>
                <div className="pr-fl__hint">{b.hint}</div>
              </div>
            ))}
            <div className="pr-hero__sum">
              <span>{t('mine.sumLabel')}</span>
              <span className="pr-num">
                <b>{usd(oklad)}</b> + <b>{usd(c.salesUsd + profit)}</b> − <b>{usd(deductions)}</b> ={' '}
                <b>{usd(total)}</b>
              </span>
            </div>
          </div>

          <div className="pr-card">
            <div className="pr-card__head">
              <div>
                <h3 className="pr-card__title">{t('mine.daily')}</h3>
                <p className="pr-card__hint">
                  {t('mine.dailyHint', {
                    to: lastDay,
                    mon: t(`months.${mon}`).toLowerCase(),
                    count: c.salesOrders,
                    sum: usd(c.salesUsd),
                  })}
                </p>
              </div>
            </div>
            <div className="pr-card__body">
              <ol className="pr-bars" aria-label={t('mine.daily')}>
                {data.me.daily.map((d, i) => {
                  const h = d.off ? 0 : d.usd === 0 ? 2 : (d.usd / max) * 100;
                  const tip = `${dayLabel(t, data.month, d.day).replace(/,.*/, '')} · ${
                    d.off
                      ? t('att.tip.off')
                      : d.orders
                        ? `${t('mine.orders', { count: d.orders })} · ${usd(d.usd)}`
                        : t('mine.noOrders')
                  }`;
                  const last = i === data.me.daily.length - 1;
                  return (
                    <li key={d.day} className="pr-bar" title={tip}>
                      <span
                        className="pr-bar__col"
                        data-active={last || undefined}
                        style={{ '--h': `${h}%` } as CSSProperties}
                      >
                        {d.usd === max && (
                          <span className="pr-bar__value">{Math.round(d.usd)}</span>
                        )}
                      </span>
                      <span className="pr-bar__label" data-active={last || undefined}>
                        {d.day}
                      </span>
                      <span className="pr-sr">{tip}</span>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>

          <div className="pr-card">
            <div className="pr-card__head">
              <h3 className="pr-card__title">{t('closed.title')}</h3>
            </div>
            <table className="pr-table pr-table--dense">
              <caption className="pr-sr">{t('closed.title')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('closed.month')}</th>
                  <th scope="col" className="pr-num">
                    {t('closed.usd')}
                  </th>
                  <th scope="col" className="pr-num">
                    {t('closed.som')}
                  </th>
                  <th scope="col" className="pr-num">
                    {t('closed.rate')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.me.closed.map((m) => (
                  <tr key={m.month}>
                    <td>
                      <b>{monthName(t, m.month)}</b>
                    </td>
                    <td className="pr-num">{usd(m.usd)}</td>
                    <td className="pr-num">{num(m.som)}</td>
                    <td className="pr-num">{num(m.rate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="pr-my__col">
          <div className="pr-card">
            <div className="pr-card__head">
              <div>
                <h3 className="pr-card__title">{t('mine.finesTitle')}</h3>
                <p className="pr-card__hint">
                  {t('mine.finesHint', { sum: minusUsd(deductions) })}
                </p>
              </div>
            </div>
            <ul className="pr-fines">
              {fineRows.map((f, i) => (
                <li key={i} className="pr-fines__row">
                  <span className="pr-fines__icon" data-tone={f.tone}>
                    <Ico name={f.icon} />
                  </span>
                  <div className="pr-fines__text">
                    <div className="pr-fines__title">{f.title}</div>
                    <div className="pr-fl__hint">{f.text}</div>
                  </div>
                  <b className="pr-neg pr-num">{minusUsd(f.usd)}</b>
                </li>
              ))}
            </ul>
          </div>

          <div className="pr-card">
            <div className="pr-card__head">
              <div>
                <h3 className="pr-card__title">{t('mine.calendar', { month })}</h3>
                <p className="pr-card__hint">
                  {t('mine.calendarHint', { from: data.workStart, to: data.workEnd, norm: 540 })}
                </p>
              </div>
            </div>
            <div className="pr-cal" role="grid" aria-label={t('mine.calendar', { month })}>
              <div className="pr-cal__row" role="row">
                {[1, 2, 3, 4, 5, 6, 0].map((wd) => (
                  <div key={wd} className="pr-cal__h" role="columnheader">
                    {t(`weekdays.${wd}`)}
                  </div>
                ))}
              </div>
              <CalendarGrid
                lead={lead}
                days={days}
                att={att.days}
                today={data.today}
                label={(d) => dayLabel(t, data.month, d).replace(/,.*/, '')}
              />
            </div>
            <div className="pr-cal__sum">
              <div>
                {t('mine.workedDays')}
                <b>{att.workedDays}</b>
              </div>
              <div>
                {t('mine.workedTime')}
                <b>{t('mine.hours', { v: hm(att.workedMin) })}</b>
              </div>
              <div>
                {t('mine.lateness')}
                <b>{t('mine.latenessValue', { m: att.lateMin, count: att.lateDays })}</b>
              </div>
              <div>
                {t('mine.underTime')}
                <b>{duration(t, att.underMin)}</b>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function CalendarGrid({
  lead,
  days,
  att,
  today,
  label,
}: {
  lead: number;
  days: number;
  att: AttendanceDay[];
  today: number;
  label: (d: number) => string;
}) {
  const { t } = useTranslation('payroll');
  const cells: (number | null)[] = [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length: days }, (_, i) => i + 1),
  ];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
  return (
    <>
      {weeks.map((week, w) => (
        <div key={w} className="pr-cal__row" role="row">
          {week.map((d, i) => {
            if (d === null)
              return (
                <div key={`e${i}`} className="pr-cal__cell" data-kind="empty" role="gridcell" />
              );
            const a = att[d - 1] ?? { mark: 'bosh' as const };
            const kind = d === today ? 'today' : a.mark === 'bosh' ? 'future' : a.mark;
            const sub =
              a.mark === 'dam'
                ? t('mine.off')
                : a.in
                  ? d === today && a.now
                    ? `${a.in} …`
                    : a.in
                  : '';
            const tip =
              a.mark === 'bosh'
                ? undefined
                : [
                    label(d),
                    d === today ? t('mine.today') : null,
                    a.mark === 'dam'
                      ? t('att.tip.off')
                      : a.out
                        ? `${a.in}–${a.out}`
                        : a.in
                          ? t('att.tip.in', { in: a.in })
                          : null,
                    a.late ? t('att.tip.late', { m: a.late }) : null,
                    a.worked ? duration(t, a.worked) : null,
                    a.under ? t('att.tip.under', { m: a.under }) : null,
                    a.now ? t('att.tip.now') : null,
                  ]
                    .filter(Boolean)
                    .join(' · ');
            return (
              <div key={d} className="pr-cal__cell" data-kind={kind} role="gridcell" title={tip}>
                <b>{d}</b>
                <span>{sub}</span>
              </div>
            );
          })}
        </div>
      ))}
    </>
  );
}
