import { settingDefault, type AnalyticsResponse } from '@azauto/shared';
import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { formatMoney, formatNumber } from '@/lib/format';
import { EmptyState, Section, StatCard, Table, type TableColumn } from '@/ui';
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

/** 4 asosiy ko'rsatkich (7.3.3, manba 8.2). */
export function Kpis({ report }: { report: Report }) {
  const n = useNames();
  const { kpi } = report;
  return (
    <div className="an-kpis">
      <StatCard
        label={n.t('kpi.deals')}
        value={n.num(kpi.deals)}
        footer={kpi.spam > 0 ? n.t('kpi.spam', { n: n.num(kpi.spam) }) : undefined}
      />
      <StatCard label={n.t('kpi.won')} value={n.num(kpi.won)} />
      <StatCard label={n.t('kpi.conversion')} value={n.pct(kpi.conversionPct)} />
      <StatCard
        label={n.t('kpi.sales')}
        value={n.money(kpi.salesUzs)}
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
  return (
    <Section title={n.t('advice.title')} titleId="an-advice">
      {report.advice.length === 0 ? (
        <EmptyState title={n.t('advice.empty')} />
      ) : (
        <ul className="an-advice">
          {report.advice.map((a, i) => (
            <li key={`${a.code}-${i}`} data-severity={a.severity}>
              {text(a)}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** Ulush chizig'i (bezak; qiymat yonida matn bilan). */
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
  return (
    <Section title={n.t('funnel.title')} titleId="an-funnel">
      <ul className="an-rows">
        {report.funnel.map((f) => (
          <li key={f.key} className="an-row">
            <span className="an-row__name">{funnelName(f, n.locale, n.t)}</span>
            <Bar value={f.sharePct ?? 0} />
            <span className="an-row__value">
              {n.num(f.count)} · {n.pct(f.sharePct)}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** «Mijozlar qayerdan keldi» (7.3.5): chiziq — murojaatlar, ichida sotilgan qism. */
export function Sources({ report }: { report: Report }) {
  const n = useNames();
  const max = Math.max(1, ...report.sources.map((s) => s.deals));
  return (
    <Section title={n.t('sources.title')} titleId="an-sources">
      {report.sources.length === 0 ? (
        <EmptyState title={n.t('sources.empty')} />
      ) : (
        <ul className="an-rows">
          {report.sources.map((s) => (
            <li key={`${s.isGroup ? 'g' : 'r'}:${s.key}`} className="an-row an-row--source">
              <span className="an-row__name">{n.source(s)}</span>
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
          ))}
        </ul>
      )}
    </Section>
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
    { key: 'deals', header: n.t('staff.deals'), cell: (e) => n.num(e.deals) },
    { key: 'won', header: n.t('staff.won'), cell: (e) => n.num(e.won) },
    { key: 'conv', header: n.t('staff.conversion'), cell: (e) => n.pct(e.conversionPct) },
    {
      key: 'fr',
      header: n.t('staff.firstResponse'),
      cell: (e): ReactNode =>
        e.firstResponse ? (
          <span className="an-grade" data-grade={e.firstResponse.grade}>
            {formatDuration(e.firstResponse.medianSec, n.t)}
          </span>
        ) : (
          '—'
        ),
    },
    { key: 'sum', header: n.t('staff.sales'), cell: (e) => n.money(e.salesUzs) },
  ];
  return (
    <Section title={n.t('staff.title')} titleId="an-staff" flush>
      <Table
        columns={columns}
        rows={report.employees}
        rowKey={(e) => `${e.kind}:${e.userId ?? ''}`}
        aria-label={n.t('staff.title')}
        empty={n.t('staff.empty')}
      />
    </Section>
  );
}

/** To'lov usullari (7.3.7): farq — donada chegirma, optomda nasiya. */
export function Payments({ report }: { report: Report }) {
  const n = useNames();
  const p = report.payments;
  return (
    <Section
      title={n.t('payments.title')}
      titleId="an-payments"
      footer={
        <div className="an-pay-foot">
          <span>
            {n.t(`payments.shortfall.${p.shortfallKind}`)}: <b>{n.money(p.shortfallUzs)}</b>
          </span>
          <span>
            {n.t('payments.rate')}: <b>{formatNumber(p.usdRate, n.locale)}</b>
          </span>
        </div>
      }
    >
      {p.items.length === 0 ? (
        <EmptyState title={n.t('payments.empty')} />
      ) : (
        <ul className="an-list">
          {p.items.map((i) => (
            <li key={`${i.methodCode}|${i.firmName ?? ''}`}>
              <span>
                {i.firmName ? `${n.method(i.methodCode)} (${i.firmName})` : n.method(i.methodCode)}
              </span>
              <b>{n.money(i.amountUzs)}</b>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** «Nega olmadi» (7.3.8). */
export function LostReasons({ report }: { report: Report }) {
  const n = useNames();
  return (
    <Section title={n.t('lost.title')} titleId="an-lost">
      {report.lostReasons.length === 0 ? (
        <EmptyState title={n.t('lost.empty')} />
      ) : (
        <ul className="an-rows">
          {report.lostReasons.map((r) => (
            <li key={r.code || '-'} className="an-row">
              <span className="an-row__name">{n.reason(r.code)}</span>
              <Bar value={r.sharePct ?? 0} />
              <span className="an-row__value">
                {n.num(r.count)} · {n.pct(r.sharePct)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
