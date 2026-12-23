import type { Segment } from '@azauto/shared';
import { api } from '@/api/client';
import { cleanParams } from '@/api/keys';
import type { Page } from '@/lib/infinite';
import type {
  ClientDetail,
  ClientPurchases,
  ClientOption,
  CurrentRate,
  InvoiceCreateResponse,
  Order,
  OrderCounts,
  OrderCreateBody,
  OrderPreview,
  ParsedLine,
  Product,
  ProductFacets,
  ProductFilters,
  StageChangeBody,
  StageChangeResponse,
  VehicleTree,
  Warehouse,
  WholesaleColumn,
} from './types';

// 4-modul API chaqiruvlari (apps/api/src/modules/sales/sales.routes.ts). Komponentlar bularni faqat
// hook'lar orqali chaqiradi (F.5.3). `X-Segment` ni client o'zi qo'yadi (F.9.3).

const orderPath = (id: string, action?: string) =>
  `/orders/${encodeURIComponent(id)}${action ? `/${action}` : ''}`;

export const ordersApi = {
  counts: (q: string | undefined, signal?: AbortSignal) =>
    api.get<OrderCounts>('/orders/counts', { query: cleanParams({ q }), signal }),
  get: (id: string, signal?: AbortSignal) => api.get<Order>(orderPath(id), { signal }),
  preview: (body: OrderCreateBody, signal?: AbortSignal) =>
    api.post<OrderPreview>('/orders/preview', { body, signal, userAction: false }),
  /** 4.8.1: `Idempotency-Key` majburiy; qayta yuborishda (aloqa uzilganda) o'sha kalit. */
  create: (body: OrderCreateBody, idempotencyKey: string) =>
    api.post<Order>('/orders', { body, idempotencyKey }),
  deliver: (id: string, version: number) =>
    api.post<Order>(orderPath(id, 'deliver'), { body: { version } }),
  cancel: (id: string, body: { reason: string; version: number }) =>
    api.post<Order>(orderPath(id, 'cancel'), { body }),
  patch: (id: string, body: { note?: string | null; version: number }) =>
    api.patch<Order>(orderPath(id), { body }),

  // Optom (4.9)
  parseList: (body: { text: string; clientId: string }) =>
    api.post<{ lines: ParsedLine[] }>('/orders/wholesale/parse-list', { body }),
  board: (q: string, includePaid: boolean, signal?: AbortSignal) =>
    api.get<{ columns: WholesaleColumn[] }>('/orders/wholesale/board', {
      query: cleanParams({ q: q || undefined, includePaid: includePaid || undefined }),
      signal,
    }),
  changeStage: (id: string, body: StageChangeBody) =>
    api.post<StageChangeResponse>(orderPath(id, 'wholesale-stage'), { body }),
  readyMessage: (id: string, signal?: AbortSignal) =>
    api.get<{ text: string; canSend: boolean }>(orderPath(id, 'ready-message'), { signal }),
  addPayment: (
    id: string,
    body: { method: string; amount: string; firmCode?: string | null; version: number },
  ) => api.post<Order>(orderPath(id, 'payments'), { body }),
  voidPayment: (id: string, paymentId: string, version: number) =>
    api.post<Order>(`${orderPath(id, 'payments')}/${encodeURIComponent(paymentId)}/void`, {
      body: { version },
    }),

  /** Mijoz kartasidagi «Xaridlar» (4.16.1). */
  purchases: (clientId: string, cursor: string | undefined, signal?: AbortSignal) =>
    api.get<ClientPurchases>(`/clients/${encodeURIComponent(clientId)}/purchases`, {
      query: cleanParams({ cursor, limit: 30 }),
      signal,
    }),

  // Online to'lov (4.10)
  createInvoices: (id: string, amountUzs: string) =>
    api.post<InvoiceCreateResponse>(orderPath(id, 'invoices'), { body: { amountUzs } }),
  shareText: (id: string, groupId: string) =>
    api.get<{ text: string }>(orderPath(id, 'invoices/share-text'), { query: { groupId } }),

  // Tovar va ma'lumotnomalar (4.5, 4.4)
  products: (f: ProductFilters, signal?: AbortSignal) =>
    api.get<Page<Product>>('/products', { query: { ...cleanParams(f), limit: 30 }, signal }),
  facets: (q: string, signal?: AbortSignal) =>
    api.get<ProductFacets>('/products/facets', {
      query: cleanParams({ q: q || undefined }),
      signal,
    }),
  vehicleTree: (signal?: AbortSignal) => api.get<VehicleTree>('/products/vehicle-tree', { signal }),
  warehouses: (signal?: AbortSignal) =>
    api.get<{ items: Warehouse[] }>('/warehouses', { signal }).then((r) => r.items),
  rate: (signal?: AbortSignal) => api.get<CurrentRate>('/exchange-rates/current', { signal }),

  // Mijoz (1-modul)
  searchClients: (q: string, segment: Segment, signal?: AbortSignal) =>
    api.get<Page<ClientOption>>('/clients', { query: { q, limit: 5 }, segment, signal }),
  client: (id: string, segment: Segment, signal?: AbortSignal) =>
    api.get<ClientDetail>(`/clients/${encodeURIComponent(id)}`, { segment, signal }),
};
