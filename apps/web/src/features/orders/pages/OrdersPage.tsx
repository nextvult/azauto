import type { OrderTab } from '@azauto/shared';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useSegment } from '@/app/segmentStore';
import { usePermission } from '@/auth/usePermission';
import { useLocale } from '@/app/preferences';
import { formatMoney } from '@/lib/format';
import { NEXT_PAGE_ONCE, useFlatItems, useInfiniteScroll } from '@/lib/infinite';
import { useSearchTerm } from '@/lib/useSearchQuery';
import {
  Button,
  Chip,
  ErrorState,
  FilterBar,
  Input,
  PageHeader,
  PageTabs,
  Refreshing,
  Segmented,
  SkeletonTable,
} from '@/ui';
import { OrderDrawer } from '../components/OrderDrawer';
import { OrdersTable } from '../components/OrdersTable';
import { orderErrorMessage } from '../components/format';
import { WholesaleBoard } from '../components/WholesaleBoard';
import { IconPlus } from '../icons';
import { useOrderCounts, useOrderList } from '../queries';
import type { OrderCounts } from '../types';
import '../orders.css';

const TABS: readonly OrderTab[] = ['ALL', 'IN_PROGRESS', 'DELIVERED', 'CANCELLED'];
const COUNT_OF: Partial<Record<OrderTab, keyof OrderCounts>> = {
  ALL: 'all',
  IN_PROGRESS: 'inProgress',
  DELIVERED: 'delivered',
};

export type OrdersPageProps = {
  /** «Yangi buyurtma» oynasi (`/orders/new` — `NewOrderPage` beradi). */
  children?: ReactNode;
};

/**
 * `/orders` — Buyurtmalar (manba 04, 2.1; tz/06 4.8.7). Optom segmentida «Doska» ko'rinishi ham bor
 * (4.9.3, `?view=board`). Buyurtma oynasi o'ngda (4.8.8).
 */
export default function OrdersPage({ children }: OrdersPageProps) {
  const { t } = useTranslation('orders');
  const navigate = useNavigate();
  const location = useLocation();
  const segment = useSegment();
  const canSeeCancelled = usePermission('orders.deliver');
  const [params, setParams] = useSearchParams();
  const board = segment === 'WHOLESALE' && params.get('view') === 'board';
  const [tab, setTab] = useState<OrderTab>('ALL');
  const [raw, setRaw] = useState('');
  const { term, enabled } = useSearchTerm(raw);
  const q = enabled ? term : undefined;
  // `open` — boshqa sahifadan buyurtma havolasi (To'lovlar, Ish stoli) yoki yangi saqlangani.
  const nav = location.state as { open?: string } | null;
  const [selectedId, setSelectedId] = useState<string | null>(nav?.open ?? null);
  const [drawerOpen, setDrawerOpen] = useState(!!nav?.open);

  const list = useOrderList(tab, q);
  const counts = useOrderCounts(q);
  const rows = useFlatItems(list.data);
  const { locale } = useLocale();
  const summary = list.data?.pages[0]?.summary;
  const summaryText = summary
    ? t('filter.summary', {
        count: summary.count,
        amount: formatMoney(summary.totalUzs, { locale, currency: 'UZS' }),
      })
    : undefined;
  const sentinel = useInfiniteScroll({
    hasNextPage: list.hasNextPage,
    isFetchingNextPage: list.isFetchingNextPage,
    fetchNextPage: list.fetchNextPage,
  });
  const tabs = TABS.filter((x) => x !== 'CANCELLED' || canSeeCancelled);

  const openOrder = (id: string) => {
    setSelectedId(id);
    setDrawerOpen(true);
  };
  const openClient = (clientId: string) => navigate(`/clients/${clientId}`);
  const preloadNew = () => void import('./NewOrderPage');
  const setView = (v: 'list' | 'board') =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        if (v === 'board') n.set('view', 'board');
        else n.delete('view');
        return n;
      },
      { replace: true },
    );

  return (
    <div className="orders-page">
      <PageHeader
        actions={
          <>
            {segment === 'WHOLESALE' && (
              <Segmented
                label={t('page.view')}
                value={board ? 'board' : 'list'}
                onChange={setView}
                options={[
                  { value: 'list', label: t('page.viewList') },
                  { value: 'board', label: t('page.viewBoard') },
                ]}
              />
            )}
            <Button
              variant="primary"
              onClick={() => navigate('/orders/new')}
              onMouseEnter={preloadNew}
              onFocus={preloadNew}
            >
              <IconPlus />
              {t(segment === 'WHOLESALE' ? 'page.newList' : 'page.newOrder')}
            </Button>
          </>
        }
      >
        <PageTabs
          label={t('page.sections')}
          items={[
            { to: '/deals', label: t('page.tabBoard') },
            { to: '/orders', label: t('page.tabOrders'), end: false },
          ]}
        />
      </PageHeader>

      {board ? (
        <WholesaleBoard onOpen={openOrder} />
      ) : (
        <>
          <FilterBar
            label={t('filter.search')}
            summary={summaryText}
            search={
              <Input
                type="search"
                autoComplete="off"
                aria-label={t('filter.search')}
                placeholder={t('filter.searchPlaceholder')}
                value={raw}
                onChange={(e) => setRaw(e.target.value)}
              />
            }
          >
            <div className="ui-chips" role="group" aria-label={t('filter.label')}>
              {tabs.map((f) => {
                const key = COUNT_OF[f];
                return (
                  <Chip
                    key={f}
                    pressed={tab === f}
                    onClick={() => setTab(f)}
                    count={key && counts.data ? counts.data[key] : undefined}
                  >
                    {t(`filter.${f}`)}
                  </Chip>
                );
              })}
            </div>
          </FilterBar>

          <section className="or-list" aria-label={t('title')}>
            {list.isPending ? (
              <SkeletonTable rows={14} columns={6} rowHeight={48} label={t('common:loading')} />
            ) : list.isError && !list.data ? (
              <ErrorState
                message={orderErrorMessage(list.error)}
                requestId={list.error.requestId}
                onRetry={() => void list.refetch()}
              />
            ) : (
              <Refreshing busy={list.isPlaceholderData}>
                <OrdersTable
                  rows={rows}
                  onOpen={(o) => openOrder(o.id)}
                  onOpenClient={(o) => openClient(o.client.id)}
                />
              </Refreshing>
            )}
            {list.hasNextPage && (
              <div className="or-list__more">
                <span ref={sentinel} aria-hidden="true" />
                <Button
                  size="sm"
                  variant="ghost"
                  loading={list.isFetchingNextPage}
                  onClick={() => void list.fetchNextPage(NEXT_PAGE_ONCE)}
                >
                  {t('list.loadMore')}
                </Button>
              </div>
            )}
          </section>
        </>
      )}

      <OrderDrawer
        orderId={drawerOpen ? selectedId : null}
        onClose={() => setDrawerOpen(false)}
        onOpenClient={openClient}
      />
      {children}
    </div>
  );
}
