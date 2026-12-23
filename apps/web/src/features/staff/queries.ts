import type { PayrollDetailComponent, SchedulePutBody, SettingsPatchBody } from '@azauto/shared';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import type { ApiError } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { toast } from '@/ui';
import { staffApi } from './api';
import { staffErrorMessage } from './errors';
import { staffKeys } from './keys';

// F.5.3: 5-modul hook'lari. Oylik va davomat keshi qisqa (F.5.1: 30 s) — server o'zi keshlaydi
// (5.15) va socket hodisalari bekor qiladi (realtime.ts). Mutatsiya xatosi — 5-modul matni bilan toast.

const SHORT = 30_000;

/** Mutatsiyadan keyin bekor qilinadigan kalitlar va 5-modul xato matni (global toast o'rniga). */
function useStaffMutation<TVars, TData>(
  fn: (v: TVars) => Promise<TData>,
  invalidate: (v: TVars) => readonly QueryKey[],
  o: { silentError?: boolean } = {},
) {
  const qc = useQueryClient();
  return useMutation<TData, ApiError, TVars>({
    mutationFn: fn,
    meta: { silent: true },
    onError: (e) => {
      if (!o.silentError) toast.error(staffErrorMessage(e));
    },
    onSettled: (_d, _e, v) =>
      Promise.all(invalidate(v).map((queryKey) => qc.invalidateQueries({ queryKey }))),
  });
}

const PAYROLL_KEYS = [
  staffKeys.payrollListAll,
  staffKeys.payrollCardAll,
  staffKeys.payrollDetailsAll,
  staffKeys.closuresAll,
] as const;
const ATTENDANCE_KEYS = [
  staffKeys.summaryAll,
  staffKeys.daysAll,
  staffKeys.marksAll,
  staffKeys.teamAll,
] as const;

// --- Jamoa ---

export function useTeam(enabled = true) {
  const s = useSegment();
  return useQuery({
    queryKey: staffKeys.team(s),
    queryFn: ({ signal }) => staffApi.team(signal),
    staleTime: SHORT,
    enabled,
  });
}

/** Ichki raqamlar (`users.read`). Ruxsat bo'lmasa so'ralmaydi. */
export function useExtensions(enabled: boolean) {
  return useQuery({
    queryKey: staffKeys.users,
    queryFn: ({ signal }) => staffApi.extensions(signal),
    staleTime: 60_000,
    enabled,
  });
}

// --- Jadval va dam olish ---

export function useSchedules(enabled = true) {
  const s = useSegment();
  return useQuery({
    queryKey: staffKeys.schedules(s),
    queryFn: ({ signal }) => staffApi.schedules(signal),
    staleTime: SHORT,
    enabled,
  });
}

export function useSchedule(userId: string | null) {
  return useQuery({
    queryKey: staffKeys.schedule(userId ?? ''),
    queryFn: ({ signal }) => staffApi.schedule(userId!, signal),
    staleTime: SHORT,
    enabled: !!userId,
  });
}

export function useSaveSchedule() {
  return useStaffMutation(
    ({ userId, body }: { userId: string; body: SchedulePutBody }) =>
      staffApi.putSchedule(userId, body),
    () => [
      staffKeys.schedulesAll,
      staffKeys.scheduleAll,
      staffKeys.daysOffAll,
      ...ATTENDANCE_KEYS,
      ...PAYROLL_KEYS,
    ],
    { silentError: true },
  );
}

export function useDaysOff(userId: string | null, from: string, to: string) {
  return useQuery({
    queryKey: staffKeys.daysOff(userId ?? '', from, to),
    queryFn: ({ signal }) => staffApi.daysOff(userId!, from, to, signal),
    staleTime: SHORT,
    enabled: !!userId,
  });
}

const DAY_OFF_KEYS = () => [
  staffKeys.daysOffAll,
  staffKeys.schedulesAll,
  ...ATTENDANCE_KEYS,
  ...PAYROLL_KEYS,
];

export function useAddDayOff() {
  return useStaffMutation(
    (body: { userId?: string; date: string }) => staffApi.addDayOff(body),
    DAY_OFF_KEYS,
  );
}

export function useCancelDayOff() {
  return useStaffMutation((id: string) => staffApi.cancelDayOff(id), DAY_OFF_KEYS);
}

// --- Davomat ---

export function useAttendanceSummary(month: string, enabled = true) {
  const s = useSegment();
  return useQuery({
    queryKey: staffKeys.summary(s, month),
    queryFn: ({ signal }) => staffApi.summary(month, signal),
    staleTime: SHORT,
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** Kunma-kun. `userId: null` — o'zi (`attendance.self`). */
export function useAttendanceDays(userId: string | null, month: string, enabled = true) {
  return useQuery({
    queryKey: staffKeys.days(userId ?? 'me', month),
    queryFn: ({ signal }) => staffApi.days(userId ?? undefined, month, signal),
    staleTime: SHORT,
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useAttendanceMarks(userId: string | null, date: string | null) {
  return useQuery({
    queryKey: staffKeys.marks(userId ?? 'me', date ?? ''),
    queryFn: ({ signal }) => staffApi.marks(userId ?? undefined, date!, signal),
    staleTime: SHORT,
    enabled: !!date,
  });
}

export function useAddMark() {
  return useStaffMutation(
    (body: { userId: string; at: string; kind: 'IN' | 'OUT'; comment?: string }) =>
      staffApi.addMark(body),
    () => [...ATTENDANCE_KEYS, ...PAYROLL_KEYS],
    { silentError: true },
  );
}

export function useDeleteMark() {
  return useStaffMutation(
    (id: string) => staffApi.deleteMark(id),
    () => [...ATTENDANCE_KEYS, ...PAYROLL_KEYS],
  );
}

// --- Zona ---

export function useZone() {
  return useQuery({
    queryKey: staffKeys.zone,
    queryFn: ({ signal }) => staffApi.zone(signal),
    staleTime: SHORT,
  });
}

export function useZoneMutation<V>(fn: (v: V) => Promise<unknown>) {
  return useStaffMutation(fn, () => [staffKeys.zone, staffKeys.settings]);
}

// --- Oylik ---

export function usePayrollList(month: string, enabled = true) {
  const s = useSegment();
  return useQuery({
    queryKey: staffKeys.payrollList(s, month),
    queryFn: ({ signal }) => staffApi.payrollList(month, signal),
    staleTime: SHORT,
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function usePayrollCard(userId: string | null, month: string, live: boolean) {
  return useQuery({
    queryKey: staffKeys.payrollCard(userId ?? '', month, live),
    queryFn: ({ signal }) => staffApi.payrollCard(userId!, month, live, signal),
    staleTime: SHORT,
    placeholderData: keepPreviousData,
    enabled: !!userId,
  });
}

/** Tafsilot ro'yxati (kursor bilan, F.5.4). */
export function usePayrollDetails<C extends PayrollDetailComponent>(
  userId: string,
  month: string,
  component: C,
  live: boolean,
  enabled = true,
) {
  return useInfiniteQuery({
    queryKey: staffKeys.payrollDetails(userId, month, component, live),
    queryFn: ({ signal, pageParam }) =>
      staffApi.payrollDetails(userId, { month, component, live, cursor: pageParam }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: SHORT,
    enabled,
  });
}

export function useSaveProfit() {
  return useStaffMutation(
    ({ userId, month, profitUsd }: { userId: string; month: string; profitUsd: string }) =>
      staffApi.putAdjustment(userId, { month, profitUsd }),
    () => PAYROLL_KEYS,
    { silentError: true },
  );
}

export function useAddFine() {
  return useStaffMutation(
    ({ userId, ...body }: { userId: string; month: string; amountUsd: string; reason?: string }) =>
      staffApi.addFine(userId, body),
    () => PAYROLL_KEYS,
    { silentError: true },
  );
}

export function useDeleteFine() {
  return useStaffMutation(
    (id: string) => staffApi.deleteFine(id),
    () => PAYROLL_KEYS,
  );
}

export function useCloseMonth() {
  return useStaffMutation(
    ({ userId, month }: { userId: string; month: string }) => staffApi.closeMonth(userId, month),
    () => PAYROLL_KEYS,
  );
}

export function useClosures(userId: string | null, all: boolean) {
  return useQuery({
    queryKey: staffKeys.closures(userId ?? '', all),
    queryFn: ({ signal }) => staffApi.closures(userId!, all, signal),
    staleTime: SHORT,
    enabled: !!userId,
  });
}

export function useClosure(id: string | null) {
  return useQuery({
    queryKey: staffKeys.closure(id ?? ''),
    queryFn: ({ signal }) => staffApi.closure(id!, signal),
    staleTime: Infinity,
    enabled: !!id,
  });
}

export function useDeleteClosure() {
  return useStaffMutation(
    (id: string) => staffApi.deleteClosure(id),
    () => PAYROLL_KEYS,
  );
}

// --- «Oylik stavkalari» va davomat masofasi (Sozlamalar) ---

export function useStaffSettings() {
  return useQuery({
    queryKey: staffKeys.settings,
    queryFn: ({ signal }) => staffApi.settings(signal),
    staleTime: SHORT,
  });
}

export function usePatchSettings() {
  return useStaffMutation(
    (items: SettingsPatchBody['items']) => staffApi.patchSettings(items),
    () => [staffKeys.settings, staffKeys.zone, ...PAYROLL_KEYS],
  );
}

export function useBrands() {
  return useQuery({
    queryKey: staffKeys.brands,
    queryFn: ({ signal }) => staffApi.brands(signal),
    staleTime: 60_000,
  });
}

export function useRate() {
  return useQuery({
    queryKey: staffKeys.rate,
    queryFn: ({ signal }) => staffApi.rate(signal),
    staleTime: SHORT,
  });
}

export function useSetRate() {
  return useStaffMutation(
    (rate: string) => staffApi.setRate(rate),
    () => [staffKeys.rate, ...PAYROLL_KEYS],
  );
}
