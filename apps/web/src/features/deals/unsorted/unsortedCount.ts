import type { Segment } from '@azauto/shared';
import { useQuery } from '@tanstack/react-query';
import type { ApiError } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { useAuthStore } from '@/auth/authStore';
import { fetchBoard } from '../api';
import { dealKeys } from '../keys';

// Menyudagi «Yangi kelganlar» sanog'i (tz/12 F.8.2: `board.unsortedCount` va `deal.created` /
// `deal.accepted`). `GET /badges` da bu kalit hali yo'q (docs/frontend-sorovlar.md), shuning uchun son
// doska javobidan olinadi. Key «Yangi kelganlar» prefiksi ostida: navbatni o'zgartiradigan har
// hodisa (`deals/realtime.ts` → `dealKeys.unsortedAll`) uni ham bekor qiladi; doskaning har
// harakatida (bosqich, summa) esa qayta so'ralmaydi.

/** Socket bilan yangilanadi; fokusga qaytganda ham (F.5.1). */
const UNSORTED_COUNT_STALE_MS = 30_000;

export const unsortedCountKey = (s: Segment) => [...dealKeys.unsortedAll(s), 'count'] as const;

/** Navbatdagi murojaatlar soni (joriy segment); yuklanmagan bo'lsa `undefined`. */
export function useUnsortedCount(): number | undefined {
  const segment = useSegment();
  const authenticated = useAuthStore((s) => s.status === 'authenticated');
  const { data } = useQuery<number, ApiError>({
    queryKey: unsortedCountKey(segment),
    queryFn: async ({ signal }) => (await fetchBoard({}, signal)).unsortedCount,
    staleTime: UNSORTED_COUNT_STALE_MS,
    enabled: authenticated,
    // Sanoq yuklanmasa menyu ishlayveradi: global toast kerak emas.
    meta: { silent: true },
  });
  return data;
}
