import type { Segment } from '@azauto/shared';

// F.5.2: Shell (yuqori panel) so'rovlarining key fabrikasi. `clients` prefiksi — mijozlar keshi
// invalidatsiya qilinganda (`['clients', segment]`) global qidiruv natijasi ham yangilanadi.
export const globalSearchKeys = {
  clients: (s: Segment, q: string) => ['clients', s, 'globalSearch', q] as const,
};
