// Menyu sanoqlari (3.19, F.8.2): `GET /badges` bitta so'rov, `badges.changed` → qayta so'rash
// (polling yo'q, 3.19.2). Sidebar `NavItem.badge` hook'ini `getBadge(key)` beradi.
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { ApiError } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { useAuthStore } from '@/auth/authStore';
import { fetchBadges } from './api';
import { badgeKeys } from './keys';
import type { BadgeKey, Badges } from './types';

/** Socket bilan yangilanadi; fokusga qaytganda (F.5.1 standarti) ham. */
const BADGES_STALE_MS = 30_000;

export function useBadges(): UseQueryResult<Badges, ApiError> {
  const segment = useSegment();
  const authenticated = useAuthStore((s) => s.status === 'authenticated');
  return useQuery<Badges, ApiError>({
    queryKey: badgeKeys.list(segment),
    queryFn: ({ signal }) => fetchBadges(signal),
    staleTime: BADGES_STALE_MS,
    enabled: authenticated,
    // Sanoq yuklanmasa menyu ishlayveradi: global toast kerak emas.
    meta: { silent: true },
  });
}

/** Bitta sanoq; yo'q yoki 0 bo'lsa `null` (Sidebar belgi chizmaydi). */
export function useBadgeCount(key: BadgeKey): number | null {
  const { data } = useBadges();
  const n = data?.[key];
  return typeof n === 'number' && n > 0 ? n : null;
}

/**
 * `RouteHandle.nav.badge` uchun hook (Sidebar `NavBadge` uni hook sifatida chaqiradi):
 * `nav: { …, badge: getBadge('tasksOverdue') }`. Har chaqiruv yangi funksiya qaytaradi — marshrut
 * jadvalida bir marta (statik) chaqiriladi.
 */
export function getBadge(key: BadgeKey): () => number | null {
  return function useNavBadge() {
    return useBadgeCount(key);
  };
}
