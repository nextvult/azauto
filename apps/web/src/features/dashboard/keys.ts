import type { Segment } from '@azauto/shared';

// F.5.2: Ish stoli key'lari. Segmentga bog'liq ma'lumot segment bilan (F.9.5).
export const dashboardKeys = {
  all: ['dashboard'] as const,
  tasks: (s: Segment, ownerId: string | undefined) =>
    ['dashboard', s, 'tasks', ownerId ?? 'all'] as const,
  doneToday: (s: Segment, ownerId: string | undefined) =>
    ['dashboard', s, 'tasksDone', ownerId ?? 'all'] as const,
  board: (s: Segment) => ['dashboard', s, 'board'] as const,
  unsorted: (s: Segment) => ['dashboard', s, 'unsorted'] as const,
  complaints: (s: Segment) => ['dashboard', s, 'complaints'] as const,
  clientCounts: (s: Segment) => ['dashboard', s, 'clientCounts'] as const,
  clientSearch: (s: Segment, q: string) => ['dashboard', s, 'clientSearch', q] as const,
  demo: ['dashboard', 'demo'] as const,
};
