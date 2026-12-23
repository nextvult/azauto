import type { OrderTab } from '@azauto/shared';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useSegment } from '@/app/segmentStore';
import { usePermission } from '@/auth/usePermission';
import { NEXT_PAGE_ONCE, useFlatItems, useInfiniteScroll } from '@/lib/infinite';
import { useSearchTerm } from '@/lib/useSearchQuery';
import { Badge, Button, ErrorState, PageHeader, Refreshing, SkeletonTable } from '@/ui';
import { OrderDrawer } from '../components/OrderDrawer';
import { OrdersTable } from '../components/OrdersTable';
import { orderErrorMessage } from '../components/format';
import { WholesaleBoard } from '../components/WholesaleBoard';
import { IconBoard, IconFilter, IconPlus, IconReceipt, IconSearch } from '../icons';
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
        icon={<IconReceipt />}
        title={t('title')}
        description={t('page.description')}
        actions={
          <Button
            variant="primary"
            onClick={() => navigate('/orders/new')}
            onMouseEnter={preloadNew}
            onFocus={preloadNew}
          >
            <IconPlus />
            {t(segment === 'WHOLESALE' ? 'page.newList' : 'page.newOrder')}
          </Button>
        }
      />

      <nav className="or-page-tabs" aria-label={t('page.sections')}>
        <NavLink to="/deals" end>
          <IconBoard />
          {t('page.tabBoard')}
        </NavLink>
        <NavLink to="/orders">
          <IconReceipt />
          {t('page.tabOrders')}
          {counts.data && counts.data.inProgress > 0 && (
            <Badge>{t('page.inProgressCount', { count: counts.data.inProgress })}</Badge>
          )}
        </NavLink>
      </nav>

      {segment === 'WHOLESALE' && (
        <div className="or-chips" role="group" aria-label={t('page.view')}>
          <button
            type="button"
            className="or-chip"
            aria-pressed={!board}
            onClick={() => setView('list')}
          >
            {t('page.viewList')}
          </button>
          <button
            type="button"
            className="or-chip"
            aria-pressed={board}
            onClick={() => setView('board')}
          >
            {t('page.viewBoard')}
          </button>
        </div>
      )}

      {board ? (
        <WholesaleBoard onOpen={openOrder} />
      ) : (
        <>
          <div className="or-filter" role="group" aria-labelledby="or-filter-label">
            <span className="or-filter__label" id="or-filter-label">
              <IconFilter />
              {t('filter.label')}
            </span>
            <div className="or-chips">
              {tabs.map((f) => {
                const key = COUNT_OF[f];
                return (
                  <button
                    key={f}
                    type="button"
                    className="or-chip"
                    aria-pressed={tab === f}
                    onClick={() => setTab(f)}
                  >
                    {t(`filter.${f}`)}
                    <span className="or-chip__count">
                      {key && counts.data ? counts.data[key] : ''}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="no-input-ico or-search">
              <IconSearch />
              <input
                className="ui-input"
                type="search"
                autoComplete="off"
                aria-label={t('filter.search')}
                placeholder={t('filter.searchPlaceholder')}
                value={raw}
                onChange={(e) => setRaw(e.target.value)}
              />
            </div>
          </div>

          <section className="or-section" aria-labelledby="or-list-title">
            <header className="or-section__head">
              <span className="or-section__icon" aria-hidden="true">
                <IconReceipt />
              </span>
              <div className="or-section__title">
                <h3 id="or-list-title">{t('list.title')}</h3>
                <p>{t('list.description')}</p>
              </div>
            </header>
            {list.isPending ? (
              <SkeletonTable rows={14} columns={6} rowHeight={59} label={t('common:loading')} />
            ) : list.isError && !list.data ? (
              <div className="or-section__state">
                <ErrorState
                  message={orderErrorMessage(list.error)}
                  requestId={list.error.requestId}
                  onRetry={() => void list.refetch()}
                />
              </div>
            ) : (
              <Refreshing busy={list.isPlaceholderData}>
                <OrdersTable
                  rows={rows}
                  selectedId={selectedId}
                  onOpen={(o) => openOrder(o.id)}
                  onOpenClient={(o) => openClient(o.client.id)}
                />
              </Refreshing>
            )}
            <footer className="or-section__foot">
              <span>{t('list.shown', { count: rows.length })}</span>
              {list.hasNextPage && (
                <>
                  <span ref={sentinel} aria-hidden="true" />
                  <Button
                    size="sm"
                    loading={list.isFetchingNextPage}
                    onClick={() => void list.fetchNextPage(NEXT_PAGE_ONCE)}
                  >
                    {t('list.loadMore')}
                  </Button>
                </>
              )}
            </footer>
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
