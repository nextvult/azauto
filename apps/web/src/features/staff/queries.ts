import type { UserCreateBody } from '@azauto/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiError } from '@/api/errors';
import { createStaff, listAllStaff, setStaffPassword, updateStaff } from './api';
import { STAFF_SCHEDULE_DEMO } from './demo';
import { staffKeys } from './keys';
import type { StaffMember } from './types';

/** Jamoa: haqiqiy `GET /users` (ruxsat `users.read`). F.5.1: 60 s. */
export function useStaffTeam(enabled = true) {
  return useQuery<StaffMember[], ApiError>({
    queryKey: staffKeys.team,
    queryFn: ({ signal }) => listAllStaff(signal),
    staleTime: 60_000,
    enabled,
  });
}

/**
 * Ish jadvali va davomat — backendda yo'q: `queryFn` namunani qaytaradi. Haqiqiy API kelganda shu
 * yerda almashtiriladi.
 */
export function useStaffSchedule() {
  return useQuery({
    queryKey: staffKeys.schedule,
    queryFn: () => Promise.resolve(structuredClone(STAFF_SCHEDULE_DEMO)),
    staleTime: Infinity,
  });
}

export type SaveStaffInput =
  | { mode: 'create'; body: UserCreateBody; isActive: boolean }
  | {
      mode: 'edit';
      id: string;
      patch: Parameters<typeof updateStaff>[1] | null;
      password: string | null;
    };

/** Yaratish yoki tahrirlash (+ ixtiyoriy parol). Xato formada ko'rsatiladi (global toast yo'q). */
export function useSaveStaff() {
  const qc = useQueryClient();
  return useMutation<StaffMember | null, ApiError, SaveStaffInput>({
    mutationFn: async (input) => {
      if (input.mode === 'create') {
        const user = await createStaff(input.body);
        if (!input.isActive)
          return updateStaff(user.id, { version: user.version, isActive: false });
        return user;
      }
      const user = input.patch ? await updateStaff(input.id, input.patch) : null;
      if (input.password) await setStaffPassword(input.id, input.password);
      return user;
    },
    meta: { silent: true },
    onSettled: () => qc.invalidateQueries({ queryKey: staffKeys.all }),
  });
}
