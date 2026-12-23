import { settingDefault, type AnalyticsResponse } from '@azauto/shared';
import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { formatMoney, formatNumber } from '@/lib/format';
import { StatCard, Table, type TableColumn } from '@/ui';
import { formatDuration, formatPct, funnelName, sourceName } from '../format';

type Report = AnalyticsResponse;
type Employee = Report['employees'][number];

/** Joriy til va ochiq sozlamalardagi nomlar (manba, sabab, to'lov usuli) — bir joyda. */
function useNames() {
  const { t, i18n } = useTranslation('analytics');
  const settings = usePublicSettingsQuery().data;
  const locale = i18n.language;
  return useMemo(() => {
    const sources = settings?.['clients.sources'] ?? settingDefault('clients.sources');
    const reasons = settings?.['deals.lostReasons'] ?? settingDefault('deals.lostReasons');
    const methods = settings?.['orders.paymentMethods'] ?? settingDefault('orders.paymentMethods');
    return {
      t,
      locale,
      money: (v: string) => formatMoney(v, { locale, currency: 'UZS' }),
      num: (v: number) => formatNumber(v, locale),
      pct: (v: number | null | undefined) => formatPct(v, locale),
      source: (s: Report['sources'][number]) => sourceName(s, { locale, sources, t }),
      reason: (code: string) => {
        if (!code) return t('lost.noReason');
        const r = reasons.find((x) => x.code === code);
        return r ? (locale === 'ru' ? r.nameRu || r.nameUz : r.nameUz) : code;
      },
      method: (code: string) => methods.find((m) => m.code === code)?.name ?? code,
    };
  }, [t, locale, settings]);
}

/** Ramkasiz bo'lim: sarlavha (13/600, bitta-ikki so'z) + mazmun; `aside` — sarlavha o'ngida. */
function Block({
  id,
  title,
  aside,
  wide,
  children,
}: {
  id: string;
  title: ReactNode;
  aside?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="an-block" data-wide={wide ? '' : undefined} aria-labelledby={id}>
      <header className="an-block__head">
        <h2 id={id}>{title}</h2>
        {aside}
      </header>
      {children}
    </section>
  );
}

/** «so'm» birligini qiymatdan ajratadi (KPI: raqam katta, birlik xira). */
function splitUnit(s: string): { value: string; unit?: string } {
  const i = s.lastIndexOf('\u00a0');
  return i > 0 ? { value: s.slice(0, i), unit: s.slice(i + 1) } : { value: s };
}

/** 4 asosiy ko'rsatkich (7.3.3, manba 8.2). */
export function Kpis({ report }: { report: Report }) {
  const n = useNames();
  const { kpi } = report;
  const sales = splitUnit(n.money(kpi.salesUzs));
  return (
    <div className="an-kpis" role="group" aria-label={n.t('kpi.label')}>
      <StatCard
        label={n.t('kpi.deals')}
        value={n.num(kpi.deals)}
        footer={kpi.spam > 0 ? n.t('kpi.spam', { n: n.num(kpi.spam) }) : undefined}
      />
      <StatCard label={n.t('kpi.won')} value={n.num(kpi.won)} />
      <StatCard label={n.t('kpi.conversion')} value={n.pct(kpi.conversionPct)} />
      <StatCard
        label={n.t('kpi.sales')}
        value={sales.value}
        {...(sales.unit ? { unit: sales.unit } : {})}
        footer={n.t('kpi.ordersAvg', {
          orders: n.num(kpi.orders),
          avg: kpi.avgCheckUzs ? n.money(kpi.avgCheckUzs) : '—',
        })}
      />
    </div>
  );
}

/** «Xulosa va maslahat» (7.3.9): matn kod va `params` dan, nomlar shu javobning o'zidan. */
export function Advice({ report }: { report: Report }) {
  const n = useNames();
  const funnel = report.funnel;
  const text = (a: Report['advice'][number]): string => {
    const p = a.params;
    switch (a.code) {
      case 'SOURCE_COMPARE': {
        const best = p.best as { key: string; pct: number | null };
        const worst = p.worst as { key: string; deals: number; pct: number | null };
        const name = (key: string) => {
          const row = report.sources.find((s) => s.key === key);
          return row ? n.source(row) : key;
        };
        return n.t('advice.SOURCE_COMPARE', {
          best: name(best.key),
          bestPct: n.pct(best.pct),
          worst: name(worst.key),
          worstDeals: n.num(worst.deals),
          worstPct: n.pct(worst.pct),
        });
      }
      case 'FOLLOW_UP_HEAVY': {
        const stage = funnel.find((f) => f.stageId === p.stageId);
        return n.t('advice.FOLLOW_UP_HEAVY', {
          count: n.num(Number(p.count)),
          pct: n.pct(Number(p.sharePct)),
          stage: stage ? funnelName(stage, n.locale, n.t) : '',
        });
      }
      case 'UNSORTED_WAITING':
        return n.t('advice.UNSORTED_WAITING', { count: n.num(Number(p.count)) });
      case 'LOST_TOP_REASON':
        return n.t(`advice.LOST_TOP_REASON.${String(p.kind)}`, {
          reason: n.reason(typeof p.code === 'string' ? p.code : ''),
          pct: n.pct(p.pct as number | null),
          defaultValue: n.t('advice.LOST_TOP_REASON.GENERIC', {
            reason: n.reason(typeof p.code === 'string' ? p.code : ''),
            pct: n.pct(p.pct as number | null),
          }),
        });
      case 'SLOW_FIRST_RESPONSE': {
        const users = (p.users as Array<{ userId: string; medianMin: number }>).map((u) => {
          const name = report.employees.find((e) => e.userId === u.userId)?.name ?? '—';
          return n.t('advice.slowUser', { name, min: formatNumber(u.medianMin, n.locale) });
        });
        return n.t('advice.SLOW_FIRST_RESPONSE', {
          users: users.join(', '),
          target: n.num(Number(p.targetMin)),
        });
      }
      default:
        return a.code;
    }
  };
  if (report.advice.length === 0) return null;
  return (
    <Block id="an-advice" title={n.t('advice.title')} wide>
      <ul className="an-advice">
        {report.advice.map((a, i) => (
          <li key={`${a.code}-${i}`} data-severity={a.severity}>
            {text(a)}
          </li>
        ))}
      </ul>
    </Block>
  );
}

/** Ulush chizig'i (bezak; qiymat yonida matn bilan): bitta urg'u rangi, `part` — ichidagi to'q qism. */
function Bar({ value, part }: { value: number; part?: number }) {
  return (
    <span className="an-bar" aria-hidden="true">
      <span className="an-bar__fill" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
      {part !== undefined && (
        <span className="an-bar__part" style={{ width: `${Math.min(100, Math.max(0, part))}%` }} />
      )}
    </span>
  );
}

/** Voronka — «hozir qaysi bosqichda» (7.3.4). */
export function Funnel({ report }: { report: Report }) {
  const n = useNames();
  if (!report.funnel.some((f) => f.count > 0)) return null;
  return (
    <Block id="an-funnel" title={n.t('funnel.title')}>
      <ul className="an-rows">
        {report.funnel.map((f) => {
          const name = funnelName(f, n.locale, n.t);
          return (
            <li key={f.key} className="an-row" data-zero={f.count === 0 ? '' : undefined}>
              <span className="an-row__name" title={name}>
                {name}
              </span>
              <Bar value={f.sharePct ?? 0} />
              <span className="an-row__value">
                {n.num(f.count)} <span className="an-row__pct">{n.pct(f.sharePct)}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </Block>
  );
}

/** «Mijozlar qayerdan keldi» (7.3.5): chiziq — murojaatlar, ichida sotilgan qism. */
export function Sources({ report }: { report: Report }) {
  const n = useNames();
  if (report.sources.length === 0) return null;
  const max = Math.max(1, ...report.sources.map((s) => s.deals));
  return (
    <Block id="an-sources" title={n.t('sources.title')}>
      <ul className="an-rows">
        {report.sources.map((s) => {
          const name = n.source(s);
          return (
            <li key={`${s.isGroup ? 'g' : 'r'}:${s.key}`} className="an-row an-row--source">
              <span className="an-row__name" title={name}>
                {name}
              </span>
              <Bar value={(s.deals / max) * 100} part={(s.won / max) * 100} />
              <span className="an-row__value">{n.num(s.deals)}</span>
              <span className="an-row__note">
                {n.t('sources.note', {
                  won: n.num(s.won),
                  pct: n.pct(s.conversionPct),
                  sum: n.money(s.salesUzs),
                })}
              </span>
            </li>
          );
        })}
      </ul>
    </Block>
  );
}

/** Xodimlar jadvali (7.3.6). */
export function Employees({ report }: { report: Report }) {
  const n = useNames();
  const name = (e: Employee) =>
    e.kind === 'NO_OWNER'
      ? n.t('staff.noOwner')
      : e.kind === 'NO_SELLER'
        ? n.t('staff.noSeller')
        : (e.name ?? '—');
  const columns: TableColumn<Employee>[] = [
    { key: 'name', header: n.t('staff.name'), cell: name },
    { key: 'deals', header: n.t('staff.deals'), align: 'end', cell: (e) => n.num(e.deals) },
    { key: 'won', header: n.t('staff.won'), align: 'end', cell: (e) => n.num(e.won) },
    {
      key: 'conv',
      header: n.t('staff.conversion'),
      align: 'end',
      cell: (e) => n.pct(e.conversionPct),
    },
    {
      key: 'fr',
      header: n.t('staff.firstResponse'),
      align: 'end',
      cell: (e): ReactNode =>
        e.firstResponse ? (
          <span className="an-grade" data-grade={e.firstResponse.grade}>
            {formatDuration(e.firstResponse.medianSec, n.t)}
          </span>
        ) : (
          '—'
        ),
    },
    {
      key: 'sum',
      header: n.t('staff.sales'),
      align: 'end',
      cell: (e) => (Number(e.salesUzs) > 0 ? n.money(e.salesUzs) : '—'),
    },
  ];
  if (report.employees.length === 0) return null;
  return (
    <Block id="an-staff" title={n.t('staff.title')} wide>
      <Table
        columns={columns}
        rows={report.employees}
        rowKey={(e) => `${e.kind}:${e.userId ?? ''}`}
        aria-label={n.t('staff.title')}
        density="compact"
      />
    </Block>
  );
}

/** To'lov usullari (7.3.7): farq — donada chegirma, optomda nasiya. */
export function Payments({ report }: { report: Report }) {
  const n = useNames();
  const p = report.payments;
  if (p.items.length === 0 && Number(p.shortfallUzs) === 0) return null;
  return (
    <Block
      id="an-payments"
      title={n.t('payments.title')}
      aside={
        <span className="an-block__aside" title={n.t('payments.rate')}>
          {n.t('payments.rateShort', { rate: formatNumber(p.usdRate, n.locale) })}
        </span>
      }
    >
      <ul className="an-list">
        {p.items.map((i) => (
          <li key={`${i.methodCode}|${i.firmName ?? ''}`}>
            <span>
              {i.firmName ? `${n.method(i.methodCode)} (${i.firmName})` : n.method(i.methodCode)}
            </span>
            <b>{n.money(i.amountUzs)}</b>
          </li>
        ))}
        <li className="an-list__total">
          <span>{n.t(`payments.shortfall.${p.shortfallKind}`)}:</span>
          <b>{n.money(p.shortfallUzs)}</b>
        </li>
      </ul>
    </Block>
  );
}

/** «Nega olmadi» (7.3.8). */
export function LostReasons({ report }: { report: Report }) {
  const n = useNames();
  if (report.lostReasons.length === 0) return null;
  return (
    <Block id="an-lost" title={n.t('lost.title')}>
      <ul className="an-rows">
        {report.lostReasons.map((r) => {
          const name = n.reason(r.code);
          return (
            <li key={r.code || '-'} className="an-row">
              <span className="an-row__name" title={name}>
                {name}
              </span>
              <Bar value={r.sharePct ?? 0} />
              <span className="an-row__value">
                {n.num(r.count)} <span className="an-row__pct">{n.pct(r.sharePct)}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </Block>
  );
}
