import type { Segment } from '@azauto/shared';
import { cleanParams } from '@/api/keys';
import type { ReceiptListFilters } from './types';

// F.5.2: cheklar segmentga bog'liq (F.9.5). Tartib: ['payments', segment, tur, ...].
export const paymentsKeys = {
  /** Hamma to'lovlar keshi (socket hodisasida segment yo'q — prefiks). */
  root: ['payments'] as const,
  all: (s: Segment) => ['payments', s] as const,
  /** `GET /receipts` — kursorli ro'yxat (F.5.4). */
  list: (s: Segment, filters: ReceiptListFilters) =>
    ['payments', s, 'list', cleanParams(filters)] as const,
  lists: (s: Segment) => ['payments', s, 'list'] as const,
  /** «Chekni topish» oynasi: `GET /receipts?amount=` birinchi sahifasi. */
  find: (s: Segment, amount: string) => ['payments', s, 'find', amount] as const,
  finds: (s: Segment) => ['payments', s, 'find'] as const,
  /** `GET /orders?clientId=` — chekni bog'lash uchun mijoz buyurtmalari. */
  clientOrders: (s: Segment, clientId: string) =>
    ['payments', s, 'clientOrders', clientId] as const,
};
