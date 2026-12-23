import {
  userCreateBody,
  userPasswordBody,
  userUpdateBody,
  type UserCreateBody,
  type UserUpdateBody,
} from '@azauto/shared';
import { api } from '@/api/client';
import { staffUser, staffUserPage, type StaffMember } from './types';

// Yo'llar: apps/api/src/modules/users/users.routes.ts. Jamoa sahifasi hamma xodimni ko'rsatadi:
// kursor bo'yicha oxirigacha (A.5.2: sahifa ≤ 100).
const USERS = '/users';
const LIMIT = 100;

export async function listAllStaff(signal?: AbortSignal): Promise<StaffMember[]> {
  const out: StaffMember[] = [];
  let cursor: string | null = null;
  do {
    const query: Record<string, unknown> = { limit: LIMIT };
    if (cursor) query.cursor = cursor;
    const page = await api.get(USERS, { query, signal, schema: staffUserPage });
    out.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return out;
}

export function createStaff(input: UserCreateBody): Promise<StaffMember> {
  return api.post<StaffMember>(USERS, { body: userCreateBody.parse(input), schema: staffUser });
}

export function updateStaff(id: string, input: UserUpdateBody): Promise<StaffMember> {
  return api.patch<StaffMember>(`${USERS}/${id}`, {
    body: userUpdateBody.parse(input),
    schema: staffUser,
  });
}

export function setStaffPassword(id: string, password: string): Promise<void> {
  return api.post<void>(`${USERS}/${id}/password`, { body: userPasswordBody.parse({ password }) });
}
