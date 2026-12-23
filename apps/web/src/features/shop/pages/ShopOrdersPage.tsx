import {
  SHOP_ORDER_STATUSES,
  SHOP_ORDER_TRANSITIONS,
  type ShopAdminOrder,
  type ShopOrderStatusCode,
} from '@azauto/shared';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { errorMessage, isApiError } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useLocale } from '@/app/preferences';
import { useSegment } from '@/app/segmentStore';
import { usePermission } from '@/auth/usePermission';
import { NEXT_PAGE_ONCE, useInfiniteScroll } from '@/lib/infinite';
import { formatDate, formatMoney } from '@/lib/format';
import { useSearchTerm } from '@/lib/useSearchQuery';
import {
  Badge,
  Button,
  Dialog,
  Drawer,
  EmptyState,
  ErrorState,
  Input,
  SkeletonTable,
  Table,
  Tabs,
  toast,
} from '@/ui';
import { useSetOrderStatus, useShopOrder, useShopOrders, useShopSettings } from '../queries';
import '../shop.css';

type StatusTab = 'ALL' | ShopOrderStatusCode;

const TONE: Record<
  ShopOrderStatusCode,
  'info' | 'primary' | 'warning' | 'success' | 'neutral' | 'danger'
> = {
  NEW: 'info',
  CONFIRMED: 'primary',
  READY: 'warning',
  SHIPPED: 'warning',
  COMPLETED: 'success',
  CANCELLED: 'neutral',
};

function useShopFmt() {
  const { locale } = useLocale();
  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? 'Asia/Tashkent';
  return {
    locale,
    date: (iso: string) => formatDate(iso, { locale, timeZone, style: 'datetime' }),
    uzs: (v: string) => formatMoney(v, { locale, currency: 'UZS' }),
    usd: (v: string) => formatMoney(v, { locale, currency: 'USD' }),
  };
}

/** Yetkazish usuli nomi (`shop.deliveryMethods`, `settings.read` bo'lsa), aks holda kodi. */
function useDeliveryName() {
  const segment = useSegment();
  const { locale } = useLocale();
  const canRead = usePermission('settings.read');
  const settings = useShopSettings(segment, canRead);
  return useMemo(() => {
    const item = settings.data?.items.find((i) => i.key === 'shop.deliveryMethods');
    const list = Array.isArray(item?.value)
      ? (item.value as Array<{ code: string; nameUz: string; nameRu: string }>)
      : [];
    return (code: string) => {
      const m = list.find((x) => x.code === code);
      return m ? (locale === 'ru' ? m.nameRu : m.nameUz) : code;
    };
  }, [settings.data, locale]);
}

/**
 * tz/10 8.3.7: do'kon buyurtmalari (`shop.orders`, joriy segment). Qator: raqam, mijoz, summa,
 * usul, holat, sinov belgisi va 4-modul buyurtmasi havolasi. Holat 8.3.5 jadvali bo'yicha
 * o'zgartiriladi (`version` bilan).
 */
export default function ShopOrdersPage() {
  const { t } = useTranslation('shop');
  const fmt = useShopFmt();
  const deliveryName = useDeliveryName();
  const [tab, setTab] = useState<StatusTab>('ALL');
  const [raw, setRaw] = useState('');
  const { term, enabled } = useSearchTerm(raw);
  const filters = { status: tab === 'ALL' ? undefined : tab, q: enabled ? term : undefined };
  const { query, items } = useShopOrders(filters);
  const [openId, setOpenId] = useState<string | null>(null);
  const [lastId, setLastId] = useState<string | null>(null);
  const sentinel = useInfiniteScroll({
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    fetchNextPage: query.fetchNextPage,
  });
  const open = (id: string | null) => {
    setOpenId(id);
    if (id) setLastId(id);
  };

  return (
    <div className="shop-page">
      <div className="shop-toolbar">
        <Tabs<StatusTab>
          variant="pills"
          label={t('orders.filter')}
          value={tab}
          onChange={setTab}
          items={[
            { value: 'ALL', label: t('orders.all') },
            ...SHOP_ORDER_STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) })),
          ]}
        />
        <Input
          type="search"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          placeholder={t('orders.search')}
          aria-label={t('orders.search')}
        />
      </div>
      {query.isPending ? (
        <SkeletonTable rows={8} columns={6} label={t('orders.title')} />
      ) : query.isError ? (
        <ErrorState
          message={errorMessage(query.error)}
          requestId={isApiError(query.error) ? query.error.requestId : undefined}
          onRetry={() => void query.refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState title={t('orders.empty')} />
      ) : (
        <>
          <Table
            rows={items}
            rowKey={(o) => o.id}
            onRowClick={(o) => open(o.id)}
            empty={t('orders.empty')}
            columns={[
              {
                key: 'number',
                header: t('orders.number'),
                cell: (o) => (
                  <>
                    {o.number} {o.isTest && <Badge tone="warning">{t('orders.test')}</Badge>}
                  </>
                ),
              },
              { key: 'date', header: t('orders.date'), cell: (o) => fmt.date(o.createdAt) },
              {
                key: 'client',
                header: t('orders.client'),
                cell: (o) => (
                  <Link to={`/clients/${o.client.id}`} onClick={(e) => e.stopPropagation()}>
                    {o.client.name ?? t('orders.noName')}
                  </Link>
                ),
              },
              {
                key: 'total',
                header: t('orders.total'),
                cell: (o) => (
                  <>
                    {fmt.uzs(o.totalUzs)}
                    {o.totalUsd && <> · {fmt.usd(o.totalUsd)}</>}
                  </>
                ),
              },
              {
                key: 'delivery',
                header: t('orders.delivery'),
                cell: (o) => deliveryName(o.deliveryMethod),
              },
              {
                key: 'status',
                header: t('orders.status'),
                cell: (o) => <Badge tone={TONE[o.status]}>{t(`status.${o.status}`)}</Badge>,
              },
              {
                key: 'order',
                header: t('orders.crmOrder'),
                cell: (o) => (
                  <Link
                    to="/orders"
                    state={{ open: o.orderId }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {t('orders.openOrder')}
                  </Link>
                ),
              },
            ]}
          />
          {query.hasNextPage && (
            <div ref={sentinel} className="shop-more">
              <Button
                variant="ghost"
                loading={query.isFetchingNextPage}
                onClick={() => void query.fetchNextPage(NEXT_PAGE_ONCE)}
              >
                {t('orders.more')}
              </Button>
            </div>
          )}
        </>
      )}
      <OrderDrawer
        id={lastId}
        open={openId !== null}
        onClose={() => open(null)}
        deliveryName={deliveryName}
      />
    </div>
  );
}

function OrderDrawer({
  id,
  open,
  onClose,
  deliveryName,
}: {
  id: string | null;
  open: boolean;
  onClose: () => void;
  deliveryName: (code: string) => string;
}) {
  const { t } = useTranslation('shop');
  const query = useShopOrder(open ? id : null);
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={query.data ? t('orders.titleOne', { number: query.data.number }) : t('orders.title')}
      width={560}
    >
      {query.isPending ? (
        <SkeletonTable rows={4} columns={3} label={t('orders.title')} />
      ) : query.isError ? (
        <ErrorState
          message={errorMessage(query.error)}
          requestId={isApiError(query.error) ? query.error.requestId : undefined}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <OrderDetail order={query.data} deliveryName={deliveryName} />
      )}
    </Drawer>
  );
}

function OrderDetail({
  order,
  deliveryName,
}: {
  order: ShopAdminOrder;
  deliveryName: (code: string) => string;
}) {
  const { t } = useTranslation('shop');
  const fmt = useShopFmt();
  const setStatus = useSetOrderStatus();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const next = SHOP_ORDER_TRANSITIONS[order.status];

  const apply = (status: ShopOrderStatusCode) =>
    setStatus.mutate(
      { id: order.id, status, version: order.version },
      {
        onSuccess: () => toast.success(t('orders.statusChanged')),
        onError: (e) => toast.error(errorMessage(e)),
      },
    );

  return (
    <div className="shop-detail">
      <dl className="shop-facts">
        <div>
          <dt>{t('orders.status')}</dt>
          <dd>
            <Badge tone={TONE[order.status]}>{t(`status.${order.status}`)}</Badge>{' '}
            {order.isTest && <Badge tone="warning">{t('orders.test')}</Badge>}
          </dd>
        </div>
        <div>
          <dt>{t('orders.date')}</dt>
          <dd>{fmt.date(order.createdAt)}</dd>
        </div>
        <div>
          <dt>{t('orders.client')}</dt>
          <dd>
            <Link to={`/clients/${order.client.id}`}>
              {order.client.name ?? t('orders.noName')}
            </Link>
          </dd>
        </div>
        <div>
          <dt>{t('orders.delivery')}</dt>
          <dd>{deliveryName(order.deliveryMethod)}</dd>
        </div>
        {order.address && (
          <div>
            <dt>{t('orders.address')}</dt>
            <dd>{order.address}</dd>
          </div>
        )}
        {order.comment && (
          <div>
            <dt>{t('orders.comment')}</dt>
            <dd>{order.comment}</dd>
          </div>
        )}
        <div>
          <dt>{t('orders.crmOrder')}</dt>
          <dd>
            <Link to="/orders" state={{ open: order.orderId }}>
              {t('orders.openOrder')}
            </Link>
          </dd>
        </div>
      </dl>
      <Table
        rows={order.items}
        rowKey={(i) => i.productId}
        empty="—"
        columns={[
          {
            key: 'name',
            header: t('orders.product'),
            cell: (i) => (i.catalogNumber ? `${i.name} · ${i.catalogNumber}` : i.name),
          },
          { key: 'qty', header: t('orders.qty'), cell: (i) => i.qty },
          {
            key: 'price',
            header: t('orders.price'),
            cell: (i) => (
              <>
                {fmt.uzs(i.unitPriceUzs)}
                {i.unitPriceUsd && <> · {fmt.usd(i.unitPriceUsd)}</>}
              </>
            ),
          },
        ]}
      />
      <p className="shop-total">
        {t('orders.total')}: <strong>{fmt.uzs(order.totalUzs)}</strong>
        {order.totalUsd && <> · {fmt.usd(order.totalUsd)}</>}
      </p>
      {next.length > 0 && (
        <div className="shop-actions">
          {next.map((s) =>
            s === 'CANCELLED' ? (
              <Button
                key={s}
                variant="danger-soft"
                disabled={setStatus.isPending}
                onClick={() => setConfirmCancel(true)}
              >
                {t('orders.to.CANCELLED')}
              </Button>
            ) : (
              <Button
                key={s}
                variant="primary"
                loading={setStatus.isPending && setStatus.variables?.status === s}
                disabled={setStatus.isPending}
                onClick={() => apply(s)}
              >
                {t(`orders.to.${s}`)}
              </Button>
            ),
          )}
        </div>
      )}
      <Dialog
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        title={t('orders.to.CANCELLED')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmCancel(false)}>
              {t('common:cancel')}
            </Button>
            <Button
              variant="danger"
              loading={setStatus.isPending}
              onClick={() => {
                setConfirmCancel(false);
                apply('CANCELLED');
              }}
            >
              {t('orders.to.CANCELLED')}
            </Button>
          </>
        }
      >
        <p>{t('orders.cancelConfirm')}</p>
      </Dialog>
    </div>
  );
}
