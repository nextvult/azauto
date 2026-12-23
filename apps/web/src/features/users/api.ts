import {
  userCreateBody,
  userPasswordBody,
  userUpdateBody,
  type UserCreateBody,
  type UserUpdateBody,
} from '@azauto/shared';
import { api } from '@/api/client';
import { staffSessions, staffUser, type StaffSession, type StaffUser } from './schemas';

// F.3: sof API funksiyalari (`apiClient` chaqiruvlari). Tana yuborishdan oldin shared sxema bilan
// `parse` qilinadi (F.4.6). Yo'llar: apps/api/src/modules/users/users.routes.ts.

export const USERS_PATH = '/users';

export function createUser(input: UserCreateBody): Promise<StaffUser> {
  return api.post<StaffUser>(USERS_PATH, { body: userCreateBody.parse(input), schema: staffUser });
}

export function updateUser(id: string, input: UserUpdateBody): Promise<StaffUser> {
  return api.patch<StaffUser>(`${USERS_PATH}/${id}`, {
    body: userUpdateBody.parse(input),
    schema: staffUser,
  });
}

/** Admin parol beradi (204); xodimning hamma sessiyasi yopiladi (0.5.5.3). */
export function setUserPassword(id: string, password: string): Promise<void> {
  return api.post<void>(`${USERS_PATH}/${id}/password`, {
    body: userPasswordBody.parse({ password }),
  });
}

/** Yumshoq o'chirish (204). */
export function deleteUser(id: string): Promise<void> {
  return api.delete<void>(`${USERS_PATH}/${id}`);
}

export async function listUserSessions(id: string, signal?: AbortSignal): Promise<StaffSession[]> {
  const res = await api.get(`${USERS_PATH}/${id}/sessions`, { signal, schema: staffSessions });
  return res.items;
}

/** Xodimning hamma sessiyasini yopadi (204, `sessions.manage`). */
export function revokeUserSessions(id: string): Promise<void> {
  return api.delete<void>(`${USERS_PATH}/${id}/sessions`);
}
