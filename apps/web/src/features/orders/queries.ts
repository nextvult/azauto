import type { OrderTab, Segment } from '@azauto/shared';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { isApiError, type ApiError } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { useInfiniteList, type Page } from '@/lib/infinite';
import { ordersApi } from './api';
import { orderKeys } from './keys';
import type {
  ClientDetail,
  ClientPurchases,
  ClientOption,
  Order,
  OrderCreateBody,
  OrderListItem,
  OrderPreview,
  Product,
  ProductFilters,
  StageChangeBody,
} from './types';

export const ORDERS_PAGE = 30;

/** Ro'yxat, sanoq va optom doskasi eskiradi; ochiq buyurtma — yangi javob bilan almashadi. */
export function afterOrderChange(qc: QueryClient, s: Segment, order?: Order): void {
  if (order) qc.setQueryData(orderKeys.detail(s, order.id), order);
  void qc.invalidateQueries({ queryKey: orderKeys.lists(s) });
  void qc.invalidateQueries({ queryKey: orderKeys.countsAll(s) });
  void qc.invalidateQueries({ queryKey: orderKeys.boards(s) });
  void qc.invalidateQueries({ queryKey: orderKeys.purchasesAll(s) });
}

/** `GET /orders` — kursorli ro'yxat (F.5.4), 4.3 ko'rish filtri serverda. */
export function useOrderList(tab: OrderTab, q: string | undefined) {
  const s = useSegment();
  return useInfiniteList<OrderListItem>({
    queryKey: orderKeys.list(s, { tab, q }),
    path: '/orders',
    filters: { tab, q },
    limit: ORDERS_PAGE,
  });
}

/** `GET /orders/counts` — yorliqlardagi sonlar (bitta so'rov). */
export function useOrderCounts(q: string | undefined) {
  const s = useSegment();
  return useQuery({
    queryKey: orderKeys.counts(s, q),
    queryFn: ({ signal }) => ordersApi.counts(q, signal),
    placeholderData: keepPreviousData,
  });
}

/** `GET /orders/:id` — buyurtma oynasi. */
export function useOrder(id: string | null) {
  const s = useSegment();
  return useQuery<Order, ApiError>({
    queryKey: orderKeys.detail(s, id ?? ''),
    queryFn: ({ signal }) => ordersApi.get(id ?? '', signal),
    enabled: !!id,
  });
}

/** `POST /orders/preview` — jonli xulosa (4.8.2): tana o'zgarganda qayta so'raladi. */
export function useOrderPreview(body: OrderCreateBody | null) {
  const s = useSegment();
  return useQuery<OrderPreview, ApiError>({
    queryKey: orderKeys.preview(s, body ?? { clientId: '', items: [] }),
    queryFn: ({ signal }) => ordersApi.preview(body!, signal),
    enabled: !!body,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
    meta: { silent: true },
  });
}

/** Buyurtma amali: javob — yangilangan buyurtma; xatoni chaqiruvchi o'zi ko'rsatadi. */
function useOrderAction<V>(fn: (v: V) => Promise<Order>) {
  const qc = useQueryClient();
  const s = useSegment();
  return useMutation<Order, ApiError, V>({
    mutationFn: fn,
    meta: { silent: true },
    onSuccess: (order) => afterOrderChange(qc, s, order),
    // 409 (versiya yoki holat o'zgargan, F.5.5): eskirgan buyurtma serverdan qayta olinadi.
    onError: (e) => {
      if (e.status === 409) void qc.invalidateQueries({ queryKey: orderKeys.all(s) });
    },
  });
}

export function useCreateOrder() {
  return useOrderAction((v: { body: OrderCreateBody; key: string }) =>
    ordersApi.create(v.body, v.key),
  );
}
export function useDeliverOrder() {
  return useOrderAction((o: Order) => ordersApi.deliver(o.id, o.version));
}
export function useCancelOrder() {
  return useOrderAction((v: { order: Order; reason: string }) =>
    ordersApi.cancel(v.order.id, { reason: v.reason, version: v.order.version }),
  );
}
export function useAddWholesalePayment() {
  return useOrderAction(
    (v: { order: Order; method: string; amount: string; firmCode?: string | null }) =>
      ordersApi.addPayment(v.order.id, {
        method: v.method,
        amount: v.amount,
        firmCode: v.firmCode ?? null,
        version: v.order.version,
      }),
  );
}
export function useVoidPayment() {
  return useOrderAction((v: { order: Order; paymentId: string }) =>
    ordersApi.voidPayment(v.order.id, v.paymentId, v.order.version),
  );
}

export function useChangeStage() {
  const qc = useQueryClient();
  const s = useSegment();
  return useMutation({
    mutationFn: (v: { order: Order; body: Omit<StageChangeBody, 'version'> }) =>
      ordersApi.changeStage(v.order.id, { ...v.body, version: v.order.version }),
    meta: { silent: true },
    onSuccess: (r) => afterOrderChange(qc, s, r.order),
    onError: (e: unknown) => {
      if (isApiError(e) && e.status === 409 && e.code !== 'ORDER_UNPAID_CONFIRM_REQUIRED')
        void qc.invalidateQueries({ queryKey: orderKeys.all(s) });
    },
  });
}

export function useReadyMessage(id: string, enabled: boolean) {
  const s = useSegment();
  return useQuery({
    queryKey: orderKeys.readyMessage(s, id),
    queryFn: ({ signal }) => ordersApi.readyMessage(id, signal),
    enabled,
    staleTime: 0,
  });
}

export function useCreateInvoices(order: Order) {
  const qc = useQueryClient();
  const s = useSegment();
  return useMutation({
    mutationFn: (amountUzs: string) => ordersApi.createInvoices(order.id, amountUzs),
    meta: { silent: true },
    onSuccess: () => void qc.invalidateQueries({ queryKey: orderKeys.detail(s, order.id) }),
  });
}

export function useParseList() {
  return useMutation({ mutationFn: ordersApi.parseList, meta: { silent: true } });
}

/** `GET /orders/wholesale/board` — optom doskasi (4.9.3). */
export function useWholesaleBoard(q: string, includePaid: boolean) {
  const s = useSegment();
  return useQuery({
    queryKey: orderKeys.board(s, q, includePaid),
    queryFn: ({ signal }) => ordersApi.board(q, includePaid, signal),
    placeholderData: keepPreviousData,
  });
}

// ─── Yangi buyurtma oynasi uchun ma'lumot ─────────────────────────────────────────────────────────

/** `GET /products` — narx mijozga qarab (`clientId`), «Mos» — mijoz mashinasiga (`clientVehicleId`). */
export function useProducts(f: ProductFilters, enabled: boolean) {
  const s = useSegment();
  return useQuery<Page<Product>, ApiError>({
    queryKey: orderKeys.products(s, f),
    queryFn: ({ signal }) => ordersApi.products(f, signal),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useFacets(q: string) {
  return useQuery({
    queryKey: orderKeys.facets(q),
    queryFn: ({ signal }) => ordersApi.facets(q, signal),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}

export function useVehicleTree() {
  return useQuery({
    queryKey: orderKeys.vehicleTree,
    queryFn: ({ signal }) => ordersApi.vehicleTree(signal),
    staleTime: 10 * 60_000,
  });
}

export function useWarehouses() {
  return useQuery({
    queryKey: orderKeys.warehouses,
    queryFn: ({ signal }) => ordersApi.warehouses(signal),
    staleTime: 5 * 60_000,
  });
}

/** Joriy kurs (4.4): faqat ma'lumot, buyurtma serverda shu kursda qotiriladi. */
export function useCurrentRate() {
  return useQuery({
    queryKey: orderKeys.rate,
    queryFn: ({ signal }) => ordersApi.rate(signal),
    staleTime: 60_000,
  });
}

/** Mijoz qidiruvi — `GET /clients?q=` (eng ko'pi 5 ta, manba 2.2). */
export function useClientSearch(term: string, enabled: boolean) {
  const s = useSegment();
  return useQuery<Page<ClientOption>, ApiError>({
    queryKey: orderKeys.clientSearch(s, term),
    queryFn: ({ signal }) => ordersApi.searchClients(term, s, signal),
    enabled,
  });
}

/** Tanlangan mijozning mashinalari va optom profili — `GET /clients/:id`. */
export function useClientDetail(id: string | null) {
  const s = useSegment();
  return useQuery<ClientDetail, ApiError>({
    queryKey: orderKeys.client(s, id ?? ''),
    queryFn: ({ signal }) => ordersApi.client(id ?? '', s, signal),
    enabled: !!id,
    staleTime: 60_000,
  });
}

/** Buyurtmani olish (kesh yangi bo'lmasa so'raydi): doska kartochkasida `version` yo'q (4.9.3). */
export function useFetchOrder() {
  const qc = useQueryClient();
  const s = useSegment();
  return (id: string) =>
    qc.fetchQuery({
      queryKey: orderKeys.detail(s, id),
      queryFn: ({ signal }) => ordersApi.get(id, signal),
      staleTime: 0,
    });
}

/** `GET /clients/:id/purchases` — «Xaridlar» (4.16.1): xulosa va takliflar birinchi sahifada. */
export function useClientPurchases(clientId: string) {
  const s = useSegment();
  return useInfiniteQuery<
    ClientPurchases,
    ApiError,
    { pages: ClientPurchases[] },
    readonly unknown[],
    string | undefined
  >({
    queryKey: orderKeys.purchases(s, clientId),
    queryFn: ({ pageParam, signal }) => ordersApi.purchases(clientId, pageParam, signal),
    initialPageParam: undefined,
    getNextPageParam: (last) => last.orders.nextCursor ?? undefined,
  });
}
