import type { Segment } from '@azauto/shared';
import { cleanParams } from '@/api/keys';
import type { InboxFilters } from './types';

// F.5.2: suhbatlar moduli key fabrikasi. Ro'yxat, sanoq va tayyor javoblar segmentga bog'liq (F.9.5);
// suhbat (`detail`) va uning xabarlari faqat `clientId` bilan: mijoz id'si noyob.

export const conversationKeys = {
  /** Butun modul keshi (`conversation.removed`: hamma segmentdan qator olib tashlanadi). */
  root: ['conversations'] as const,
  all: (s: Segment) => ['conversations', s] as const,
  /** Hamma filtrlar bilan ro'yxatlar prefiksi (kesh yozish/bekor qilish uchun). */
  lists: (s: Segment) => ['conversations', s, 'list'] as const,
  list: (s: Segment, f: InboxFilters) => ['conversations', s, 'list', cleanParams(f)] as const,
  counts: (s: Segment) => ['conversations', s, 'counts'] as const,
  /** `GET /conversations/:clientId` (chat ochilganda bitta so'rov, 2.6.1). */
  detail: (id: string) => ['conversations', 'detail', id] as const,
  /** Chat xabarlari (kursorli); `detail(id)` ostida: suhbatni bekor qilish xabarlarni ham oladi. */
  messages: (id: string) => ['conversations', 'detail', id, 'messages'] as const,
  /** Admin «Mas'ul» filtri uchun xodimlar (segmentga bog'liq emas). */
  owners: ['conversations', 'owners'] as const,
  /** Tayyor javoblar (`GET /templates`): joriy segment uchun. */
  quickReplies: (s: Segment) => ['conversations', s, 'quick-replies'] as const,
  /**
   * Menyu sanoqlari (`GET /badges`, 3.19) prefiksi — `notifications/keys.ts` dagi `badgeKeys.all`
   * bilan bir xil (feature'lar bir-birini import qilmaydi). Server suhbat o'qilganda/yangi xabarda
   * `badges.changed` yubormaydi, shuning uchun «Suhbatlar» sanog'ini shu modul yangilaydi.
   */
  navBadges: ['badges'] as const,
};
