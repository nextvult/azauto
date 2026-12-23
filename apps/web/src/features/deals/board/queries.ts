import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  queryOptions,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import type { Segment } from '@azauto/shared';
import { getActiveSegment, useSegment } from '@/app/segmentStore';
import type { ApiError } from '@/api/errors';
import { errorMessage, isApiError } from '@/api/errors';
import { toast } from '@/ui';
import {
  changeDealStage,
  fetchBoard,
  fetchBoardColumn,
  fetchOwners,
  type OwnerOption,
} from '../api';
import { dealKeys, dealOwnerKeys } from '../keys';
import type { BoardColumnBlock, BoardFilters, BoardResponse, DealCardPage } from '../types';
import {
  cancelBoard,
  findCard,
  invalidateBoard,
  moveCard,
  patchCard,
  restoreBoard,
  snapshotBoard,
  type CacheSnapshot,
} from './cache';
import { filtersFromSearch } from './filters';

/** F.5.1: `deals/board` 15 s (socket bilan yangilanadi). */
export const BOARD_STALE_TIME_MS = 15_000;
/**
 * Socket hodisasi kelmaydigan o'zgarishlar (boshqa xodim o'zgartirgan summa, «Javob kerak»:
 * backend `deal.updated` yubormaguncha) uchun yumshatish: ochiq doska shu oraliqda fonda qayta
 * so'raladi (yashirin tabda so'ralmaydi). Javob bir xil bo'lsa structural sharing — qayta chizilmaydi.
 */
export const BOARD_POLL_MS = 60_000;
/** F.5.1: `GET /users` 60 s. */
const OWNERS_STALE_TIME_MS = 60_000;

/** Doska so'rovi (sahifa va oldindan yuklash AYNAN shu kalit/funksiyani ishlatadi). */
export function boardQueryOptions(segment: Segment, filters: BoardFilters) {
  return queryOptions<BoardResponse, ApiError>({
    queryKey: dealKeys.board(segment, filters),
    queryFn: ({ signal }) => fetchBoard(filters, signal),
    staleTime: BOARD_STALE_TIME_MS,
  });
}

export function useBoardQuery(filters: BoardFilters) {
  const segment = useSegment();
  return useQuery({
    ...boardQueryOptions(segment, filters),
    // Filtr o'zgarganda doska «yo'qolib qolmasin» (F.5.3).
    placeholderData: keepPreviousData,
    // Oynaga qaytganda doska har doim tekshiriladi (staleTime kutilmaydi): boshqa tabda
    // ishlab qaytgan xodim jonli kelmagan o'zgarishlarni darhol ko'radi.
    refetchOnWindowFocus: 'always',
    refetchInterval: BOARD_POLL_MS,
  });
}

/**
 * Menyu bandiga hover/oldindan yuklash: `/deals` ochilganda ishlatiladigan standart (filtrsiz) doska.
 * Segment hali tanlanmagan bo'lsa hech narsa qilmaydi.
 */
export function prefetchDealsBoard(qc: QueryClient): Promise<void> {
  const segment = getActiveSegment();
  if (!segment) return Promise.resolve();
  return qc.prefetchQuery(
    boardQueryOptions(segment, filtersFromSearch(new URLSearchParams(), false)),
  );
}

type ColumnData = InfiniteData<DealCardPage, string | undefined>;

/**
 * F.5.4 «Doska»: ustun pastiga yetganda shu ustun uchun `useInfiniteQuery` yoqiladi, birinchi
 * sahifa `initialData` sifatida board javobidan olinadi. Komponent faqat ustun ochilgach
 * o'rnatiladi — aks holda bo'sh query keshda paydo bo'lib `initialData` e'tiborsiz qolardi.
 */
export function useColumnPages(
  stageId: string,
  filters: BoardFilters,
  first: BoardColumnBlock,
  firstUpdatedAt: number,
) {
  const segment = useSegment();
  return useInfiniteQuery<
    DealCardPage,
    ApiError,
    ColumnData,
    readonly unknown[],
    string | undefined
  >({
    queryKey: dealKeys.stage(segment, stageId, filters),
    queryFn: ({ pageParam, signal }) =>
      fetchBoardColumn(stageId, { ...filters, cursor: pageParam }, signal),
    initialPageParam: undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    initialData: {
      pages: [{ items: first.items, nextCursor: first.nextCursor }],
      pageParams: [undefined],
    },
    initialDataUpdatedAt: firstUpdatedAt,
    staleTime: BOARD_STALE_TIME_MS,
  });
}

/** «Eskilar (N)»: 30 kundan eski murojaatlar (`old=true`), alohida query (F.5.4). */
export function useOldColumnPages(stageId: string, filters: BoardFilters) {
  const segment = useSegment();
  const params = { ...filters, old: true };
  return useInfiniteQuery<
    DealCardPage,
    ApiError,
    ColumnData,
    readonly unknown[],
    string | undefined
  >({
    queryKey: dealKeys.stage(segment, stageId, params),
    queryFn: ({ pageParam, signal }) =>
      fetchBoardColumn(stageId, { ...params, cursor: pageParam }, signal),
    initialPageParam: undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: BOARD_STALE_TIME_MS,
  });
}

export function useOwnersQuery(enabled: boolean) {
  return useQuery<OwnerOption[], ApiError>({
    queryKey: dealOwnerKeys.all,
    queryFn: ({ signal }) => fetchOwners(signal),
    staleTime: OWNERS_STALE_TIME_MS,
    enabled,
  });
}

type MoveVars = { dealId: string; toStageId: string };
type MoveContext = { previous: CacheSnapshot } | undefined;

/**
 * F.5.5: bosqichni o'zgartirish — optimistic. Xatoda rollback; 409 `CONFLICT` da yozuv qayta
 * olinadi va toast, avtomatik qayta yuborilmaydi. Muvaffaqiyatda yangi `version` keshga yoziladi.
 */
export function useStageMove() {
  const qc = useQueryClient();
  const segment = useSegment();
  return useMutation<unknown, ApiError, MoveVars, MoveContext>({
    meta: { silent: true },
    mutationFn: async ({ dealId, toStageId }) => {
      const loc = findCard(qc, segment, dealId);
      if (!loc) throw new Error('card not in cache');
      const deal = await changeDealStage(dealId, { stageId: toStageId, version: loc.card.version });
      patchCard(qc, segment, dealId, { version: deal.version });
      return deal;
    },
    onMutate: async ({ dealId, toStageId }) => {
      await cancelBoard(qc, segment);
      const previous = snapshotBoard(qc, segment);
      moveCard(qc, segment, dealId, toStageId);
      return { previous };
    },
    onError: async (error, _vars, ctx) => {
      if (ctx) restoreBoard(qc, ctx.previous);
      if (isApiError(error) && error.code === 'CONFLICT') {
        // Yangi version va holat serverdan keladi; foydalanuvchi amalni o'zi qayta bajaradi.
        await invalidateBoard(qc, segment);
      }
      toast.error(errorMessage(error));
    },
    onSettled: () => invalidateBoard(qc, segment),
  });
}
