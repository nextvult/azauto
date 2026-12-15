import type { Segment } from '@azauto/shared';
import { settingsKeys, userKeys } from '@/api/keys';

// F.5.2: lid manbalari key fabrikasi. Ro'yxat joriy segment bo'yicha (backend `X-Segment` ga
// qaraydi, leads.controller `list`), shuning uchun segment key ichida (F.9.5).
export const leadSourceKeys = {
  all: ['lead-sources'] as const,
  list: (s: Segment) => ['lead-sources', s, 'list'] as const,
  /**
   * Mas'ul tanlovi uchun faol xodimlar (`GET /users?isActive=true`). `userKeys.all` ostida:
   * xodimlar o'zgarganda (users feature bekor qiladi) bu ro'yxat ham yangilanadi.
   */
  owners: [...userKeys.all, 'lead-source-owners'] as const,
  /**
   * Manba 4.9 «Umumiy tumblerlar» (`leads.*` kalitlari, segmentli). `settingsKeys.all` ostida:
   * `settings.updated` hodisasi (F.6.2) va boshqa sozlama sahifalari bekor qilsa yangilanadi.
   */
  leadSettings: (s: Segment) => [...settingsKeys.all, 'leads', s] as const,
};
