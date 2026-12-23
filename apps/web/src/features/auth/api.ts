import type { DeviceType } from '@azauto/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { ApiError } from '@/api/errors';
import { authKeys } from '@/api/keys';
import { changePassword, login } from '@/auth/session';

/** F.4.8: normallashtirish va `deviceType` `login()` ichida. Xatoni sahifa o'zi ko'rsatadi (toast emas). */
export function useLoginMutation() {
  return useMutation<void, ApiError, Parameters<typeof login>[0]>({
    mutationFn: login,
    meta: { silent: true },
  });
}

/**
 * `GET /auth/sessions` javobi (apps/api/src/modules/auth/session.service.ts `listOpenSessions`).
 * Javob sxemasi shared'da yo'q (docs/frontend-sorovlar.md №1), shuning uchun tur shu yerda.
 */
export type OwnSession = {
  id: string;
  deviceType: DeviceType;
  userAgent: string | null;
  ip: string;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  /** Joriy so'rov shu sessiyadan (access token `sid`). */
  current: boolean;
};

export function useOwnSessionsQuery(enabled: boolean) {
  return useQuery<OwnSession[], ApiError>({
    queryKey: authKeys.sessions,
    queryFn: async ({ signal }) =>
      (await api.get<{ items: OwnSession[] }>('/auth/sessions', { signal })).items,
    enabled,
  });
}

/** `DELETE /auth/sessions/:id` (204). Xato matnini chaqiruvchi ko'rsatadi. */
export function useCloseSessionMutation() {
  const qc = useQueryClient();
  return useMutation<void, ApiError, string>({
    mutationFn: (id) => api.delete<void>(`/auth/sessions/${encodeURIComponent(id)}`),
    meta: { silent: true },
    onSettled: () => qc.invalidateQueries({ queryKey: authKeys.sessions }),
  });
}

/**
 * «Boshqa hamma sessiyalarni yopish»: o'z sessiyalari uchun ommaviy endpoint yo'q (faqat
 * `DELETE /auth/sessions/:id`), shuning uchun har biri alohida yopiladi. Bittasi yiqilsa ham
 * qolganlari yopiladi; birinchi xato qaytariladi.
 */
export function useCloseOtherSessionsMutation() {
  const qc = useQueryClient();
  return useMutation<void, ApiError, string[]>({
    mutationFn: async (ids) => {
      const results = await Promise.allSettled(
        ids.map((id) => api.delete<void>(`/auth/sessions/${encodeURIComponent(id)}`)),
      );
      const failed = results.find((r) => r.status === 'rejected');
      if (failed) throw failed.reason;
    },
    meta: { silent: true },
    onSettled: () => qc.invalidateQueries({ queryKey: authKeys.sessions }),
  });
}

/** F.4.10: yangi access token xotiraga `changePassword` ichida yoziladi; boshqa sessiyalar server tomonida yopiladi. */
export function useChangePasswordMutation() {
  const qc = useQueryClient();
  return useMutation<void, ApiError, Parameters<typeof changePassword>[0]>({
    mutationFn: changePassword,
    meta: { silent: true },
    onSuccess: () => qc.invalidateQueries({ queryKey: authKeys.sessions }),
  });
}
