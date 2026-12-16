import { useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import {
  Badge,
  Button,
  ErrorState,
  Input,
  PageHeader,
  Reveal,
  Select,
  Skeleton,
  SkeletonGroup,
  toast,
} from '@/ui';
import { FindReceiptDialog } from '../components/FindReceiptDialog';
import { ReceiptDetail } from '../components/ReceiptDetail';
import { StatusBadge } from '../components/StatusBadge';
import {
  IconClock,
  IconFilter,
  IconInfo,
  IconMoney,
  IconPayment,
  IconReceipt,
  IconSearch,
  IconWarning,
  ReceiptThumb,
} from '../icons';
import {
  computeStats,
  filterReceipts,
  formatSum,
  inDateRange,
  isDateInvalid,
  linkStatus,
  STATUSES,
  statusCounts,
  type PaymentFilters,
} from '../logic';
import { usePaymentsDemo, useReceiptUpdate } from '../queries';
import type { PaymentReceipt, PaymentSource, PaymentsDemo, PaymentStatus } from '../types';
import '../payments.css';

export default function PaymentsPage() {
  const { t } = useTranslation('payments');
  const query = usePaymentsDemo();
  if (query.isPending) return <PaymentsSkeleton label={t('common:loading')} />;
  if (query.isError) return <ErrorState onRetry={() => void query.refetch()} />;
  return <PaymentsView demo={query.data} />;
}

/**
 * Ma'lumot kelguncha: sarlavha darhol (matni tayyor), qolgani haqiqiy bloklar klasslari va
 * balandliklari bilan — almashganda siljish yo'q.
 */
function PaymentsSkeleton({ label }: { label: string }) {
  const { t } = useTranslation('payments');
  const gap = { marginBottom: 16 };
  return (
    <div className="pay-page">
      <PageHeader icon={<IconPayment />} title={t('title')} description={t('description')} />
      <SkeletonGroup label={label} gap={0} style={{ display: 'block' }}>
        <div className="pay-stats">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} shape="block" height={122} />
          ))}
        </div>
        <Skeleton shape="block" height={58} style={gap} />
        <Skeleton shape="block" height={103} style={gap} />
        <div className="pay-main">
          <Skeleton shape="block" height={620} />
          <Skeleton shape="block" height={620} />
        </div>
      </SkeletonGroup>
    </div>
  );
}

function PaymentsView({ demo }: { demo: PaymentsDemo }) {
  const { t } = useTranslation('payments');
  // Cheklar — Query keshida: amallar sahifadan chiqib-qaytganda yo'qolmaydi (F-06).
  const rows = demo.receipts;
  const updateReceipt = useReceiptUpdate();
  const [filters, setFilters] = useState<PaymentFilters>({
    status: '',
    source: '',
    q: '',
    from: demo.dateFrom,
    to: demo.dateTo,
  });
  const [selectedId, setSelectedId] = useState<string | null>(demo.initialSelectedId);
  const [findOpen, setFindOpen] = useState(false);

  const visible = useMemo(
    () => filterReceipts(rows, filters, demo.month),
    [rows, filters, demo.month],
  );
  const fromInvalid = isDateInvalid(filters.from);
  const toInvalid = isDateInvalid(filters.to);
  const counts = statusCounts(rows);
  const stats = computeStats(rows, demo.today);
  // Tanlangan chek filtrdan chiqib ketsa — birinchi ko'rinadigani (maket xatti-harakati).
  const selected = visible.find((r) => r.id === selectedId) ?? visible[0] ?? null;

  const set = (patch: Partial<PaymentFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const update = (id: string, patch: Partial<PaymentReceipt>) =>
    updateReceipt(id, (r) => ({ ...r, ...patch }));
  const confirm = (r: PaymentReceipt) => {
    update(r.id, { status: 'confirmed' });
    toast.success(t('toast.confirmed'));
  };
  const unconfirm = (r: PaymentReceipt) => {
    update(r.id, { status: 'pending' });
    toast.info(t('toast.unconfirmed'));
  };
  const link = (r: PaymentReceipt, order: string) => {
    update(r.id, { order, status: linkStatus(r, order) });
    toast.success(order ? t('toast.linked', { order }) : t('toast.unlinked'));
  };
  const showClient = (name: string) => set({ q: name, status: '' });
  const onRowKey = (e: KeyboardEvent, id: string) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setSelectedId(id);
    }
  };

  const sources: { value: PaymentSource; label: string }[] = [
    { value: 'chat', label: t('source.chat') },
    { value: 'payme', label: 'Payme' },
    { value: 'click', label: 'Click' },
  ];
  const chips: (PaymentStatus | '')[] = ['', ...STATUSES];

  return (
    <div className="pay-page">
      <PageHeader
        icon={<IconPayment />}
        title={t('title')}
        description={t('description')}
        actions={
          <>
            <Badge variant="outline">{t('demoBadge')}</Badge>
            <Button onClick={() => setFindOpen(true)}>
              <IconSearch />
              {t('findReceipt')}
            </Button>
          </>
        }
      />

      <Reveal>
        <div className="pay-stats">
          <Stat
            icon={<IconReceipt />}
            name={t('stats.today')}
            value={String(stats.today)}
            unit={t('pcs')}
          >
            {t('stats.yesterday', { count: stats.yesterday })}
          </Stat>
          <Stat
            icon={<IconMoney />}
            name={t('stats.total')}
            value={formatSum(stats.total)}
            unit={t('currency')}
          >
            {t('stats.totalConfirmed', { sum: formatSum(stats.totalConfirmed) })}
          </Stat>
          <Stat
            icon={<IconClock />}
            name={t('stats.pending')}
            value={String(stats.pending)}
            unit={t('pcs')}
          >
            {t('stats.pendingSum', { sum: formatSum(stats.pendingSum) })}
          </Stat>
          <Stat
            icon={<IconWarning />}
            name={t('stats.unlinked')}
            value={String(stats.unlinked)}
            unit={t('pcs')}
          >
            {t('stats.unlinkedHint')}
          </Stat>
        </div>

        <div className="pay-help">
          <IconInfo />
          <span>
            <b>{t('help.title')}</b> {t('help.text')}
          </span>
        </div>

        <div className="pay-filters" role="search">
          <span className="pay-filters__label">
            <IconFilter />
            {t('filter.label')}
          </span>
          <label className="pay-search">
            <IconSearch />
            <Input
              type="search"
              value={filters.q}
              placeholder={t('filter.search')}
              aria-label={t('filter.search')}
              onChange={(e) => set({ q: e.target.value })}
            />
          </label>
          <div className="pay-dates">
            <Input
              value={filters.from}
              placeholder={t('filter.datePlaceholder')}
              aria-label={t('filter.dateFrom')}
              aria-invalid={fromInvalid || undefined}
              aria-describedby={fromInvalid || toInvalid ? 'pay-date-error' : undefined}
              onChange={(e) => set({ from: e.target.value })}
            />
            <span aria-hidden="true">—</span>
            <Input
              value={filters.to}
              placeholder={t('filter.datePlaceholder')}
              aria-label={t('filter.dateTo')}
              aria-invalid={toInvalid || undefined}
              aria-describedby={fromInvalid || toInvalid ? 'pay-date-error' : undefined}
              onChange={(e) => set({ to: e.target.value })}
            />
            {(fromInvalid || toInvalid) && (
              <span id="pay-date-error" className="ui-field-error pay-dates__error" role="alert">
                {t('filter.dateInvalid')}
              </span>
            )}
          </div>
          <Select
            className="pay-source"
            aria-label={t('filter.source')}
            value={filters.source}
            placeholder={t('filter.allSources')}
            options={sources}
            onChange={(e) => set({ source: e.target.value as PaymentSource | '' })}
          />
          <div className="pay-status-row">
            <span id="pay-status-label">{t('filter.statusLabel')}</span>
            <div className="pay-chips" role="group" aria-labelledby="pay-status-label">
              {chips.map((s) => (
                <button
                  key={s || 'all'}
                  type="button"
                  className="pay-chip"
                  aria-pressed={filters.status === s}
                  onClick={() => set({ status: s })}
                >
                  {s ? t(`status.${s}`) : t('filter.all')}{' '}
                  <span className="pay-chip__count">{counts[s]}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="pay-main">
          <section className="pay-section" aria-labelledby="pay-list-title">
            <div className="pay-section__head">
              <span className="pay-section__icon" aria-hidden="true">
                <IconReceipt />
              </span>
              <div className="pay-section__name">
                <h3 id="pay-list-title">
                  {t('list.title')} <Badge>{visible.length}</Badge>
                </h3>
                <div className="pay-section__hint">{t('list.hint')}</div>
              </div>
            </div>
            <div className="pay-table-wrap">
              <table className="ui-table pay-table">
                <thead>
                  <tr>
                    <th scope="col">{t('list.colReceipt')}</th>
                    <th scope="col">{t('list.colAmount')}</th>
                    <th scope="col" className="pay-wide">
                      {t('list.colPayer')}
                    </th>
                    <th scope="col">{t('list.colClient')}</th>
                    <th scope="col">{t('list.colStatus')}</th>
                    <th scope="col">
                      <span className="ui-visually-hidden">{t('list.colActions')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visible.length === 0 && (
                    <tr className="pay-empty-row">
                      <td colSpan={6}>
                        <div className="pay-empty pay-empty--sm" role="status">
                          <div className="pay-empty__icon" aria-hidden="true">
                            <IconReceipt />
                          </div>
                          <h3>{t('list.emptyTitle')}</h3>
                          <p>{t('list.emptyText')}</p>
                        </div>
                      </td>
                    </tr>
                  )}
                  {visible.map((r) => (
                    <tr
                      key={r.id}
                      className="pay-row"
                      data-selected={selected?.id === r.id || undefined}
                      aria-current={selected?.id === r.id || undefined}
                      tabIndex={0}
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest('button, a, select')) return;
                        setSelectedId(r.id);
                      }}
                      onKeyDown={(e) => onRowKey(e, r.id)}
                    >
                      <td>
                        <span className="pay-thumb">
                          <ReceiptThumb />
                        </span>
                      </td>
                      <td className="pay-sum">
                        <b className="ui-num">{formatSum(r.amount)}</b>{' '}
                        <small>{t('currency')}</small>
                        <div className="pay-small pay-muted">
                          {r.service} ·{' '}
                          {r.source === 'chat' ? t('source.chat') : t('source.online')}
                        </div>
                      </td>
                      <td className="pay-wide">
                        <div>{r.payer}</div>
                        <div className="pay-small pay-muted ui-num">{r.card}</div>
                      </td>
                      <td>
                        <div className="pay-client-cell">
                          <span className="pay-avatar" aria-hidden="true">
                            {r.initials}
                          </span>
                          <div>
                            <button
                              type="button"
                              className="pay-client"
                              title={t('list.clientFilter', { name: r.client })}
                              onClick={() => showClient(r.client)}
                            >
                              {r.client}
                            </button>
                            <div className="pay-small pay-muted ui-num">
                              {t('when', { day: r.day, time: r.time })}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <StatusBadge status={r.status} />
                        <div className="pay-small pay-order">
                          {r.order ? (
                            <Link
                              to="/orders"
                              state={{ open: r.order }}
                              className="pay-order__link"
                            >
                              {r.order}
                            </Link>
                          ) : (
                            <span className="pay-muted">{t('list.unlinked')}</span>
                          )}
                        </div>
                      </td>
                      <td className="pay-actions">
                        {r.status === 'confirmed' ? (
                          <Button
                            size="sm"
                            aria-label={`${t('action.cancelShort')}: ${r.client}`}
                            onClick={() => unconfirm(r)}
                          >
                            {t('action.cancelShort')}
                          </Button>
                        ) : r.status === 'failed' ? (
                          <span className="pay-muted pay-small">—</span>
                        ) : (
                          <Button
                            size="sm"
                            variant="soft"
                            aria-label={`${t('action.confirm')}: ${r.client}`}
                            onClick={() => confirm(r)}
                          >
                            {t('action.confirm')}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pay-section__foot">
              <div className="pay-legend" aria-label={t('list.legend')}>
                <span className="pay-legend__item" data-tone="success">
                  {t('list.legendConfirmed')}
                </span>
                <span className="pay-legend__item" data-tone="muted">
                  {t('list.legendCheck')}
                </span>
                <span className="pay-legend__item" data-tone="danger">
                  {t('list.legendBad')}
                </span>
              </div>
              <span className="pay-count">{t('list.shown', { count: visible.length })}</span>
            </div>
          </section>

          {selected && (
            <ReceiptDetail
              receipt={selected}
              orders={demo.orders}
              onConfirm={() => confirm(selected)}
              onUnconfirm={() => unconfirm(selected)}
              onLink={(order) => link(selected, order)}
              onClient={showClient}
            />
          )}
        </div>
      </Reveal>

      <FindReceiptDialog
        open={findOpen}
        onClose={() => setFindOpen(false)}
        receipts={rows}
        initialAmount={demo.findAmount}
        onPick={(id) => {
          // Tanlangan chek albatta ko'rinsin: uni yashiradigan filtrlar olib tashlanadi (F-07).
          const r = rows.find((x) => x.id === id);
          setFilters((f) => ({
            ...f,
            status: '',
            q: '',
            source: '',
            ...(r && !inDateRange(r, f, demo.month) ? { from: '', to: '' } : {}),
          }));
          setSelectedId(id);
          setFindOpen(false);
        }}
        onShowAll={(amount) => {
          set({ q: amount.replace(/\D/g, ''), status: '', source: '' });
          setFindOpen(false);
        }}
      />
    </div>
  );
}

function Stat({
  icon,
  name,
  value,
  unit,
  children,
}: {
  icon: ReactNode;
  name: string;
  value: string;
  unit: string;
  children: ReactNode;
}) {
  return (
    <div className="pay-stat">
      <div className="pay-stat__name">
        <span className="pay-stat__icon" aria-hidden="true">
          {icon}
        </span>
        {name}
      </div>
      <div className="pay-stat__value ui-num">
        {value}
        <small>{unit}</small>
      </div>
      <div className="pay-stat__foot">{children}</div>
    </div>
  );
}
