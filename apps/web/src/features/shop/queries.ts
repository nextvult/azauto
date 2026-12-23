import {
  shopAdminOrdersResponse,
  type Segment,
  type ShopAdminOrder,
  type ShopOrderStatusCode,
} from '@azauto/shared';
import { useMutation, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { isApiError, type ApiError } from '@/api/errors';
import { settingsKeys } from '@/api/keys';
import { useSegment } from '@/app/segmentStore';
import { useFlatItems, useInfiniteList, type Page } from '@/lib/infinite';
import * as api from './api';
import { shopKeys, type ShopOrderFilters } from './keys';

/** Backend `shopAdminOrdersQuery` standarti. */
export const SHOP_ORDERS_PAGE = 50;

export function useShopOrders(filters: ShopOrderFilters) {
  const segment = useSegment();
  const query = useInfiniteList<ShopAdminOrder>({
    queryKey: shopKeys.orders(segment, filters),
    path: '/shop/admin/orders',
    filters,
    limit: SHOP_ORDERS_PAGE,
    segment,
    schema: shopAdminOrdersResponse,
    staleTime: 15_000,
  });
  return { query, items: useFlatItems(query.data) };
}

export function useShopOrder(id: string | null) {
  const segment = useSegment();
  return useQuery({
    queryKey: shopKeys.order(segment, id ?? ''),
    queryFn: ({ signal }) => api.fetchOrder(segment, id ?? '', signal),
    enabled: id !== null,
  });
}

/** Holat o'zgarishi (8.3.5 jadvali, `version`); 409 da ro'yxat va buyurtma qayta olinadi. */
export function useSetOrderStatus() {
  const segment = useSegment();
  const qc = useQueryClient();
  return useMutation<
    ShopAdminOrder,
    ApiError,
    { id: string; status: ShopOrderStatusCode; version: number }
  >({
    mutationFn: ({ id, ...body }) => api.setOrderStatus(segment, id, body),
    onSuccess: (order) => {
      qc.setQueryData(shopKeys.order(segment, order.id), order);
      qc.setQueriesData<InfiniteData<Page<ShopAdminOrder>>>(
        { queryKey: shopKeys.ordersAll(segment) },
        (data) =>
          data && {
            ...data,
            pages: data.pages.map((p) => ({
              ...p,
              items: p.items.map((o) => (o.id === order.id ? order : o)),
            })),
          },
      );
    },
    onError: (e, v) => {
      if (isApiError(e) && (e.code === 'CONFLICT' || e.code === 'SHOP_ORDER_INVALID_TRANSITION')) {
        void qc.invalidateQueries({ queryKey: shopKeys.order(segment, v.id) });
        void qc.invalidateQueries({ queryKey: shopKeys.root });
      }
    },
  });
}

export function useBanners() {
  return useQuery({
    queryKey: shopKeys.banners,
    queryFn: ({ signal }) => api.fetchBanners(signal),
  });
}

export function useBannerMutations() {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: shopKeys.banners });
  return {
    upload: useMutation({ mutationFn: (file: File) => api.uploadBannerImage(file) }),
    create: useMutation({ mutationFn: api.createBanner, onSettled: done }),
    patch: useMutation({
      mutationFn: (v: { id: string; body: Parameters<typeof api.patchBanner>[1] }) =>
        api.patchBanner(v.id, v.body),
      onSettled: done,
    }),
    remove: useMutation({ mutationFn: (id: string) => api.deleteBanner(id), onSettled: done }),
  };
}

/** `GET /clients/:id/shop-account`: hisob yo'q — `404 NOT_FOUND` → `null`. */
export function useShopAccount(clientId: string, enabled: boolean) {
  const segment = useSegment();
  return useQuery({
    queryKey: shopKeys.account(segment, clientId),
    queryFn: async ({ signal }) => {
      try {
        return await api.fetchAccount(segment, clientId, signal);
      } catch (e) {
        if (isApiError(e) && e.status === 404 && e.code === 'NOT_FOUND') return null;
        throw e;
      }
    },
    enabled,
    meta: { silent: true },
  });
}

export function useShopAccountMutations(clientId: string) {
  const segment = useSegment();
  const qc = useQueryClient();
  const key = shopKeys.account(segment, clientId);
  return {
    save: useMutation({
      mutationFn: (body: Parameters<typeof api.putAccount>[2]) =>
        api.putAccount(segment, clientId, body),
      onSuccess: (a) => qc.setQueryData(key, a),
    }),
    remove: useMutation({
      mutationFn: () => api.deleteAccount(segment, clientId),
      onSettled: () => qc.invalidateQueries({ queryKey: key }),
    }),
  };
}

export function useShopSettings(segment: Segment, enabled = true) {
  return useQuery({
    queryKey: shopKeys.settings(segment),
    queryFn: ({ signal }) => api.fetchSettings(segment, signal),
    enabled,
  });
}

export function useSaveShopSettings(segment: Segment) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (items: readonly api.SettingChange[]) => api.saveSettings(segment, items),
    onSuccess: () => qc.invalidateQueries({ queryKey: settingsKeys.all }),
  });
}
