import type { Segment, TaskColumn } from '@azauto/shared';
import { cleanParams } from '@/api/keys';
import type { TaskFilters } from './types';

// F.5.2: [modul, segment, tur, ...parametrlar]. Hamma key `['tasks']` ostida: realtime bitta
// `taskKeys.all` bilan hamma segment/ro'yxatni eskirgan deb belgilaydi.
export const taskKeys = {
  all: ['tasks'] as const,
  segment: (s: Segment) => ['tasks', s] as const,
  boards: (s: Segment) => ['tasks', s, 'board'] as const,
  board: (s: Segment, f: TaskFilters) => ['tasks', s, 'board', cleanParams(f)] as const,
  columns: (s: Segment) => ['tasks', s, 'column'] as const,
  column: (s: Segment, col: TaskColumn, f: TaskFilters) =>
    ['tasks', s, 'column', col, cleanParams(f)] as const,
  done: (s: Segment, f: TaskFilters) => ['tasks', s, 'done', cleanParams(f)] as const,
  counts: (s: Segment, f: Pick<TaskFilters, 'ownerId' | 'q'>) =>
    ['tasks', s, 'counts', cleanParams(f)] as const,
  detail: (s: Segment, id: string) => ['tasks', s, 'detail', id] as const,
  client: (s: Segment, clientId: string) => ['tasks', s, 'client', clientId] as const,
  // Egasi va mijoz qidiruvi: vazifa hodisalari bilan eskirmaydi, shuning uchun `['tasks']` dan tashqarida.
  owners: (s: Segment) => ['task-owners', s] as const,
  clientSearch: (s: Segment, q: string) => ['task-client-search', s, q] as const,
  clientName: (s: Segment, clientId: string) => ['task-client-name', s, clientId] as const,
};
