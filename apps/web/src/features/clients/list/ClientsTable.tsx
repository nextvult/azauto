import { useVirtualizer } from '@tanstack/react-virtual';
import { memo, useEffect, useRef, useState, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Badge, Checkbox, Skeleton, SkeletonGroup, VisuallyHidden } from '@/ui';
import { formatMoney } from '@/lib/format';
import { safeImageUrl } from '@/lib/safeUrl';
import { ClientsIcon } from '../icons';
import { channelIcon, initials } from '../iconUtils';
import type { ClientListItem } from '../types';
import { formatContactTime, formatPhone, useContactLabels, type ContactTimeLabels } from './format';

/**
 * Ustunlar to'plami (maket `14-mijozlar.html`): oddiy tablar — `full`; «Tovar so'rovlari» va
 * «Shikoyatlar» — matnli jadval; telefonda — ixcham.
 */
export type ClientsColumns = 'full' | 'requests' | 'complaints' | 'mobile';
/** Matnli tablarda qator holati (maket «Holat» ustuni). */
export type ClientsRowStatus = { label: string; tone: 'neutral' | 'success' | 'danger' };

/** Qator taxminiy balandligi; haqiqiysi `measureElement` bilan o'lchanadi (F.14.2). */
const ROW_ESTIMATE_PX = 48;
const OVERSCAN = 10;
/** Birinchi yuklanishdagi qatorlar kirish animatsiyasi belgisi (12 × 24 ms + 200 ms). */
const ENTER_MS = 600;
/** F.14.2: oxirgi 5 qator ko'ringanda keyingi sahifa. */
const NEXT_PAGE_THRESHOLD = 5;
/** F.5.6: hover/focus'dan keyin 200 ms o'tib karta oldindan yuklanadi. */
const PREFETCH_DELAY_MS = 200;

export type ClientsTableProps = {
  items: readonly ClientListItem[];
  /** Tab sanog'i (`aria-rowcount`); noma'lum bo'lsa yuklangan qatorlar soni. */
  total: number | undefined;
  columns: ClientsColumns;
  /** Matnli tablarda (so'rov/shikoyat) har qator holati. */
  status?: ClientsRowStatus | undefined;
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
  // Birinchi yuklanishda qatorlar ketma-ket paydo bo'ladi (clients.css); keyin belgi olinadi.
  const [entering, setEntering] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setEntering(false), ENTER_MS);
    return () => clearTimeout(timer);
  }, []);
  const lastIndex = virtualRows.at(-1)?.index ?? -1;

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = p;
  useEffect(() => {
    if (!hasNextPage || isFetchingNextPage) return;
    if (lastIndex >= p.items.length - NEXT_PAGE_THRESHOLD) void fetchNextPage();
  }, [lastIndex, p.items.length, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const columns = p.columns;
  const labels = useContactLabels();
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
          <HeaderRow
            columns={columns}
            selectable={p.selectable}
            allSelected={allSelected}
            someSelected={someSelected}
            onToggleAll={p.items.length === 0 ? undefined : p.onToggleAll}
          />
        </div>
        <div ref={scrollRef} className="clients-scroll" data-testid="clients-scroll">
          <div
            role="rowgroup"
            className="clients-scroll__inner"
            data-enter={entering || undefined}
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
                    status={p.status}
                    labels={labels}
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
        </div>
      </div>
    </div>
  );
}

type HeaderRowProps = {
  columns: ClientsColumns;
  selectable: boolean;
  allSelected: boolean;
  someSelected: boolean;
  /** Berilmasa — «Hammasini tanlash» band (bo'sh ro'yxat yoki yuklanish). */
  onToggleAll: ((checked: boolean) => void) | undefined;
};

function HeaderRow({
  columns,
  selectable,
  allSelected,
  someSelected,
  onToggleAll,
}: HeaderRowProps) {
  const { t } = useTranslation('clients');
  return (
    <div
      className="clients-row clients-row--header"
      role="row"
      aria-rowindex={1}
      data-columns={columns}
    >
      <span role="columnheader">
        {selectable && (
          <Checkbox
            aria-label={t('columns.selectAll')}
            checked={allSelected}
            ref={(el) => {
              if (el) el.indeterminate = someSelected;
            }}
            onChange={(e) => onToggleAll?.(e.currentTarget.checked)}
            disabled={!onToggleAll}
          />
        )}
      </span>
      <span role="columnheader">{t('columns.client')}</span>
      {columns === 'full' && (
        <>
          <span role="columnheader">{t('columns.vehicle')}</span>
          <span role="columnheader">{t('columns.channel')}</span>
          <span role="columnheader">{t('columns.owner')}</span>
          <span role="columnheader" className="clients-num">
            {t('columns.purchases')}
          </span>
        </>
      )}
      {columns === 'requests' && (
        <>
          <span role="columnheader">{t('columns.requestText')}</span>
          <span role="columnheader">{t('columns.owner')}</span>
        </>
      )}
      {columns === 'complaints' && <span role="columnheader">{t('columns.complaintText')}</span>}
      <span role="columnheader">{t('columns.lastContact')}</span>
      {(columns === 'requests' || columns === 'complaints') && (
        <span role="columnheader">{t('columns.status')}</span>
      )}
    </div>
  );
}

/** Skelet qatorlari soni: jadval o'ramining eng katta balandligini to'ldiradi (ortig'i yashirin). */
const SKELETON_ROWS = 12;

/**
 * Ro'yxat yuklanayotganda: haqiqiy sarlavha qatori va 52px li qator skeletlari (o'sha grid
 * ustunlarida). Ma'lumot kelganda jadval o'lchami o'zgarmaydi (CLS ≈ 0).
 */
export function ClientsTableSkeleton({
  columns,
  selectable,
}: {
  columns: ClientsColumns;
  selectable: boolean;
}) {
  const cells =
    columns === 'full' ? 5 : columns === 'requests' ? 4 : columns === 'complaints' ? 3 : 1;
  return (
    <div className="clients-table-wrap">
      <SkeletonGroup
        className="clients-table"
        gap={0}
        // `.clients-table[data-columns]` eng kichik kengligi (guruh data-atribut uzatmaydi).
        style={{ display: 'flex', minWidth: columns === 'mobile' ? undefined : 880 }}
      >
        <div aria-hidden="true">
          <HeaderRow
            columns={columns}
            selectable={selectable}
            allSelected={false}
            someSelected={false}
            onToggleAll={undefined}
          />
        </div>
        <div className="clients-scroll clients-scroll--skeleton">
          {Array.from({ length: SKELETON_ROWS }, (_, i) => (
            <div key={i} className="clients-row clients-row--skeleton" data-columns={columns}>
              <span />
              <span className="clients-cell-client">
                <Skeleton shape="circle" width={32} />
                <span className="clients-cell-client__text">
                  <Skeleton
                    width={i % 3 === 1 ? '55%' : 160}
                    height={13}
                    style={{ maxWidth: '100%' }}
                  />
                  <Skeleton width={110} height={11} style={{ marginTop: 6 }} />
                </span>
              </span>
              {Array.from({ length: cells }, (_, c) => (
                <span key={c}>
                  <Skeleton width={(i + c) % 2 ? '35%' : '55%'} height={13} />
                </span>
              ))}
            </div>
          ))}
        </div>
      </SkeletonGroup>
    </div>
  );
}

type RowProps = {
  item: ClientListItem;
  rowIndex: number;
  columns: ClientsColumns;
  status: ClientsRowStatus | undefined;
  labels: ContactTimeLabels;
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
  status,
  labels,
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
  const textTab = columns === 'requests' || columns === 'complaints';
  const phoneLine = [
    item.primaryPhone ? formatPhone(item.primaryPhone) : t('row.noPhone'),
    item.region,
  ]
    .filter(Boolean)
    .join(' · ');
  const vehicle = item.firstVehicle
    ? `${item.firstVehicle}${item.vehicleCount > 1 ? ` ${t('row.moreVehicles', { count: item.vehicleCount - 1 })}` : ''}`
    : null;
  // Maket: so'rovlar jadvalida ism ostida mashina, shikoyatlarda — mas'ul.
  const subLine =
    columns === 'requests'
      ? (vehicle ?? phoneLine)
      : columns === 'complaints'
        ? item.ownerName
          ? t('row.ownerLine', { name: item.ownerName })
          : phoneLine
        : phoneLine;
  const lastContact = item.lastMessageAt
    ? formatContactTime(item.lastMessageAt, { locale, timeZone, labels })
    : '—';
  const noPurchases = Number(item.purchasesSumUzs) === 0;
  const owner = item.ownerName ? (
    <span className="clients-owner">
      <span className="clients-avatar" data-size="xs" aria-hidden="true">
        {initials(item.ownerName)}
      </span>
      <span className="clients-owner__name">{item.ownerName}</span>
    </span>
  ) : (
    <span className="clients-faint">—</span>
  );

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
                <ClientsIcon name="star" size="xs" />
              </span>
            )}
            {!textTab && (
              <span className="clients-id">{t('merge.number', { number: item.number })}</span>
            )}
          </span>
          <span className="clients-sub">{subLine}</span>
          {mobile && item.text && <span className="clients-sub">{item.text}</span>}
          {mobile && vehicle && <span className="clients-sub">{vehicle}</span>}
        </span>
      </span>
      {columns === 'full' && (
        <>
          <span role="cell" className="clients-vehicle">
            {item.firstVehicle ? (
              <>
                <span className="clients-vehicle__name">{item.firstVehicle}</span>
                {item.vehicleCount > 1 && (
                  <>
                    {' '}
                    <span className="clients-more">
                      {t('row.moreVehicles', { count: item.vehicleCount - 1 })}
                    </span>
                  </>
                )}
              </>
            ) : (
              <span className="clients-faint">—</span>
            )}
          </span>
          <span role="cell">
            {item.channel ? (
              <span className="clients-channel" title={t(`channels.${item.channel}`)}>
                <ClientsIcon name={channelIcon(item.channel)} size="xs" />
                <VisuallyHidden>{t(`channels.${item.channel}`)}</VisuallyHidden>
              </span>
            ) : (
              <span className="clients-faint">—</span>
            )}
          </span>
          <span role="cell">{owner}</span>
          <span role="cell" className="clients-num">
            {noPurchases ? (
              <span className="clients-faint" title={t('row.noPurchases')}>
                —
              </span>
            ) : (
              <>
                <b>{formatMoney(item.purchasesSumUzs, { locale })}</b>{' '}
                <span className="clients-faint">{t('row.currency')}</span>
              </>
            )}
          </span>
        </>
      )}
      {textTab && (
        <span role="cell" className="clients-text">
          {item.text ?? '—'}
        </span>
      )}
      {columns === 'requests' && (
        <span role="cell" className="clients-owner--plain">
          {item.ownerName ?? <span className="clients-faint">—</span>}
        </span>
      )}
      <span role="cell" className="clients-contact">
        {item.lastMessageAt ? (
          <time dateTime={item.lastMessageAt}>{lastContact}</time>
        ) : (
          lastContact
        )}
      </span>
      {textTab && (
        <span role="cell">
          {status && (
            <Badge tone={status.tone}>
              {status.tone === 'success' ? (
                <ClientsIcon name="check" size="xs" />
              ) : (
                <span className="clients-dot" aria-hidden="true" />
              )}
              {status.label}
            </Badge>
          )}
        </span>
      )}
    </div>
  );
});
