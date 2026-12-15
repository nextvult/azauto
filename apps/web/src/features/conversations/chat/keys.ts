import type { Segment } from '@azauto/shared';

// F.5.2: chatga xos qo'shimcha key'lar. Suhbat, xabarlar va tayyor javoblar `../keys` (conversationKeys) da.

export const chatKeys = {
  /** «Boshqa mijozga yuborish» oynasidagi mijoz qidiruvi (segmentga bog'liq). */
  forwardSearch: (s: Segment, q: string) => ['conversations', s, 'forward-search', q] as const,
};
