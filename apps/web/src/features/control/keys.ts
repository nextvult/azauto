import type { Segment } from '@azauto/shared';
import type { ControlQuery } from './demo';

// F.5.2: nazorat sahifasi so'rov kalitlari.
export const controlKeys = {
  all: ['control'] as const,
  report: (q: ControlQuery) => ['control', 'report', q] as const,
};

/** Oxirgi aralashuvlar: `['interventions']` prefiksi — realtime bekor qilish hammasini oladi. */
export const interventionKeys = {
  latest: (segment: Segment, limit: number) =>
    ['interventions', segment, 'control', limit] as const,
};

/** Menyu sanoqlari bilan bir xil kalit (`features/notifications` `badgeKeys.list`): bitta kesh. */
export const badgeKeys = {
  list: (segment: Segment) => ['badges', segment] as const,
};
