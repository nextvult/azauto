import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { errorMessage, isApiError, type ApiError } from '@/api/errors';
import { getActiveSegment, useSegment } from '@/app/segmentStore';
import { usePermission } from '@/auth/usePermission';
import { toast } from '@/ui';
import { tasksApi } from './api';
import {
  moveInBoard,
  removeFromBoard,
  removeFromPages,
  restoreSnapshot,
  snapshotTaskLists,
  updateBoards,
  updateColumns,
  type Snapshot,
} from './cache';
import { taskKeys } from './keys';
import type {
  ClientOption,
  ClientTasks,
  TaskBoard,
  TaskBulkResult,
  TaskCompleteResult,
  TaskCounts,
  TaskDetail,
  TaskFilters,
  TaskOwnerOption,
  TaskSaveResult,
} from './types';
import type {
  Segment,
  TaskBulkBody,
  TaskCompleteBody,
  TaskCreateBody,
  TaskPatchBody,
} from '@azauto/shared';

/** Ro'yxat tez-tez o'zgaradi, lekin jonli yangilanish socket orqali: F.5.1 standarti (30 s). */
export const BOARD_PAGE_SIZE = 20;
export const DONE_PAGE_SIZE = 50;

function boardQuery(segment: Segment, filters: TaskFilters) {
  return {
    queryKey: taskKeys.board(segment, filters),
    queryFn: ({ signal }: { signal: AbortSignal }) => tasksApi.board(filters, signal),
  };
}

export function useTaskBoard(filters: TaskFilters): UseQueryResult<TaskBoard, ApiError> {
  const segment = useSegment();
  return useQuery<TaskBoard, ApiError>({
    ...boardQuery(segment, filters),
    placeholderData: keepPreviousData,
  });
}

/**
 * `/tasks` doskasini oldindan yuklash (menyu bandiga hover/idle): sahifa standart filtr bilan
 * (`{}` — URL'da filtr yo'q) AYNAN shu kalitni ishlatadi, shuning uchun ochilganda darhol chiziladi.
 */
export function prefetchTasksBoard(qc: QueryClient): Promise<void> {
  const segment = getActiveSegment();
  if (!segment) return Promise.resolve();
  return qc.prefetchQuery(boardQuery(segment, {}));
}

export function useTaskCounts(
  filters: Pick<TaskFilters, 'ownerId' | 'q'>,
): UseQueryResult<TaskCounts, ApiError> {
  const segment = useSegment();
  return useQuery<TaskCounts, ApiError>({
    queryKey: taskKeys.counts(segment, filters),
    queryFn: ({ signal }) => tasksApi.counts(filters, signal),
    placeholderData: keepPreviousData,
  });
}

export function useTask(taskId: string | undefined): UseQueryResult<TaskDetail, ApiError> {
  const segment = useSegment();
  return useQuery<TaskDetail, ApiError>({
    queryKey: taskKeys.detail(segment, taskId ?? ''),
    queryFn: ({ signal }) => tasksApi.get(taskId ?? '', signal),
    enabled: !!taskId,
  });
}

/** Mijoz kartasi uchun (3.11.3). */
export function useClientTasks(
  clientId: string | undefined,
  enabled = true,
): UseQueryResult<ClientTasks, ApiError> {
  const segment = useSegment();
  return useQuery<ClientTasks, ApiError>({
    queryKey: taskKeys.client(segment, clientId ?? ''),
    queryFn: ({ signal }) => tasksApi.clientTasks(clientId ?? '', signal),
    enabled: enabled && !!clientId,
  });
}

/** Egasini tanlash ro'yxati. Ruxsat bo'lmasa so'rov ketmaydi (server standart egani tanlaydi). */
export function useTaskOwners(): {
  query: UseQueryResult<TaskOwnerOption[], ApiError>;
  canPick: boolean;
} {
  const segment = useSegment();
  const basic = usePermission('users.readBasic');
  const full = usePermission('users.read');
  const canPick = basic || full;
  const query = useQuery<TaskOwnerOption[], ApiError>({
    queryKey: taskKeys.owners(segment),
    queryFn: ({ signal }) => tasksApi.owners(signal),
    staleTime: 5 * 60_000,
    enabled: canPick,
  });
  return { query, canPick };
}

export function useClientSearch(term: string, enabled: boolean) {
  const segment = useSegment();
  return useQuery<{ items: ClientOption[] }, ApiError>({
    queryKey: taskKeys.clientSearch(segment, term),
    queryFn: ({ signal }) => tasksApi.searchClients(term, signal),
    enabled,
  });
}

/** Mijoz nomi (ommaviy natija): topilmasa/ruxsat bo'lmasa xato — qayta urinilmaydi. */
export function useClientName(clientId: string, enabled: boolean) {
  const segment = useSegment();
  return useQuery<Pick<ClientOption, 'id' | 'number' | 'name'>, ApiError>({
    queryKey: taskKeys.clientName(segment, clientId),
    queryFn: ({ signal }) => tasksApi.clientName(clientId, signal),
    enabled,
    retry: false,
    staleTime: 5 * 60_000,
  });
}

/** Vazifa o'zgargach: doska, sanoq, ro'yxat, karta, mijoz bloki — hammasi eskirgan (F.6.2). */
function invalidateAll(qc: QueryClient): Promise<void> {
  return qc.invalidateQueries({ queryKey: taskKeys.all });
}

// --- Yaratish / tahrirlash (optimistic EMAS, F.5.5) ---

export function useCreateTask(): UseMutationResult<
  TaskSaveResult,
  ApiError,
  Omit<TaskCreateBody, 'dueAt'> & { dueAt: string }
> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: tasksApi.create,
    onSettled: () => invalidateAll(qc),
  });
}

export function usePatchTask(): UseMutationResult<
  TaskDetail,
  ApiError,
  { id: string; body: Omit<TaskPatchBody, 'dueAt'> & { dueAt?: string } }
> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }) => tasksApi.patch(id, body),
    onSettled: () => invalidateAll(qc),
  });
}

export function useBulkTask(): UseMutationResult<
  TaskBulkResult,
  ApiError,
  Omit<TaskBulkBody, 'dueAt'> & { dueAt: string }
> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: tasksApi.bulk,
    onSettled: () => invalidateAll(qc),
  });
}

// --- Bajarildi (optimistic, F.5.5) ---

type CompleteVars = {
  id: string;
  body: Omit<TaskCompleteBody, 'nextDueAt'> & { nextDueAt?: string };
};

/** `409` (versiya eskirgan yoki vazifa endi ochiq emas): toast, dialog chaqiruvchida yopiladi. */
export function isStaleError(e: unknown): boolean {
  return isApiError(e) && e.status === 409 && (e.code === 'CONFLICT' || e.code === 'TASK_NOT_OPEN');
}

/**
 * Bajarish: kartochka darhol doskadan ketadi; xatoda qaytadi (rollback). `409` da qo'shimcha
 * qayta olinadi va avtomatik qayta YUBORILMAYDI (F.5.5.3): foydalanuvchi natijani qayta tanlaydi.
 */
export function useCompleteTask(): UseMutationResult<
  TaskCompleteResult,
  ApiError,
  CompleteVars,
  { snapshot: Snapshot }
> {
  const qc = useQueryClient();
  const segment = useSegment();
  return useMutation<TaskCompleteResult, ApiError, CompleteVars, { snapshot: Snapshot }>({
    mutationFn: ({ id, body }) => tasksApi.complete(id, body),
    onMutate: async ({ id }) => {
      const snapshot = await snapshotTaskLists(qc, segment);
      updateBoards(qc, segment, (b) => removeFromBoard(b, id));
      updateColumns(qc, segment, (d) => removeFromPages(d, id));
      return { snapshot };
    },
    onError: (e, _vars, ctx) => {
      restoreSnapshot(qc, ctx?.snapshot);
      if (isStaleError(e)) toast.error(errorMessage(e));
    },
    onSettled: () => invalidateAll(qc),
  });
}

// --- Muddatni ko'chirish (doskada optimistic) ---

type MoveVars = { id: string; version: number; dueAt: string };

export function useMoveTask(): UseMutationResult<
  TaskDetail,
  ApiError,
  MoveVars,
  { snapshot: Snapshot }
> {
  const qc = useQueryClient();
  const segment = useSegment();
  return useMutation<TaskDetail, ApiError, MoveVars, { snapshot: Snapshot }>({
    mutationFn: ({ id, version, dueAt }) => tasksApi.patch(id, { version, dueAt }),
    onMutate: async ({ id, dueAt }) => {
      const snapshot = await snapshotTaskLists(qc, segment);
      updateBoards(qc, segment, (b) => moveInBoard(b, id, dueAt));
      // Ochilgan ustunlarda: eski joydan olinadi, yangisi `settled` dan keyin keladi.
      updateColumns(qc, segment, (d) => removeFromPages(d, id));
      return { snapshot };
    },
    onError: (e, _vars, ctx) => {
      restoreSnapshot(qc, ctx?.snapshot);
      toast.error(errorMessage(e));
    },
    onSettled: () => invalidateAll(qc),
  });
}
