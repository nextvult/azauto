import { useVirtualizer } from '@tanstack/react-virtual';
import { memo, useEffect, useRef, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button, Checkbox, Spinner, VisuallyHidden } from '@/ui';
import { formatDate, formatMoney } from '@/lib/format';
import { safeImageUrl } from '@/lib/safeUrl';
import { ClientsIcon } from '../icons';
import { channelIcon, initials } from '../iconUtils';
import type { ClientListItem } from '../types';

/** Qator taxminiy balandligi; haqiqiysi `measureElement` bilan o'lchanadi (F.14.2). */
const ROW_ESTIMATE_PX = 52;
const OVERSCAN = 10;
/** F.14.2: oxirgi 5 qator ko'ringanda keyingi sahifa. */
const NEXT_PAGE_THRESHOLD = 5;
/** F.5.6: hover/focus'dan keyin 200 ms o'tib karta oldindan yuklanadi. */
const PREFETCH_DELAY_MS = 200;

export type ClientsTableProps = {
  items: readonly ClientListItem[];
  /** Tab sanog'i (`aria-rowcount`); noma'lum bo'lsa yuklangan qatorlar soni. */
  total: number | undefined;
  /** So'rov/shikoyat tablarida qatorda matn ko'rsatiladi. */
  showText: boolean;
  mobile: boolean;
  locale: string;
  timeZone: string;
  selected: ReadonlySet<string>;
  /** Tanlash ustuni (ommaviy amal ruxsati bo'lmasa yo'q). */
  selectable: boolean;
  onToggle: (item: ClientListItem) => void;
  onToggleAll: (checked: boolean) => void;
  onOpen: (id: string) => void;
  onPrefetch: (id: string) => void;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => unknown;
};

/** F.8.7 / F.14.2: virtual jadval (`role="table"`, `aria-rowcount`, `aria-rowindex`). */
export function ClientsTable(p: ClientsTableProps) {
  const { t } = useTranslation('clients');
  const scrollRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual: memo'lanmaydigan hook (rasmiy naqsh).
  const virtualizer = useVirtualizer({
    count: p.items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_ESTIMATE_PX,
    overscan: OVERSCAN,
    getItemKey: (i) => p.items[i]?.id ?? i,
  });
  const virtualRows = virtualizer.getVirtualItems();
  const lastIndex = virtualRows.at(-1)?.index ?? -1;

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = p;
  useEffect(() => {
    if (!hasNextPage || isFetchingNextPage) return;
    if (lastIndex >= p.items.length - NEXT_PAGE_THRESHOLD) void fetchNextPage();
  }, [lastIndex, p.items.length, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const columns = p.mobile ? 'mobile' : 'full';
  const allSelected = p.items.length > 0 && p.items.every((i) => p.selected.has(i.id));
  const someSelected = !allSelected && p.items.some((i) => p.selected.has(i.id));

  return (
    // Tor ekranda (yoki 200% zoom) jadval sahifani kengaytirmaydi — o'z o'ramida gorizontal aylanadi.
    <div className="clients-table-wrap">
      <div
        className="clients-table"
        role="table"
        aria-label={t('title')}
        aria-rowcount={(p.total ?? p.items.length) + 1}
        data-columns={columns}
      >
        <div role="rowgroup">
          <div
            className="clients-row clients-row--header"
            role="row"
            aria-rowindex={1}
            data-columns={columns}
          >
            <span role="columnheader">
              {p.selectable && (
                <Checkbox
                  aria-label={t('columns.selectAll')}
                  checked={allSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = someSelected;
                  }}
                  onChange={(e) => p.onToggleAll(e.currentTarget.checked)}
                  disabled={p.items.length === 0}
                />
              )}
            </span>
            <span role="columnheader">{t('columns.client')}</span>
            {!p.mobile && <span role="columnheader">{t('columns.vehicle')}</span>}
            {!p.mobile && <span role="columnheader">{t('columns.channel')}</span>}
            {!p.mobile && <span role="columnheader">{t('columns.owner')}</span>}
            {!p.mobile && (
              <span role="columnheader" className="clients-num">
                {t('columns.purchases')}
              </span>
            )}
            <span role="columnheader">{t('columns.lastContact')}</span>
          </div>
        </div>
        <div ref={scrollRef} className="clients-scroll" data-testid="clients-scroll">
          <div
            role="rowgroup"
            className="clients-scroll__inner"
            style={{ height: virtualizer.getTotalSize() }}
          >
            {virtualRows.map((v) => {
              const item = p.items[v.index];
              if (!item) return null;
              return (
                <div
                  key={v.key}
                  data-index={v.index}
                  ref={virtualizer.measureElement}
                  className="clients-scroll__row"
                  style={{ transform: `translateY(${v.start}px)` }}
                >
                  <ClientRow
                    item={item}
                    rowIndex={v.index + 2}
                    columns={columns}
                    showText={p.showText}
                    locale={p.locale}
                    timeZone={p.timeZone}
                    selectable={p.selectable}
                    checked={p.selected.has(item.id)}
                    onToggle={p.onToggle}
                    onOpen={p.onOpen}
                    onPrefetch={p.onPrefetch}
                  />
                </div>
              );
            })}
          </div>
          {p.hasNextPage && (
            // A11y: `role="table"` ichida tugma faqat katakda bo'lishi mumkin (aria-required-children).
            // Ro'yxat ostida `transform` bilan turadi (qatorlar kabi): keyingi sahifa kelib ro'yxat
            // uzayganda pastga surilishi layout shift hisoblanmaydi (aylantirishda CLS, jonli sinov Y1).
            <div
              className="clients-footer"
              role="row"
              style={{ transform: `translateY(${virtualizer.getTotalSize()}px)` }}
            >
              <div role="cell">
                {p.isFetchingNextPage ? (
                  <Spinner label={t('loadingMore')} />
                ) : (
                  <Button variant="secondary" data-size="sm" onClick={() => void p.fetchNextPage()}>
                    {t('loadMore')}
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

type RowProps = {
  item: ClientListItem;
  rowIndex: number;
  columns: 'mobile' | 'full';
  showText: boolean;
  locale: string;
  timeZone: string;
  selectable: boolean;
  checked: boolean;
  onToggle: (item: ClientListItem) => void;
  onOpen: (id: string) => void;
  onPrefetch: (id: string) => void;
};

/** F.14.3: `memo` — socket yangilanishi faqat o'zgargan qatorni qayta chizadi. */
const ClientRow = memo(function ClientRow({
  item,
  rowIndex,
  columns,
  showText,
  locale,
  timeZone,
  selectable,
  checked,
  onToggle,
  onOpen,
  onPrefetch,
}: RowProps) {
  const { t } = useTranslation('clients');
  // Serverdan kelgan URL: xavfli sxema (`javascript:` va h.k.) bo'lsa bosh harflar chiziladi.
  const avatar = safeImageUrl(item.avatarUrl);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const schedulePrefetch = () => {
    if (timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      onPrefetch(item.id);
    }, PREFETCH_DELAY_MS);
  };
  const cancelPrefetch = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  // Qatorni bosish — karta (manba 5.3). Katak va havola o'z ishini qiladi.
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('input, a, button, label')) return;
    onOpen(item.id);
  };

  const mobile = columns === 'mobile';
  const phoneLine = [item.primaryPhone ?? t('row.noPhone'), item.region]
    .filter(Boolean)
    .join(' · ');
  const vehicle = item.firstVehicle
    ? `${item.firstVehicle}${item.vehicleCount > 1 ? ` ${t('row.moreVehicles', { count: item.vehicleCount - 1 })}` : ''}`
    : null;
  const lastContact = item.lastMessageAt
    ? formatDate(item.lastMessageAt, { locale, timeZone, style: 'datetime' })
    : '—';
  const noPurchases = Number(item.purchasesSumUzs) === 0;

  return (
    <div
      className="clients-row clients-row--body"
      role="row"
      aria-rowindex={rowIndex}
      aria-selected={selectable ? checked : undefined}
      data-columns={columns}
      onClick={onClick}
      onMouseEnter={schedulePrefetch}
      onMouseLeave={cancelPrefetch}
      onFocus={schedulePrefetch}
      onBlur={cancelPrefetch}
    >
      <span role="cell">
        {selectable && (
          <Checkbox
            aria-label={t('row.select', { name: item.name })}
            checked={checked}
            onChange={() => onToggle(item)}
          />
        )}
      </span>
      <span role="cell" className="clients-cell-client">
        <span className="clients-avatar" aria-hidden="true">
          {avatar ? (
            <img src={avatar} alt="" loading="lazy" width={32} height={32} />
          ) : (
            initials(item.name)
          )}
        </span>
        <span className="clients-cell-client__text">
          <span className="clients-cell-client__name">
            <Link to={`/clients/${item.id}`}>{item.name}</Link>
            {item.starred && (
              <span role="img" aria-label={t('row.starred')} className="clients-star">
                <ClientsIcon name="star" size="sm" />
              </span>
            )}
            <span className="clients-id">{t('merge.number', { number: item.number })}</span>
          </span>
          <span className="clients-muted">{phoneLine}</span>
          {showText && item.text && <span className="clients-muted">{item.text}</span>}
          {mobile && vehicle && <span className="clients-muted">{vehicle}</span>}
        </span>
      </span>
      {!mobile && <span role="cell">{vehicle ?? <span className="clients-faint">—</span>}</span>}
      {!mobile && (
        <span role="cell">
          {item.channel ? (
            <span className="clients-channel" title={t(`channels.${item.channel}`)}>
              <ClientsIcon name={channelIcon(item.channel)} size="sm" />
              <VisuallyHidden>{t(`channels.${item.channel}`)}</VisuallyHidden>
            </span>
          ) : (
            <span className="clients-faint">—</span>
          )}
        </span>
      )}
      {!mobile && (
        <span role="cell">
          {item.ownerName ? (
            <span className="clients-owner">
              <span className="clients-avatar" data-size="xs" aria-hidden="true">
                {initials(item.ownerName)}
              </span>
              <span className="clients-owner__name">{item.ownerName}</span>
            </span>
          ) : (
            <span className="clients-faint">—</span>
          )}
        </span>
      )}
      {!mobile && (
        <span role="cell" className="clients-num" data-empty={noPurchases || undefined}>
          {formatMoney(item.purchasesSumUzs, { locale })}
        </span>
      )}
      <span role="cell" className="clients-muted">
        {item.lastMessageAt ? (
          <time dateTime={item.lastMessageAt}>{lastContact}</time>
        ) : (
          lastContact
        )}
      </span>
    </div>
  );
});
