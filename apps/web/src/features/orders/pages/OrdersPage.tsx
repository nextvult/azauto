import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, useLocation, useNavigate } from 'react-router';
import { Badge, Button, ErrorState, PageHeader, Reveal, SkeletonTable, toast } from '@/ui';
import { CourierDialog } from '../components/CourierDialog';
import { OrderDrawer } from '../components/OrderDrawer';
import { OrdersTable } from '../components/OrdersTable';
import { PaymentLinkDialog } from '../components/PaymentLinkDialog';
import { matchesFilter, type StatusFilter } from '../calc';
import { DEMO_RATE } from '../demo';
import { IconBoard, IconFilter, IconPlus, IconReceipt } from '../icons';
import { useOrders } from '../queries';
import type { Order } from '../types';
import '../orders.css';

const FILTERS: readonly StatusFilter[] = ['all', 'inProgress', 'delivered'];

type Overlay = { kind: 'none' } | { kind: 'link' } | { kind: 'courier' };

export type OrdersPageProps = {
  /** «Yangi buyurtma» oynasi (`/orders/new` — `NewOrderPage` beradi). */
  children?: ReactNode;
};

/** `/orders` — Buyurtmalar (maket 06). Ma'lumot NAMUNA (`demo.ts`), amallar lokal. */
export default function OrdersPage({ children }: OrdersPageProps) {
  const { t } = useTranslation('orders');
  const navigate = useNavigate();
  const location = useLocation();
  const orders = useOrders();
  const [filter, setFilter] = useState<StatusFilter>('all');
  // `highlight` — yangi saqlangan buyurtma (qator belgilanadi); `open` — boshqa sahifadagi buyurtma
  // havolasi (To'lovlar, Ish stoli): tafsiloti darhol ochiladi.
  const nav = location.state as { highlight?: string; open?: string } | null;
  const [selectedId, setSelectedId] = useState<string | null>(nav?.highlight ?? nav?.open ?? null);
  const [drawerOpen, setDrawerOpen] = useState(!!nav?.open);
  const [overlay, setOverlay] = useState<Overlay>({ kind: 'none' });

  const list = useMemo(() => orders.data ?? [], [orders.data]);
  const rows = useMemo(() => list.filter((o) => matchesFilter(o.status, filter)), [list, filter]);
  const counts = useMemo(
    () =>
      Object.fromEntries(
        FILTERS.map((f) => [f, list.filter((o) => matchesFilter(o.status, f)).length]),
      ) as Record<StatusFilter, number>,
    [list],
  );
  const selected = list.find((o) => o.id === selectedId) ?? null;

  const openOrder = (o: Order) => {
    setSelectedId(o.id);
    setDrawerOpen(true);
  };
  // Namuna mijozlar bazada yo'q: ism bo'yicha mijozlar ro'yxatida qidiriladi; haqiqiy
  // (yangi buyurtmada tanlangan) mijozning kartasi ochiladi.
  const openClient = (o: Order) =>
    navigate(
      o.client.id ? `/clients/${o.client.id}` : `/clients?q=${encodeURIComponent(o.client.name)}`,
    );
  const preloadNew = () => void import('./NewOrderPage');

  return (
    <div className="orders-page">
      <PageHeader
        icon={<IconReceipt />}
        title={t('title')}
        description={t('page.description')}
        actions={
          <>
            <span className="or-demo" title={t('demoHint')}>
              <Badge tone="warning">{t('demo')}</Badge>
            </span>
            <Button
              variant="primary"
              onClick={() => navigate('/orders/new')}
              onMouseEnter={preloadNew}
              onFocus={preloadNew}
            >
              <IconPlus />
              {t('page.newOrder')}
            </Button>
          </>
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
        </NavLink>
      </nav>

      <div className="or-filter" role="group" aria-labelledby="or-filter-label">
        <span className="or-filter__label" id="or-filter-label">
          <IconFilter />
          {t('filter.label')}
        </span>
        <div className="or-chips">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              className="or-chip"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
            >
              {t(`filter.${f}`)}
              <span className="or-chip__count">{orders.data ? counts[f] : ''}</span>
            </button>
          ))}
        </div>
      </div>

      <section className="or-section" aria-labelledby="or-list-title">
        <header className="or-section__head">
          <span className="or-section__icon" aria-hidden="true">
            <IconReceipt />
          </span>
          <div className="or-section__title">
            <h3 id="or-list-title">
              {t('list.title')} <Badge>{rows.length}</Badge>
            </h3>
            <p>{t('list.description')}</p>
          </div>
        </header>
        {orders.isPending ? (
          // Jadval tuzilishida (sarlavha 39 px, qator 59 px) — ma'lumot kelganda siljish yo'q.
          <SkeletonTable rows={14} columns={7} rowHeight={59} label={t('common:loading')} />
        ) : orders.isError ? (
          <div className="or-section__state">
            <ErrorState message={t('list.error')} onRetry={() => void orders.refetch()} />
          </div>
        ) : (
          // Filtr almashganda ro'yxat yumshoq almashadi (sanoq chiplari joyida).
          <Reveal key={filter}>
            <OrdersTable
              rows={rows}
              rate={DEMO_RATE}
              selectedId={selectedId}
              onOpen={openOrder}
              onOpenClient={openClient}
            />
          </Reveal>
        )}
        <footer className="or-section__foot">
          <span>{t('list.shown', { count: rows.length })}</span>
          <Button size="sm" onClick={() => toast.info(t('list.allLoaded'))}>
            {t('list.loadMore')}
          </Button>
        </footer>
      </section>

      <OrderDrawer
        order={drawerOpen ? selected : null}
        rate={DEMO_RATE}
        onClose={() => setDrawerOpen(false)}
        onOpenClient={openClient}
        onPaymentLink={() => setOverlay({ kind: 'link' })}
        onCourier={() => setOverlay({ kind: 'courier' })}
      />
      {selected && (
        <PaymentLinkDialog
          open={overlay.kind === 'link'}
          order={selected}
          onClose={() => setOverlay({ kind: 'none' })}
        />
      )}
      {selected && (
        <CourierDialog
          open={overlay.kind === 'courier'}
          order={selected}
          onClose={() => setOverlay({ kind: 'none' })}
        />
      )}
      {children}
    </div>
  );
}
