import type { Segment } from '@azauto/shared';
import { api } from '@/api/client';
import type { Page } from '@/lib/infinite';
import { DEMO_CATALOG, DEMO_ORDERS } from './demo';
import type { Catalog, Order } from './types';

/** Mijoz qidiruvi natijasi (`GET /clients`, haqiqiy API). */
export type ClientOption = {
  id: string;
  number: number;
  name: string;
  primaryPhone: string | null;
  ownerName: string | null;
  channel: string | null;
};

/** Mijoz kartasidan kerakli qism (`GET /clients/:id`). */
export type ClientDetail = {
  id: string;
  number: number;
  name: string;
  phones: { e164: string; isPrimary?: boolean }[];
  vehicles: { id: string; model: string; year: number | null }[];
  owner: { id: string; name: string } | null;
  wholesaleProfile: { shopName: string | null; priceType: string | null } | null;
};

export const ordersApi = {
  /** NAMUNA: backendda buyurtmalar moduli yo'q — nusxa qaytariladi (kesh ichida o'zgartiriladi). */
  list: (): Promise<Order[]> => Promise.resolve(structuredClone(DEMO_ORDERS)),
  /** NAMUNA: katalog, ombor qoldig'i, kurs (1C) — backendda yo'q. */
  catalog: (): Promise<Catalog> => Promise.resolve(DEMO_CATALOG),
  searchClients: (q: string, segment: Segment, signal?: AbortSignal) =>
    api.get<Page<ClientOption>>('/clients', { query: { q, limit: 5 }, segment, signal }),
  client: (id: string, segment: Segment, signal?: AbortSignal) =>
    api.get<ClientDetail>(`/clients/${id}`, { segment, signal }),
};
