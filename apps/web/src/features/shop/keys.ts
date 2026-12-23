import type { Segment } from '@azauto/shared';
import { cleanParams } from '@/api/keys';

// F.5.2: 8-modul xodim tomoni (8.3.7). Buyurtmalar joriy segment bo'yicha (8.2.2), bannerlar global.
export type ShopOrderFilters = { status?: string; q?: string };

export const shopKeys = {
  root: ['shop'] as const,
  orders: (s: Segment, f: ShopOrderFilters) => ['shop', s, 'orders', cleanParams(f)] as const,
  ordersAll: (s: Segment) => ['shop', s, 'orders'] as const,
  order: (s: Segment, id: string) => ['shop', s, 'order', id] as const,
  banners: ['shop', 'banners'] as const,
  account: (s: Segment, clientId: string) => ['shop', s, 'account', clientId] as const,
  /** `GET /settings` — Sozlamalar sahifasi bilan bitta kesh (`settingsPageKeys.list`). */
  settings: (s: Segment) => ['settings', 'list', s] as const,
};
