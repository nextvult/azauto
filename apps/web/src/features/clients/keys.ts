import type { ClientTab, Segment } from '@azauto/shared';
import { cleanParams } from '@/api/keys';

// F.5.2: mijozlar moduli key fabrikasi. Ro'yxat, sanoq va savat segmentga bog'liq (F.9.5).
// Karta key'lari (`detail` va uning bolalari) faqat `id` bilan: karta id bo'yicha yagona,
// segment almashganda esa `listPath` orqali ro'yxatga qaytiladi (F.9.5.3).

/** `GET /clients` filtrlari (URL'dagi holat bilan bir xil; `limit`/`cursor` key'ga kirmaydi). */
export type ClientListFilters = {
  tab?: ClientTab;
  q?: string;
  ownerId?: string;
};

/** `GET /clients/counts` filtrlari: tab kirmaydi (hamma tab sanog'i bitta so'rovda). */
export type ClientCountsFilters = Omit<ClientListFilters, 'tab'>;

/** `GET /clients/trash` filtrlari (hozircha bo'sh; kelajakdagi qidiruv uchun joy). */
export type ClientTrashFilters = Record<string, never>;

/** `GET /clients/:id/events` filtrlari. */
export type ClientEventsFilters = { limit?: number };

export const clientKeys = {
  all: (s: Segment) => ['clients', s] as const,
  lists: (s: Segment) => ['clients', s, 'list'] as const,
  list: (s: Segment, f: ClientListFilters) => ['clients', s, 'list', cleanParams(f)] as const,
  counts: (s: Segment, f: ClientCountsFilters) => ['clients', s, 'counts', cleanParams(f)] as const,
  trash: (s: Segment, f: ClientTrashFilters) => ['clients', s, 'trash', cleanParams(f)] as const,
  detail: (id: string) => ['clients', 'detail', id] as const,
  events: (id: string, f: ClientEventsFilters) =>
    ['clients', 'detail', id, 'events', cleanParams(f)] as const,
  vehicles: (id: string) => ['clients', 'detail', id, 'vehicles'] as const,
  complaints: (id: string) => ['clients', 'detail', id, 'complaints'] as const,
  productRequests: (id: string) => ['clients', 'detail', id, 'product-requests'] as const,
};

/** Mas'ul filtri va tayinlash oynasi uchun xodimlar (`GET /users`, `users.read|readBasic`). */
export const clientStaffKeys = {
  all: ['clients', 'staff'] as const,
};

/** Mashina modeli takliflari (`GET /vehicles/models?q=`, segmentdan mustaqil katalog). */
export const vehicleModelKeys = {
  search: (q: string) => ['vehicles', 'models', cleanParams({ q: q || undefined })] as const,
};
