import type { UserCreateBody, UserUpdateBody } from '@azauto/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiError } from '@/api/errors';
import { userKeys, type UserListFilters } from '@/api/keys';
import { useInfiniteList } from '@/lib/infinite';
import {
  createUser,
  deleteUser,
  listUserSessions,
  revokeUserSessions,
  setUserPassword,
  updateUser,
  USERS_PATH,
} from './api';
import { staffUserPage, type StaffSession, type StaffUser } from './schemas';

/** A.5.2 standarti: 50 ta (F.5.4). */
export const USERS_PAGE_LIMIT = 50;
/** F.5.1: `GET /users` — 60 s. */
const USERS_STALE_MS = 60_000;

/** F.5.4: kursorli ro'yxat. Filtr/qidiruv o'zgarsa key o'zgaradi va ro'yxat boshidan. */
export function useUsersList(filters: UserListFilters) {
  return useInfiniteList<StaffUser>({
    queryKey: userKeys.list(filters),
    path: USERS_PATH,
    filters,
    limit: USERS_PAGE_LIMIT,
    schema: staffUserPage,
    staleTime: USERS_STALE_MS,
  });
}

export function useUserSessions(id: string, enabled: boolean) {
  return useQuery<StaffSession[], ApiError>({
    queryKey: userKeys.sessions(id),
    queryFn: ({ signal }) => listUserSessions(id, signal),
    enabled,
  });
}

/** F.5.3: mutatsiya `onSettled` da `userKeys` ni bekor qiladi; toast chaqiruvchida. */
function useInvalidateUsers() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: userKeys.all });
}

export function useCreateUser() {
  const invalidate = useInvalidateUsers();
  return useMutation<StaffUser, ApiError, UserCreateBody>({
    mutationFn: createUser,
    // Xato formada (maydon yoki banner) ko'rsatiladi — global toast takrorlamaydi.
    meta: { silent: true },
    onSettled: invalidate,
  });
}

export type SaveUserInput = {
  id: string;
  /** Faqat o'zgargan maydonlar + `version`; `null` — tahrirda maydonlar o'zgarmagan. */
  patch: UserUpdateBody | null;
  /** Bo'sh emas bo'lsa — yangi parol (`POST /users/:id/password`). */
  password: string | null;
};

/**
 * Tahrirlash (manba 4.11): avval maydonlar (`PATCH`), keyin parol (`POST …/password`).
 * PATCH xato bersa parol yuborilmaydi; ikki amal ham `users.manage` ostida.
 */
export function useSaveUser() {
  const invalidate = useInvalidateUsers();
  return useMutation<void, ApiError, SaveUserInput>({
    mutationFn: async ({ id, patch, password }) => {
      if (patch) await updateUser(id, patch);
      if (password) await setUserPassword(id, password);
    },
    meta: { silent: true },
    onSettled: invalidate,
  });
}

export function useDeleteUser() {
  const invalidate = useInvalidateUsers();
  return useMutation<void, ApiError, string>({
    mutationFn: deleteUser,
    onSettled: invalidate,
  });
}

export function useRevokeUserSessions() {
  const qc = useQueryClient();
  return useMutation<void, ApiError, string>({
    mutationFn: revokeUserSessions,
    onSettled: (_d, _e, id) => qc.invalidateQueries({ queryKey: userKeys.sessions(id) }),
  });
}
