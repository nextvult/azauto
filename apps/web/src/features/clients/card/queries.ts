import type { Segment, VehicleInput } from '@azauto/shared';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useCallback } from 'react';
import { api } from '@/api/client';
import { isApiError, type ApiError } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { useFlatItems, useInfiniteList } from '@/lib/infinite';
import { clientKeys } from '../keys';
import type {
  ClientCard,
  ClientComplaint,
  ClientEvent,
  ClientProductRequest,
  ClientVehicle,
  TrashedClient,
} from '../types';
import {
  cardApi,
  type ComplaintCreate,
  type ComplaintResolve,
  type ProductRequestCreate,
  type ProductRequestResolve,
} from './api';
import { clientCardKeys } from './keys';
import type { CardStaff, DealView, MoveSegmentResult, VehicleModelSuggestion } from './types';

/** F.5.1: mijoz kartasi 30 s; tarix 60 s. */
const CARD_STALE_MS = 30_000;
const HISTORY_STALE_MS = 60_000;
const LOOKUP_STALE_MS = 5 * 60_000;
/** A.5.2 / F.5.4: tarix sahifasi 50. */
export const HISTORY_PAGE_SIZE = 50;

// ── Karta ────────────────────────────────────────────────────────────────────────────────────

export function useClientCardQuery(clientId: string): UseQueryResult<ClientCard, ApiError> {
  return useQuery<ClientCard, ApiError>({
    queryKey: clientKeys.detail(clientId),
    enabled: isClientId(clientId),
    queryFn: ({ signal }) => cardApi.get(clientId, { signal }),
    staleTime: CARD_STALE_MS,
    // Topilmadi / ruxsat yo'q holatini karta o'zi ko'rsatadi (global toast kerak emas).
    meta: { silent: true },
  });
}

/** `/clients/abc` kabi buzuq id — so'rovsiz darhol «topilmadi» (B-07). */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isClientId = (id: string): boolean => UUID_RE.test(id);

/** Karta 404 bo'lganda u qayerda ekani (B-05). */
export type CardWhereabouts =
  | { kind: 'merged'; to: string }
  | { kind: 'trashed' }
  | { kind: 'otherSegment'; segment: Segment }
  | { kind: 'none' };

/**
 * UUID dan keyingi qiymat (oxirgi 12 hex +1). Savat `id desc` tartibida va `cursor` dan KICHIK id'lar
 * qaytadi (`clients.admin.ts listTrash`), shuning uchun `cursor = keyingi(id), limit = 1` aynan shu
 * kartani beradi. Oxiri `fff…` bo'lsa `null` (chegaradan oshmaymiz).
 */
export function nextUuid(id: string): string | null {
  const tail = id.slice(-12);
  if (/^f{12}$/i.test(tail)) return null;
  const next = (BigInt(`0x${tail}`) + 1n).toString(16).padStart(12, '0');
  return id.slice(0, -12) + next;
}

/**
 * B-05: 404 kartaning taqdiri. Tartib: (1) backend `details.mergedIntoId` bersa — o'sha; (2) savatni
 * ko'ra oladigan (`clients.trash`) — savatdan shu yozuv (birlashtirilgan → asosiy karta); (3) bo'lim
 * almashtira oladigan — ikkinchi bo'limdan so'raladi. Hech biri bo'lmasa — oddiy «topilmadi»
 * (noo'rin «… bo'limida qidirish» tugmasi chiqmaydi).
 */
export function useCardWhereabouts(
  clientId: string,
  error: ApiError | null,
  opts: { canTrash: boolean; otherSegment: Segment | null },
): UseQueryResult<CardWhereabouts, ApiError> {
  const notFound = error?.status === 404;
  return useQuery<CardWhereabouts, ApiError>({
    queryKey: [...clientKeys.detail(clientId), 'whereabouts', opts] as const,
    enabled: notFound,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    meta: { silent: true },
    queryFn: async ({ signal }) => {
      const merged = (error?.details as { mergedIntoId?: unknown } | undefined)?.mergedIntoId;
      if (typeof merged === 'string' && isClientId(merged)) return { kind: 'merged', to: merged };
      const cursor = nextUuid(clientId);
      if (opts.canTrash && cursor) {
        const page = await api
          .get<{ items: TrashedClient[] }>('/clients/trash', {
            query: { limit: 1, cursor },
            signal,
          })
          .catch(() => null);
        const row = page?.items[0];
        if (row?.id === clientId) {
          return row.mergedIntoId ? { kind: 'merged', to: row.mergedIntoId } : { kind: 'trashed' };
        }
      }
      if (opts.otherSegment) {
        const found = await api
          .get<ClientCard>(`/clients/${clientId}`, { segment: opts.otherSegment, signal })
          .catch(() => null);
        if (found && found.segment === opts.otherSegment) {
          return { kind: 'otherSegment', segment: opts.otherSegment };
        }
      }
      return { kind: 'none' };
    },
  });
}

/** Kartani serverdan majburan qayta olib keshga yozadi (409, F.11.5.2). */
export function refetchClientCard(qc: QueryClient, clientId: string): Promise<ClientCard> {
  return qc.fetchQuery({
    queryKey: clientKeys.detail(clientId),
    queryFn: ({ signal }) => cardApi.get(clientId, { signal }),
    staleTime: 0,
  });
}

/** Mutatsiyadan keyin (F.5.2.1): karta (tarix, shikoyat, so'rovlar ham — prefiks) va ro'yxatlar. */
export function useInvalidateCard(clientId: string, opts: { deals?: boolean } = {}) {
  const qc = useQueryClient();
  const segment = useSegment();
  const deals = opts.deals ?? false;
  return useCallback(
    () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: clientKeys.detail(clientId) }),
        qc.invalidateQueries({ queryKey: clientKeys.all(segment) }),
        deals ? qc.invalidateQueries({ queryKey: clientCardKeys.dealsAll(segment) }) : null,
      ]).then(() => undefined),
    [qc, clientId, segment, deals],
  );
}

function patchCard(qc: QueryClient, clientId: string, fn: (c: ClientCard) => ClientCard): void {
  qc.setQueryData<ClientCard>(clientKeys.detail(clientId), (c) => (c ? fn(c) : c));
}

const isConflict = (e: unknown) => isApiError(e) && e.status === 409 && e.code === 'CONFLICT';

type CardContext = { previous: ClientCard | undefined };

/**
 * ★ belgisi (1.14.4) — optimistic (F.5.5). 409 `CONFLICT` da yangi holat olingach **bir marta**
 * qayta yuboriladi (F.5.5.4: mustaqil kichik maydon, niyat aniq).
 */
export function useStarMutation(clientId: string) {
  const qc = useQueryClient();
  const invalidate = useInvalidateCard(clientId);
  const setStarred = (on: boolean) => patchCard(qc, clientId, (c) => ({ ...c, starred: on }));
  return useMutation<void, ApiError, boolean, CardContext>({
    mutationFn: async (on) => {
      const call = () => (on ? cardApi.star(clientId) : cardApi.unstar(clientId));
      try {
        await call();
      } catch (err) {
        if (!isConflict(err)) throw err;
        await refetchClientCard(qc, clientId).catch(() => undefined);
        setStarred(on);
        await call();
      }
    },
    onMutate: async (on) => {
      await qc.cancelQueries({ queryKey: clientKeys.detail(clientId), exact: true });
      const previous = qc.getQueryData<ClientCard>(clientKeys.detail(clientId));
      setStarred(on);
      return { previous };
    },
    onError: (_err, _on, ctx) => {
      if (ctx?.previous) qc.setQueryData(clientKeys.detail(clientId), ctx.previous);
    },
    onSettled: () => invalidate(),
  });
}

/** Segmentga ko'chirish (1.14.5) — optimistic emas (F.5.5): ikkala segment ro'yxatlari bekor. */
/**
 * `onMoved` — hook darajasida: o'tkazgan xodimning o'zida `client.segment_moved` hodisasi javobdan
 * oldin kelib karta yopilsa ham (komponent o'chadi) chaqiriladi (jonli sinov Y1).
 */
export function useMoveSegmentMutation(clientId: string, onMoved?: (to: Segment) => void) {
  const qc = useQueryClient();
  const segment = useSegment();
  return useMutation<MoveSegmentResult, ApiError, Segment>({
    mutationFn: (to) => cardApi.moveSegment(clientId, to),
    onSuccess: (_r, to) => onMoved?.(to),
    onSettled: (_r, _e, to) =>
      Promise.all(
        [segment, to].flatMap((s) => [
          qc.invalidateQueries({ queryKey: clientKeys.all(s) }),
          qc.invalidateQueries({ queryKey: clientCardKeys.dealsAll(s) }),
        ]),
      ),
  });
}

// ── Mashinalar ───────────────────────────────────────────────────────────────────────────────

export function useAddVehicleMutation(clientId: string) {
  const invalidate = useInvalidateCard(clientId);
  return useMutation<ClientVehicle, ApiError, VehicleInput>({
    mutationFn: (body) => cardApi.addVehicle(clientId, body),
    onSettled: () => invalidate(),
  });
}

export function useDeleteVehicleMutation(clientId: string) {
  const invalidate = useInvalidateCard(clientId, { deals: true });
  return useMutation<void, ApiError, string>({
    mutationFn: (vehicleId) => cardApi.deleteVehicle(vehicleId),
    onSettled: () => invalidate(),
  });
}

/** Model takliflari (1.4.4): `term` allaqachon debounce va ≥ 2 belgi (F.5.3). */
export function useVehicleModelsQuery(term: string, enabled: boolean) {
  return useQuery<VehicleModelSuggestion[], ApiError>({
    queryKey: clientCardKeys.vehicleModels(term),
    queryFn: async ({ signal }) => (await cardApi.vehicleModels(term, { signal })).items,
    enabled,
    staleTime: LOOKUP_STALE_MS,
    meta: { silent: true },
  });
}

// ── Shikoyatlar va tovar so'rovlari ─────────────────────────────────────────────────────────

export function useComplaintsQuery(clientId: string) {
  return useQuery<ClientComplaint[], ApiError>({
    queryKey: clientKeys.complaints(clientId),
    queryFn: async ({ signal }) => (await cardApi.complaints(clientId, { signal })).items,
    staleTime: CARD_STALE_MS,
  });
}

export function useCreateComplaintMutation(clientId: string) {
  const invalidate = useInvalidateCard(clientId);
  return useMutation<ClientComplaint, ApiError, ComplaintCreate>({
    mutationFn: (body) => cardApi.createComplaint(clientId, body),
    onSettled: () => invalidate(),
  });
}

export function useResolveComplaintMutation(clientId: string) {
  const invalidate = useInvalidateCard(clientId);
  return useMutation<ClientComplaint, ApiError, { id: string; body: ComplaintResolve }>({
    mutationFn: ({ id, body }) => cardApi.resolveComplaint(id, body),
    onSettled: () => invalidate(),
  });
}

export function useProductRequestsQuery(clientId: string) {
  return useQuery<ClientProductRequest[], ApiError>({
    queryKey: clientKeys.productRequests(clientId),
    queryFn: async ({ signal }) => (await cardApi.productRequests(clientId, { signal })).items,
    staleTime: CARD_STALE_MS,
  });
}

export function useCreateProductRequestMutation(clientId: string) {
  const invalidate = useInvalidateCard(clientId);
  return useMutation<ClientProductRequest, ApiError, ProductRequestCreate>({
    mutationFn: (body) => cardApi.createProductRequest(clientId, body),
    onSettled: () => invalidate(),
  });
}

export function useResolveProductRequestMutation(clientId: string) {
  const invalidate = useInvalidateCard(clientId);
  return useMutation<ClientProductRequest, ApiError, { id: string; body: ProductRequestResolve }>({
    mutationFn: ({ id, body }) => cardApi.resolveProductRequest(id, body),
    onSettled: () => invalidate(),
  });
}

// ── Tarix (1.14.6, `clients.history`) ───────────────────────────────────────────────────────

export function useClientEvents(clientId: string, enabled: boolean) {
  const query = useInfiniteList<ClientEvent>({
    queryKey: clientKeys.events(clientId, { limit: HISTORY_PAGE_SIZE }),
    path: `/clients/${clientId}/events`,
    limit: HISTORY_PAGE_SIZE,
    enabled,
    staleTime: HISTORY_STALE_MS,
  });
  const items = useFlatItems(query.data);
  return { query, items };
}

export function useCardStaffQuery(enabled: boolean) {
  return useQuery<CardStaff[], ApiError>({
    queryKey: clientCardKeys.staff,
    queryFn: ({ signal }) => cardApi.staff({ signal }),
    enabled,
    staleTime: LOOKUP_STALE_MS,
    meta: { silent: true },
  });
}

// ── Murojaat amallari (1.7, 1.9.2) ──────────────────────────────────────────────────────────

/**
 * Optimistic EMAS amallar (F.5.5): `accept`, `win`, `lose`, `spam`, `reopen`, bosqich, `mark-unread`.
 * Tugma `isPending` bilan band; natijadan keyin karta, ro'yxatlar va doska bekor qilinadi.
 */
export function useDealAction<V>(clientId: string, run: (v: V) => Promise<DealView>) {
  const invalidate = useInvalidateCard(clientId, { deals: true });
  return useMutation<DealView, ApiError, V>({
    mutationFn: run,
    onSettled: () => invalidate(),
  });
}

type SelectVehicle = { dealId: string; vehicleId: string | null; version: number };

/** Mashina tanlash (1.7.6) — optimistic (F.5.5); 409 da rollback + qayta olish, qayta yuborilmaydi. */
export function useSelectDealVehicleMutation(clientId: string) {
  const qc = useQueryClient();
  const invalidate = useInvalidateCard(clientId, { deals: true });
  return useMutation<DealView, ApiError, SelectVehicle, CardContext>({
    mutationFn: ({ dealId, vehicleId, version }) =>
      cardApi.patchDeal(dealId, { vehicleId, version }),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: clientKeys.detail(clientId), exact: true });
      const previous = qc.getQueryData<ClientCard>(clientKeys.detail(clientId));
      patchCard(qc, clientId, (c) =>
        c.activeDeal ? { ...c, activeDeal: { ...c.activeDeal, vehicleId: v.vehicleId } } : c,
      );
      return { previous };
    },
    onError: (_err, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(clientKeys.detail(clientId), ctx.previous);
    },
    onSettled: () => invalidate(),
  });
}
