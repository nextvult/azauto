import type { Permission } from '@azauto/shared';
import { useAuthStore } from '@/auth/authStore';

// F.7.2: ruxsat faqat kalit bo'yicha tekshiriladi, rol nomiga qaralmaydi (F.2.2, F.7.7).
// Manba — `/auth/me` dagi `permissions` (authStore'da Set). Bu xavfsizlik emas, qulaylik (F.7.5).

export function usePermission(p: Permission): boolean {
  return useAuthStore((s) => s.permissions.has(p));
}

/** Hammasi bo'lishi shart (AND, 0.3.3). Bo'sh ro'yxat — `true`. */
export function usePermissions(ps: readonly Permission[]): boolean {
  return useAuthStore((s) => ps.every((p) => s.permissions.has(p)));
}

/** Komponentdan tashqarida (guard, router filtri) — store'ning joriy holati bo'yicha. */
export function hasPermissionNow(p: Permission): boolean {
  return useAuthStore.getState().permissions.has(p);
}
