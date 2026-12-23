import type { PayrollListItem } from '@azauto/shared';
import { useTranslation } from 'react-i18next';
import { useSegment } from '@/app/segmentStore';
import { Badge, EmptyState, ErrorState, Refreshing, SkeletonTable, Table } from '@/ui';
import { useStaffFormat } from '../format';
import { usePayrollList } from '../queries';
import { ClosuresSection } from './ClosuresSection';
import { PayCard } from './PayCard';
import { Person } from './parts';

/**
 * «Oylik» (manba 05 § 3.2, tz/07 5.18 `GET /payroll`): «Xodimlar bo'yicha · oy» jadvali — Xodim ·
 * Oklad · Sotuvdan · Foydadan · Kam ishlangan · Jarimalar · Jami ($ va so'm) · holat. Qator bosilsa
 * pastda shu xodimning hisob-kitob kartasi va «Yopilgan oylar».
 */
export function PayrollTab({
  month,
  selected,
  onSelect,
}: {
  month: string;
  selected: string | null;
  onSelect: (userId: string) => void;
}) {
  const { t } = useTranslation('payroll');
  const f = useStaffFormat();
  const segment = useSegment();
  const list = usePayrollList(month);

  if (list.isPending) return <SkeletonTable rows={5} columns={8} label={t('loading')} />;
  if (list.isError) return <ErrorState onRetry={() => void list.refetch()} />;
  const items = list.data.items;
  if (!items.length)
    return (
      <EmptyState
        title={t(segment === 'WHOLESALE' ? 'staff:team.emptyWholesale' : 'staff:team.empty')}
      />
    );
  const current = items.find((i) => i.userId === selected) ?? null;
  const money = (v: string | null, minus = false) =>
    v === null ? <span className="st-muted">—</span> : f.usd(v, { minus });
  const neg = (v: string | null) =>
    v !== null && Number(v) !== 0 ? <span className="st-neg">{money(v, true)}</span> : money(v);

  return (
    <div className="st-stack">
      <Refreshing busy={list.isPlaceholderData}>
        <Table<PayrollListItem>
          aria-label={t('list.title', { month: f.month(month) })}
          rows={items}
          rowKey={(r) => r.userId}
          density="compact"
          mobile="cards"
          onRowClick={(r) => onSelect(r.userId)}
          columns={[
            {
              key: 'name',
              header: t('list.employee'),
              primary: true,
              cell: (r) => (
                <span className="st-row-person" aria-current={r.userId === selected || undefined}>
                  <Person name={r.name} role={r.role} />
                </span>
              ),
            },
            {
              key: 'salary',
              header: t('list.salary'),
              align: 'end',
              hideOnMobile: true,
              cell: (r) => money(r.salaryUsd),
            },
            {
              key: 'sales',
              header: t('list.sales'),
              align: 'end',
              hideOnMobile: true,
              cell: (r) => money(r.salesShareUsd),
            },
            {
              key: 'profit',
              header: t('list.profit'),
              align: 'end',
              hideOnMobile: true,
              cell: (r) => money(r.profitShareUsd),
            },
            {
              key: 'under',
              header: t('list.undertime'),
              align: 'end',
              hideOnMobile: true,
              cell: (r) => neg(r.undertimeUsd),
            },
            {
              key: 'fines',
              header: t('list.fines'),
              align: 'end',
              hideOnMobile: true,
              cell: (r) => neg(r.finesUsd),
            },
            {
              key: 'total',
              header: t('list.total'),
              align: 'end',
              cell: (r) => (
                <span className="st-total">
                  <b className={r.isNegative ? 'st-neg' : undefined}>{f.usd(r.totalUsd)}</b>
                  <span className="st-muted">{f.som(r.totalUzs)}</span>
                </span>
              ),
            },
            {
              key: 'state',
              header: t('list.state'),
              cell: (r) =>
                r.state === 'CLOSED' ? (
                  <Badge tone="success">{t('state.closed')}</Badge>
                ) : (
                  <Badge>{t('state.live')}</Badge>
                ),
            },
          ]}
        />
      </Refreshing>
      {current && (
        <>
          <PayCard key={current.userId} userId={current.userId} name={current.name} month={month} />
          <ClosuresSection userId={current.userId} />
        </>
      )}
    </div>
  );
}
