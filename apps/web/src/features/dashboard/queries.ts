import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSegment } from '@/app/segmentStore';
import { useAuth } from '@/auth/useAuth';
import { usePermission } from '@/auth/usePermission';
import { dashboardApi } from './api';
import { DASHBOARD_DEMO, type DashboardDemo } from './demo';
import { dashboardKeys } from './keys';
import type { DashTask } from './types';

/** Ish stoli tez-tez ochiladi: 30 s ichida qayta so'ralmaydi, 60 s da o'zi yangilanadi. */
const STALE_MS = 30_000;
const REFRESH_MS = 60_000;
const live = { staleTime: STALE_MS, refetchInterval: REFRESH_MS } as const;

/**
 * «Mening vazifalarim» egasi: hammaning vazifasini ko'radigan rol (`tasks.readAll`) uchun o'zi,
 * operatorga server baribir faqat o'zinikini beradi (filtr yuborilmaydi).
 */
function useOwnerFilter(): string | undefined {
  const { user } = useAuth();
  const readsAll = usePermission('tasks.readAll');
  return readsAll ? user?.id : undefined;
}

export function useMyTaskBoard() {
  const segment = useSegment();
  const ownerId = useOwnerFilter();
  return useQuery({
    queryKey: dashboardKeys.tasks(segment, ownerId),
    queryFn: ({ signal }) => dashboardApi.taskBoard(ownerId, signal),
    ...live,
  });
}

/** Bajarilganlar (oxirgi 50 ta) — bugun bajarilganlarni sanash va «Bugun» tabida ko'rsatish uchun. */
export function useMyDoneTasks() {
  const segment = useSegment();
  const ownerId = useOwnerFilter();
  return useQuery({
    queryKey: dashboardKeys.doneToday(segment, ownerId),
    queryFn: ({ signal }) => dashboardApi.tasksDone(ownerId, signal),
    ...live,
  });
}

/** Katakcha: vazifa «Hal qilindi» natijasi bilan yopiladi (3.8.1). */
export function useCompleteTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (task: Pick<DashTask, 'id' | 'version'>) => dashboardApi.completeTask(task),
    onSettled: () => qc.invalidateQueries({ queryKey: dashboardKeys.all }),
  });
}

export function useCreateTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: dashboardApi.createTask,
    onSuccess: () => qc.invalidateQueries({ queryKey: dashboardKeys.all }),
  });
}

export function useDealBoard() {
  const segment = useSegment();
  return useQuery({
    queryKey: dashboardKeys.board(segment),
    queryFn: ({ signal }) => dashboardApi.board(signal),
    ...live,
  });
}

export function useUnsortedPreview() {
  const segment = useSegment();
  return useQuery({
    queryKey: dashboardKeys.unsorted(segment),
    queryFn: ({ signal }) => dashboardApi.unsorted(signal),
    ...live,
  });
}

export function useOpenComplaints() {
  const segment = useSegment();
  return useQuery({
    queryKey: dashboardKeys.complaints(segment),
    queryFn: ({ signal }) => dashboardApi.complaints(signal),
    ...live,
  });
}

export function useClientCounts() {
  const segment = useSegment();
  return useQuery({
    queryKey: dashboardKeys.clientCounts(segment),
    queryFn: ({ signal }) => dashboardApi.clientCounts(signal),
    ...live,
  });
}

export function useClientSearch(q: string) {
  const segment = useSegment();
  return useQuery({
    queryKey: dashboardKeys.clientSearch(segment, q),
    queryFn: ({ signal }) => dashboardApi.searchClients(q, signal),
    enabled: q.length >= 2,
    staleTime: STALE_MS,
  });
}

/**
 * Namuna ma'lumot (backendda API yo'q bloklar). Haqiqiy API kelganda faqat `queryFn` almashadi.
 */
export function useDashboardDemo() {
  return useQuery<DashboardDemo>({
    queryKey: dashboardKeys.demo,
    queryFn: () => Promise.resolve(DASHBOARD_DEMO),
    initialData: DASHBOARD_DEMO,
    staleTime: Infinity,
  });
}
