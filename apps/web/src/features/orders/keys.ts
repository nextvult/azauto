import type { Segment } from '@azauto/shared';
import { cleanParams } from '@/api/keys';
import type { OrderCreateBody, OrderListFilters, ProductFilters } from './types';

// F.5.2: 4-modul key'lari. Buyurtmalar segmentga bog'liq (F.9.5, 4.3): admin segmentni almashtirganda
// boshqa segment keshi ko'rinmaydi. Tartib: ['orders', segment, tur, ...]. `all(s)` — prefiks.
export const orderKeys = {
  root: ['orders'] as const,
  all: (s: Segment) => ['orders', s] as const,
  /** `GET /orders` (kursorli, F.5.4). */
  list: (s: Segment, f: OrderListFilters) => ['orders', s, 'list', cleanParams(f)] as const,
  lists: (s: Segment) => ['orders', s, 'list'] as const,
  /** `GET /orders/counts` */
  counts: (s: Segment, q: string | undefined) => ['orders', s, 'counts', q ?? ''] as const,
  countsAll: (s: Segment) => ['orders', s, 'counts'] as const,
  /** `GET /orders/:id` */
  detail: (s: Segment, id: string) => ['orders', s, 'detail', id] as const,
  /** `POST /orders/preview` — saqlamaydi, tana kalitda. */
  preview: (s: Segment, body: OrderCreateBody) => ['orders', s, 'preview', body] as const,
  /** `GET /orders/wholesale/board` */
  board: (s: Segment, q: string, includePaid: boolean) =>
    ['orders', s, 'board', q, includePaid] as const,
  boards: (s: Segment) => ['orders', s, 'board'] as const,
  /** `GET /orders/:id/ready-message` */
  readyMessage: (s: Segment, id: string) => ['orders', s, 'ready-message', id] as const,

  /** `GET /clients/:id/purchases` — mijoz kartasidagi «Xaridlar» (4.16.1). */
  purchases: (s: Segment, clientId: string) => ['orders', s, 'purchases', clientId] as const,
  purchasesAll: (s: Segment) => ['orders', s, 'purchases'] as const,

  // Tovar va ma'lumotnomalar (4.5): narx mijozga va segmentga bog'liq.
  products: (s: Segment, f: ProductFilters) => ['orders', s, 'products', cleanParams(f)] as const,
  productsAll: (s: Segment) => ['orders', s, 'products'] as const,
  facets: (q: string) => ['orders', 'facets', q] as const,
  vehicleTree: ['orders', 'vehicle-tree'] as const,
  warehouses: ['orders', 'warehouses'] as const,
  rate: ['orders', 'rate'] as const,

  // Mijoz (1-modul API'si, buyurtma oynasi uchun).
  clientSearch: (s: Segment, q: string) => ['orders', s, 'client-search', q] as const,
  client: (s: Segment, id: string) => ['orders', s, 'client', id] as const,
};
