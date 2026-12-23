import type { Segment } from '@azauto/shared';
import { cleanParams } from '@/api/keys';
import type { AnalyticsFilter } from './filter';

// F.5.2: 7-modul analitika key'lari. Segment key ichida (F.9.5): admin segmentni almashtirsa
// boshqa segment keshi ko'rinmaydi.
export const analyticsKeys = {
  all: ['analytics'] as const,
  report: (s: Segment, f: AnalyticsFilter) => ['analytics', s, 'report', cleanParams(f)] as const,
  /** Xodim filtri uchun ro'yxat (`GET /users`). */
  users: ['analytics', 'users'] as const,
};
