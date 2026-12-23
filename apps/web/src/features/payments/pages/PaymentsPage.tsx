import { useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { errorMessage, isApiError } from '@/api/errors';
import { NEXT_PAGE_ONCE, useInfiniteScroll } from '@/lib/infinite';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { useSearchTerm } from '@/lib/useSearchQuery';
import {
  Button,
  EmptyState,
  ErrorState,
  FilterBar,
  Input,
  PageHeader,
  Refreshing,
  Reveal,
  Select,
  SkeletonGroup,
  SkeletonTable,
} from '@/ui';
import { FindReceiptDialog } from '../components/FindReceiptDialog';
import { ReceiptDetail } from '../components/ReceiptDetail';
import { MatchBadge, StatusBadge } from '../components/StatusBadge';
import { IconReceipt } from '../icons';
import {
  digits,
  EMPTY_FILTERS,
  initials,
  isDateInvalid,
  MATCHES,
  receiptTime,
  serviceKey,
  STATUSES,
  toRequestFilters,
  type PaymentFilters,
} from '../logic';
import { useReceiptAction, useReceiptsList } from '../queries';
import type { Receipt } from '../types';
import { useFormat } from '../useFormat';
import '../payments.css';

/** Summa yozilgach so'rov ketguncha kutish (F.5.3). */
const AMOUNT_DEBOUNCE_MS = 250;

export default function PaymentsPage() {
  const { t } = useTranslation('payments');
  const fmt = useFormat();
  const [filters, setFilters] = useState<PaymentFilters>(EMPTY_FILTERS);
  const search = useSearchTerm(filters.q);
  const amount = useDebouncedValue(filters.amount, AMOUNT_DEBOUNCE_MS);
  const request = toRequestFilters({ ...filters, amount }, search.enabled ? search.term : '');
  const { query, items } = useReceiptsList(request);
  const action = useReceiptAction();
  const summary = query.data?.pages[0]?.summary;
  const summaryText = summary
    ? t('filter.summary', {
        count: summary.count,
        amount: fmt.money(summary.totalUzs, 'UZS'),
      })
    : undefined;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [findOpen, setFindOpen] = useState(false);
  const sentinelRef = useInfiniteScroll({
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    fetchNextPage: () => query.fetchNextPage(NEXT_PAGE_ONCE),
  });

  const fromInvalid = isDateInvalid(filters.from);
  const toInvalid = isDateInvalid(filters.to);
  // Tanlangan chek ro'yxatda bo'lmasa — birinchi ko'rinadigani (maket xatti-harakati).
  const selected = items.find((r) => r.id === selectedId) ?? items[0] ?? null;
  const busyId = action.isPending ? action.variables.receipt.id : null;

  const activeCount = Object.values(filters).filter(Boolean).length;
  const set = (patch: Partial<PaymentFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const showClient = (name: string) => set({ q: name, status: '', match: '' });
  const onRowKey = (e: KeyboardEvent, id: string) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setSelectedId(id);
    }
  };

  return (
    <div className="pay-page">
      <PageHeader
        actions={
          <Button aria-label={t('findReceipt')} onClick={() => setFindOpen(true)}>
            <IconReceipt />
            <span className="pay-label">{t('findReceipt')}</span>
          </Button>
        }
      >
        <FilterBar
          label={t('filter.label')}
          summary={summaryText}
          className="pay-filters"
          activeCount={activeCount}
          onClear={() => setFilters(EMPTY_FILTERS)}
          clearLabel={t('filter.clear')}
          search={
            <Input
              type="search"
              value={filters.q}
              placeholder={t('filter.search')}
              aria-label={t('filter.search')}
              onChange={(e) => set({ q: e.target.value })}
            />
          }
        >
          <Input
            className="pay-amount"
            inputMode="numeric"
            autoComplete="off"
            value={filters.amount}
            placeholder={t('filter.amount')}
            aria-label={t('filter.amount')}
            onChange={(e) => set({ amount: e.target.value })}
          />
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
          </div>
          <Select
            className="pay-select"
            aria-label={t('filter.status')}
            value={filters.status}
            placeholder={t('filter.allStatuses')}
            options={STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) }))}
            onChange={(e) => set({ status: e.target.value as PaymentFilters['status'] })}
          />
          <Select
            className="pay-select"
            aria-label={t('filter.match')}
            value={filters.match}
            placeholder={t('filter.allMatches')}
            options={MATCHES.map((m) => ({ value: m, label: t(`match.${m}`) }))}
            onChange={(e) => set({ match: e.target.value as PaymentFilters['match'] })}
          />
        </FilterBar>
      </PageHeader>
      {(fromInvalid || toInvalid) && (
        <p id="pay-date-error" className="ui-field-error pay-dates__error" role="alert">
          {t('filter.dateInvalid')}
        </p>
      )}

      {query.isPending ? (
        <PaymentsSkeleton label={t('common:loading')} />
      ) : query.isError && !query.data ? (
        <ErrorState
          message={errorMessage(query.error)}
          requestId={isApiError(query.error) ? query.error.requestId : undefined}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <Reveal>
          <div className="pay-main">
            <section className="pay-section" aria-label={t('list.title')}>
              <Refreshing busy={query.isPlaceholderData}>
                <div className="ui-table-scroll pay-table-wrap">
                  <table className="ui-table pay-table" aria-label={t('list.title')}>
                    <thead>
                      <tr>
                        <th scope="col">{t('list.colClient')}</th>
                        <th scope="col" className="pay-wide">
                          {t('list.colPayer')}
                        </th>
                        <th scope="col">{t('list.colOrder')}</th>
                        <th scope="col">{t('list.colStatus')}</th>
                        <th scope="col" className="pay-num">
                          {t('list.colAmount')}
                        </th>
                        <th scope="col">
                          <span className="ui-visually-hidden">{t('list.colActions')}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.length === 0 && (
                        <tr className="pay-empty-row">
                          <td colSpan={6}>
                            <EmptyState title={t('list.emptyTitle')} />
                          </td>
                        </tr>
                      )}
                      {items.map((r) => (
                        <ReceiptRow
                          key={r.id}
                          receipt={r}
                          selected={selected?.id === r.id}
                          busy={busyId === r.id}
                          money={fmt.money}
                          dateTime={fmt.dateTime}
                          onSelect={() => setSelectedId(r.id)}
                          onKeyDown={(e) => onRowKey(e, r.id)}
                          onClient={showClient}
                          onConfirm={() => action.mutate({ kind: 'confirm', receipt: r })}
                          onUnconfirm={() => action.mutate({ kind: 'unconfirm', receipt: r })}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
                {query.isError && (
                  <ErrorState
                    message={errorMessage(query.error)}
                    onRetry={() => void query.fetchNextPage()}
                  />
                )}
                {query.hasNextPage && (
                  <div ref={sentinelRef} className="pay-more">
                    <Button
                      variant="secondary"
                      loading={query.isFetchingNextPage}
                      onClick={() => void query.fetchNextPage(NEXT_PAGE_ONCE)}
                    >
                      {t('list.loadMore')}
                    </Button>
                  </div>
                )}
              </Refreshing>
            </section>

            {selected && (
              <ReceiptDetail
                key={selected.id}
                receipt={selected}
                busy={busyId === selected.id}
                onConfirm={() => action.mutate({ kind: 'confirm', receipt: selected })}
                onUnconfirm={() => action.mutate({ kind: 'unconfirm', receipt: selected })}
                onLink={(orderId) => action.mutate({ kind: 'link', receipt: selected, orderId })}
                onClient={showClient}
              />
            )}
          </div>
        </Reveal>
      )}

      <FindReceiptDialog
        open={findOpen}
        onClose={() => setFindOpen(false)}
        onPick={(r, value) => {
          // Tanlangan chek albatta ko'rinsin: ro'yxat faqat shu summa bilan suziladi.
          setFilters({ ...EMPTY_FILTERS, amount: digits(value) });
          setSelectedId(r.id);
          setFindOpen(false);
        }}
        onShowAll={(value) => {
          setFilters({ ...EMPTY_FILTERS, amount: digits(value) });
          setFindOpen(false);
        }}
      />
    </div>
  );
}

type RowProps = {
  receipt: Receipt;
  selected: boolean;
  busy: boolean;
  money: (amount: string, currency: string) => string;
  dateTime: (iso: string) => string;
  onSelect: () => void;
  onKeyDown: (e: KeyboardEvent) => void;
  onClient: (name: string) => void;
  onConfirm: () => void;
  onUnconfirm: () => void;
};

function ReceiptRow({
  receipt: r,
  selected,
  busy,
  money,
  dateTime,
  onSelect,
  onKeyDown,
  onClient,
  onConfirm,
  onUnconfirm,
}: RowProps) {
  const { t } = useTranslation('payments');
  const service = serviceKey(r.service);
  const clientName = r.client?.name ?? '—';
  return (
    <tr
      className="pay-row"
      data-selected={selected || undefined}
      aria-current={selected || undefined}
      tabIndex={0}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button, a, select')) return;
        onSelect();
      }}
      onKeyDown={onKeyDown}
    >
      <td className="pay-client-td">
        <div className="pay-client-cell">
          <span className="pay-avatar" aria-hidden="true">
            {initials(clientName)}
          </span>
          <div className="pay-client-cell__text">
            {r.client ? (
              <button
                type="button"
                className="pay-client"
                title={t('list.clientFilter', { name: clientName })}
                onClick={() => onClient(clientName)}
              >
                {clientName}
              </button>
            ) : (
              clientName
            )}
            <div className="pay-small pay-muted ui-num">{dateTime(receiptTime(r))}</div>
          </div>
        </div>
      </td>
      <td className="pay-wide">
        <div>{r.payerName ?? '—'}</div>
        <div className="pay-small pay-muted ui-num">
          {[r.cardLast4 ? `*${r.cardLast4}` : null, service ? t(service) : r.service]
            .filter(Boolean)
            .join(' · ')}
        </div>
      </td>
      <td className="pay-order-td">
        {r.order ? (
          <Link to="/orders" state={{ open: r.order.id }} className="pay-order__link">
            {r.order.label}
          </Link>
        ) : (
          <MatchBadge receipt={r} />
        )}
      </td>
      <td className="pay-status-td">
        <StatusBadge receipt={r} />
      </td>
      <td className="pay-num pay-sum">
        <span className="ui-num">{money(r.amount, r.currency)}</span>
      </td>
      <td className="pay-actions">
        {r.status === 'CONFIRMED' ? (
          <Button
            size="sm"
            loading={busy}
            aria-label={`${t('action.cancelShort')}: ${clientName}`}
            onClick={onUnconfirm}
          >
            {t('action.cancelShort')}
          </Button>
        ) : (
          <Button
            size="sm"
            variant="secondary"
            loading={busy}
            aria-label={`${t('action.confirm')}: ${clientName}`}
            onClick={onConfirm}
          >
            {t('action.confirm')}
          </Button>
        )}
      </td>
    </tr>
  );
}

/** Ma'lumot kelguncha: jadval skeleti (qator 44 px) — almashganda siljish yo'q. */
function PaymentsSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} gap={0} style={{ display: 'block' }}>
      <SkeletonTable rows={10} columns={6} rowHeight={44} />
    </SkeletonGroup>
  );
}
