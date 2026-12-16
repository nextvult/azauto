import type { Segment } from '@azauto/shared';

// F.5.2: [modul, ...]. Buyurtmalar va katalog hozircha namuna (`demo.ts`); mijoz qidiruvi haqiqiy.
export const orderKeys = {
  all: ['orders'] as const,
  list: () => ['orders', 'list'] as const,
  catalog: () => ['orders', 'catalog'] as const,
  clientSearch: (s: Segment, q: string) => ['orders-client-search', s, q] as const,
  client: (s: Segment, id: string) => ['orders-client', s, id] as const,
};
