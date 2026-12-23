import type { ClientCreateBody, Role } from '@azauto/shared';
import { ROLE_PERMISSIONS, ROLE_SEGMENT, type Segment } from '@azauto/shared';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type QueryKey,
  type UseQueryResult,
} from '@tanstack/react-query';
import { api } from '@/api/client';
import type { ApiError } from '@/api/errors';
import { cleanParams } from '@/api/keys';
import { getActiveSegment, useSegment } from '@/app/segmentStore';
import { useFlatItems, useInfiniteList, type Page } from '@/lib/infinite';
import {
  clientKeys,
  clientStaffKeys,
  vehicleModelKeys,
  type ClientCountsFilters,
  type ClientListFilters,
} from '../keys';
import { parseClientsUrl } from './filters';
import type { AssignResult, ClientCard, ClientCounts, ClientListItem, TrashResult } from '../types';

/** 1.13.1 / F.5.4: mijozlar ro'yxati 20 tadan. */
export const CLIENTS_PAGE_SIZE = 20;
/** F.5.1: `clients` ro'yxatlari 15 s (socket bilan yangilanadi). */
export const CLIENTS_STALE_MS = 15_000;
/** F.5.1: mijoz kartasi 30 s. */
export const CLIENT_CARD_STALE_MS = 30_000;
/** Backend `clientIds` chegarasi (`clientIdsBody`, `clientAssignBody`: 1–500). */
export const BULK_MAX = 500;

export function useClientsList(filters: ClientListFilters) {
  const segment = useSegment();
  const query = useInfiniteList<ClientListItem>({
    queryKey: clientKeys.list(segment, filters),
    path: '/clients',
    filters,
    limit: CLIENTS_PAGE_SIZE,
    staleTime: CLIENTS_STALE_MS,
  });
  const items = useFlatItems(query.data);
  return { query, items };
}

/** Standart (URL'siz) `/clients` ro'yxat filtri — sahifa birinchi ochilganda aynan shu. */
export function defaultClientListFilters(): ClientListFilters {
  return { tab: parseClientsUrl(new URLSearchParams()).tab, q: undefined, ownerId: undefined };
}

/**
 * Menyu bandiga hover/oldindan yuklash: `/clients` birinchi sahifasi (kalit, sahifa hajmi va so'rov
 * `useClientsList` → `useInfiniteList` bilan bir xil).
 */
export function prefetchClientsList(qc: QueryClient): Promise<void> {
  const segment = getActiveSegment();
  if (!segment) return Promise.resolve();
  const filters = defaultClientListFilters();
  return qc.prefetchInfiniteQuery<
    Page<ClientListItem>,
    ApiError,
    Page<ClientListItem>,
    QueryKey,
    string | undefined
  >({
    queryKey: clientKeys.list(segment, filters),
    queryFn: ({ pageParam, signal }) =>
      api.get<Page<ClientListItem>>('/clients', {
        query: { ...cleanParams(filters), cursor: pageParam, limit: CLIENTS_PAGE_SIZE },
        signal,
      }),
    initialPageParam: undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: CLIENTS_STALE_MS,
  });
}

export function useClientCounts(
  filters: ClientCountsFilters,
): UseQueryResult<ClientCounts, ApiError> {
  const segment = useSegment();
  return useQuery<ClientCounts, ApiError>({
    queryKey: clientKeys.counts(segment, filters),
    queryFn: ({ signal }) => api.get<ClientCounts>('/clients/counts', { query: filters, signal }),
    staleTime: CLIENTS_STALE_MS,
    placeholderData: keepPreviousData,
  });
}

/** F.5.6: qator ustiga kelganda karta oldindan yuklanadi (javob shakli `GET /clients/:id`). */
export function prefetchClientCard(queryClient: QueryClient, id: string): void {
  void queryClient.prefetchQuery({
    queryKey: clientKeys.detail(id),
    queryFn: ({ signal }) => api.get<ClientCard>(`/clients/${id}`, { signal }),
    staleTime: CLIENT_CARD_STALE_MS,
  });
}

// --- Xodimlar (mas'ul filtri va tayinlash) ---

export type StaffMember = { id: string; name: string; role: Role; isActive: boolean };

const STAFF_PAGE_SIZE = 100;
const STAFF_MAX_PAGES = 20;

/** `GET /users` (max 100 tadan) — hammasi kursor bilan olinadi; faqat faollari. */
export function useClientStaff(enabled: boolean): UseQueryResult<StaffMember[], ApiError> {
  return useQuery<StaffMember[], ApiError>({
    queryKey: clientStaffKeys.all,
    queryFn: async ({ signal }) => {
      const out: StaffMember[] = [];
      let cursor: string | undefined;
      for (let i = 0; i < STAFF_MAX_PAGES; i++) {
        const page = await api.get<{ items: StaffMember[]; nextCursor: string | null }>('/users', {
          query: { limit: STAFF_PAGE_SIZE, cursor, isActive: true },
          signal,
        });
        out.push(...page.items);
        if (!page.nextCursor) break;
        cursor = page.nextCursor;
      }
      return out;
    },
    staleTime: 5 * 60_000,
    enabled,
  });
}

/**
 * Shu segment mijoziga mas'ul bo'la oladimi (backend `roleCanOwn`, 1.9.7): segment xodimi yoki
 * hamma mijozni ko'radigan xodim. Rol NOMI solishtirilmaydi — shared'dagi rol→segment/ruxsat
 * jadvallari. Yakuniy tekshiruv serverda (`CLIENT_OWNER_INVALID`).
 */
export function canOwnInSegment(role: Role, segment: Segment): boolean {
  return ROLE_SEGMENT[role] === segment || ROLE_PERMISSIONS[role].has('clients.readAll');
}

// --- Mashina modeli takliflari (5.4: «tayyor ro'yxatdan taklif») ---

export type VehicleModelOption = { id: string; make: string; model: string; name: string };

export function useVehicleModels(q: string, enabled: boolean) {
  return useQuery<VehicleModelOption[], ApiError>({
    queryKey: vehicleModelKeys.search(q),
    queryFn: async ({ signal }) =>
      (
        await api.get<{ items: VehicleModelOption[] }>('/vehicles/models', {
          query: q ? { q } : {},
          signal,
        })
      ).items,
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    enabled,
    meta: { silent: true },
  });
}

// --- Mutatsiyalar (F.5.5: optimistic EMAS; tugma band, server javobi kutiladi) ---

function useInvalidateClients() {
  const queryClient = useQueryClient();
  const segment = useSegment();
  return () => queryClient.invalidateQueries({ queryKey: clientKeys.all(segment) });
}

export function useCreateClient() {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateClients();
  return useMutation<ClientCard, ApiError, ClientCreateBody>({
    mutationFn: (body) => api.post<ClientCard>('/clients', { body }),
    onSuccess: (card) => queryClient.setQueryData(clientKeys.detail(card.id), card),
    onSettled: invalidate,
  });
}

export function useTrashClients() {
  const invalidate = useInvalidateClients();
  return useMutation<TrashResult, ApiError, string[]>({
    mutationFn: (clientIds) => api.post<TrashResult>('/clients/trash', { body: { clientIds } }),
    onSettled: invalidate,
  });
}

export type AssignInput = { clientIds: string[]; ownerId: string | null; reason: string };

export function useAssignClients() {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateClients();
  return useMutation<AssignResult, ApiError, AssignInput>({
    mutationFn: (body) => api.post<AssignResult>('/clients/assign', { body }),
    onSettled: async (_r, _e, input) => {
      for (const id of input.clientIds) {
        void queryClient.invalidateQueries({ queryKey: clientKeys.detail(id) });
      }
      await invalidate();
    },
  });
}

/** 1.13.4: joriy filtrlar bilan CSV (`api.download`); `cursor`/`limit` yuborilmaydi. */
export function useExportClients() {
  return useMutation<Blob, ApiError, ClientListFilters>({
    mutationFn: (filters) =>
      api.download('/clients/export.csv', {
        ...(filters.tab && filters.tab !== 'ALL' ? { tab: filters.tab } : {}),
        ...(filters.q ? { q: filters.q } : {}),
        ...(filters.ownerId ? { ownerId: filters.ownerId } : {}),
      }),
  });
}
