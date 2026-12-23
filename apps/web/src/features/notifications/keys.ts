import type { Segment } from '@azauto/shared';

// F.5.2: bildirishnoma va menyu sanoqlari key'lari.
// Bildirishnomalar segmentga bog'liq EMAS (3.16.5: segment filtri yo'q, admin ikkalasini ko'radi).
// Sanoqlar segmentga bog'liq (`tasksOverdue` — joriy segment, 3.19.1), shuning uchun key'da segment.
export const notificationKeys = {
  all: ['notifications'] as const,
  /** `GET /notifications` — kursorli ro'yxat (`lastAt desc`). */
  list: () => ['notifications', 'list'] as const,
};

export const badgeKeys = {
  /** Prefiks: `badges.changed` va optimistic o'zgarishlar hamma segment keshiga. */
  all: ['badges'] as const,
  /** `GET /badges` */
  list: (s: Segment) => ['badges', s] as const,
};
