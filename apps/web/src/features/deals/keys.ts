import type { Segment } from '@azauto/shared';
import { cleanParams } from '@/api/keys';
import type { BoardFilters, UnsortedFilters } from './types';

export type ColumnFilters = BoardFilters & { old?: boolean };

// F.5.2: murojaat (deal) key'lari. Hammasi segmentga bog'liq (F.9.5): admin segmentni
// almashtirganda boshqa segment keshi ko'rinmaydi. Tartib: ['deals', segment, tur, ...].
// `all(s)` — segment bo'yicha hamma deal keshini bekor qilish uchun prefiks.
export const dealKeys = {
  all: (s: Segment) => ['deals', s] as const,
  /** `GET /deals/board` — hamma ustunlarning birinchi sahifasi, sonlar va summalar. */
  board: (s: Segment, filters: BoardFilters) =>
    ['deals', s, 'board', cleanParams(filters)] as const,
  /** `GET /deals/board/stages/:stageId` — bitta ustunning sahifalari (kursor, F.5.4). */
  stage: (s: Segment, stageId: string, filters: ColumnFilters) =>
    ['deals', s, 'stage', stageId, cleanParams(filters)] as const,
  /** `GET /deals/unsorted` — «Yangi kelganlar» navbati (F3-Navbat). */
  unsorted: (s: Segment, filters: UnsortedFilters) =>
    ['deals', s, 'unsorted', cleanParams(filters)] as const,
  /** `GET /deals/:id` */
  detail: (s: Segment, id: string) => ['deals', s, 'detail', id] as const,

  // Prefikslar (bekor qilish va kesh bo'ylab yurish uchun, F.5.2.1).
  boards: (s: Segment) => ['deals', s, 'board'] as const,
  stages: (s: Segment) => ['deals', s, 'stage'] as const,
  unsortedAll: (s: Segment) => ['deals', s, 'unsorted'] as const,
  details: (s: Segment) => ['deals', s, 'detail'] as const,
};

/** Doska filtri uchun xodimlar ro'yxati (`GET /users`, `users.readBasic`). Segmentdan mustaqil. */
export const dealOwnerKeys = {
  all: ['deals', 'owners'] as const,
};
