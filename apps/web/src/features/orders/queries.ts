import type { Segment } from '@azauto/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import type { ApiError } from '@/api/errors';
import type { Page } from '@/lib/infinite';
import { ordersApi, type ClientDetail, type ClientOption } from './api';
import { orderKeys } from './keys';
import type { Catalog, Order, OrderMode } from './types';

export const modeSegment = (m: OrderMode): Segment => (m === 'wholesale' ? 'WHOLESALE' : 'RETAIL');

/**
 * Buyurtmalar ro'yxati (NAMUNA). Kesh o'chmaydi (`gcTime: Infinity`): sahifadan chiqib-qaytganda
 * lokal yaratilgan/o'zgartirilgan buyurtmalar saqlanib qoladi (serverga yozilmaydi).
 */
export function useOrders() {
  return useQuery<Order[], ApiError>({
    queryKey: orderKeys.list(),
    queryFn: ordersApi.list,
    staleTime: Infinity,
    gcTime: Infinity,
  });
}

/** Lokal o'zgartirishlar (namuna ustida): yangi buyurtma qo'shish va mavjudini yangilash. */
export function useOrderMutations() {
  const qc = useQueryClient();
  const add = useCallback(
    (order: Order) =>
      // Shu raqam allaqachon bor bo'lsa (ikki marta bosish) — ikkinchi nusxa qo'shilmaydi.
      qc.setQueryData<Order[]>(orderKeys.list(), (prev) =>
        prev?.some((o) => o.id === order.id) ? prev : [order, ...(prev ?? [])],
      ),
    [qc],
  );
  const update = useCallback(
    (id: string, fn: (o: Order) => Order) =>
      qc.setQueryData<Order[]>(orderKeys.list(), (prev) =>
        (prev ?? []).map((o) => (o.id === id ? fn(o) : o)),
      ),
    [qc],
  );
  return { add, update };
}

export function useCatalog() {
  return useQuery<Catalog, ApiError>({
    queryKey: orderKeys.catalog(),
    queryFn: ordersApi.catalog,
    staleTime: Infinity,
  });
}

/** Mijoz qidiruvi — HAQIQIY `GET /clients?q=` (eng ko'pi 5 ta). */
export function useClientSearch(term: string, segment: Segment, enabled: boolean) {
  return useQuery<Page<ClientOption>, ApiError>({
    queryKey: orderKeys.clientSearch(segment, term),
    queryFn: ({ signal }) => ordersApi.searchClients(term, segment, signal),
    enabled,
  });
}

/** Tanlangan mijozning mashinalari va mas'uli — HAQIQIY `GET /clients/:id`. */
export function useClientDetail(id: string | null, segment: Segment) {
  return useQuery<ClientDetail, ApiError>({
    queryKey: orderKeys.client(segment, id ?? ''),
    queryFn: ({ signal }) => ordersApi.client(id ?? '', segment, signal),
    enabled: !!id,
    staleTime: 60_000,
  });
}
