import {
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import { api } from '@/api/client';
import { errorMessage, type ApiError } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { i18n } from '@/i18n';
import { useFlatItems, useInfiniteList, type Page } from '@/lib/infinite';
import { toast } from '@/ui';
import type { Segment } from '@azauto/shared';
import { paymentsKeys } from './keys';
import type { ClientOrderOption, Receipt, ReceiptListFilters } from './types';

/** Backend `receiptListQuery` standarti (A.5.2, F.5.4). */
export const RECEIPTS_PAGE_SIZE = 50;
/** «Chekni topish» oynasida birinchi sahifa yetarli. */
export const FIND_PAGE_SIZE = 20;
/** F.5.1: socket bilan yangilanadigan ro'yxat. */
const RECEIPTS_STALE_MS = 15_000;
/** Bog'lash tanlovi: mijozning bekor qilinmagan buyurtmalari (eng yangilari). */
export const CLIENT_ORDERS_LIMIT = 50;

export function useReceiptsList(filters: ReceiptListFilters) {
  const segment = useSegment();
  const query = useInfiniteList<Receipt>({
    queryKey: paymentsKeys.list(segment, filters),
    path: '/receipts',
    filters,
    limit: RECEIPTS_PAGE_SIZE,
    staleTime: RECEIPTS_STALE_MS,
    segment,
  });
  const items = useFlatItems(query.data);
  return { query, items };
}

/** «Chekni topish»: summaga `tol` ichida yaqin cheklar (4.11.4, `amount`). */
export function useFindReceipts(amount: string) {
  const segment = useSegment();
  return useQuery<Page<Receipt>, ApiError>({
    queryKey: paymentsKeys.find(segment, amount),
    queryFn: ({ signal }) =>
      api.get<Page<Receipt>>('/receipts', {
        query: { amount, limit: FIND_PAGE_SIZE },
        signal,
        segment,
      }),
    enabled: amount !== '',
    staleTime: RECEIPTS_STALE_MS,
  });
}

/**
 * Bog'lash uchun mijoz buyurtmalari: `GET /orders?clientId=&tab=ALL` (bekor qilinmaganlar, 4.8.7).
 * Backend 4.11.4 bo'yicha faqat shu mijozning bekor qilinmagan buyurtmasini qabul qiladi.
 */
export function useClientOrders(clientId: string | null, enabled: boolean) {
  const segment = useSegment();
  return useQuery<ClientOrderOption[], ApiError>({
    queryKey: paymentsKeys.clientOrders(segment, clientId ?? ''),
    queryFn: async ({ signal }) => {
      const page = await api.get<Page<ClientOrderOption>>('/orders', {
        query: { clientId, tab: 'ALL', limit: CLIENT_ORDERS_LIMIT },
        signal,
        segment,
      });
      return page.items.map(({ id, label, totalUzs, status }) => ({ id, label, totalUzs, status }));
    },
    enabled: enabled && !!clientId,
    staleTime: RECEIPTS_STALE_MS,
  });
}

/** Server javobidagi chekni hamma ro'yxat/qidiruv keshiga yozadi (sahifa qayta chizilishi shart emas). */
function writeReceipt(qc: QueryClient, segment: Segment, next: Receipt): void {
  qc.setQueriesData<InfiniteData<Page<Receipt>>>(
    { queryKey: paymentsKeys.lists(segment) },
    (old) =>
      old
        ? {
            ...old,
            pages: old.pages.map((p) => ({
              ...p,
              items: p.items.map((r) => (r.id === next.id ? next : r)),
            })),
          }
        : old,
  );
  qc.setQueriesData<Page<Receipt>>({ queryKey: paymentsKeys.finds(segment) }, (old) =>
    old ? { ...old, items: old.items.map((r) => (r.id === next.id ? next : r)) } : old,
  );
}

type ReceiptAction =
  | { kind: 'confirm'; receipt: Receipt }
  | { kind: 'unconfirm'; receipt: Receipt }
  | { kind: 'link'; receipt: Receipt; orderId: string | null };

/**
 * Tasdiqlash, tasdiqni bekor qilish va buyurtmaga bog'lash (4.11.4). Optimistic EMAS (F.5.5
 * ro'yxatida yo'q): tugma band, server javobi keshga yoziladi. 409 `CONFLICT` — avtomatik qayta
 * yuborilmaydi, yangi holat yuklanadi va toast (F.5.5).
 */
export function useReceiptAction() {
  const qc = useQueryClient();
  const segment = useSegment();
  return useMutation<Receipt, ApiError, ReceiptAction>({
    mutationFn: (a) => {
      const path = `/receipts/${a.receipt.id}`;
      if (a.kind === 'link') {
        return api.patch<Receipt>(path, {
          body: { orderId: a.orderId, version: a.receipt.version },
          segment,
        });
      }
      return api.post<Receipt>(`${path}/${a.kind}`, { segment });
    },
    onSuccess: (next, a) => {
      writeReceipt(qc, segment, next);
      if (a.kind === 'confirm') toast.success(i18n.t('payments:toast.confirmed'));
      else if (a.kind === 'unconfirm') toast.info(i18n.t('payments:toast.unconfirmed'));
      else if (next.order)
        toast.success(i18n.t('payments:toast.linked', { order: next.order.label }));
      else toast.success(i18n.t('payments:toast.unlinked'));
    },
    // FORBIDDEN toastini global ushlagich ham chiqaradi — bir xil matn takrorlanmaydi (toast).
    onError: (e) => toast.error(errorMessage(e)),
    // Promise qaytarilmaydi: aks holda mutatsiya ro'yxat qayta yuklanguncha `isPending` bo'lib
    // turadi va qatordagi yangi tugma (masalan «Bekor») shu vaqtgacha bosilmaydi — javob esa
    // allaqachon keshga yozilgan.
    onSettled: () => void qc.invalidateQueries({ queryKey: paymentsKeys.all(segment) }),
  });
}
