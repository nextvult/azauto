import type { Segment } from '@azauto/shared';

// F.5.2: Ish stoli key'lari (7.5). Segment key ichida (F.9.5).
export const dashboardKeys = {
  all: ['dashboard'] as const,
  home: (s: Segment) => ['dashboard', s, 'home'] as const,
  team: (s: Segment) => ['dashboard', s, 'team'] as const,
};
