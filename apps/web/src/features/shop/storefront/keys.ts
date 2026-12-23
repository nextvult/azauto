import { cleanParams } from '@/api/keys';
import type { ProductFilters } from './api';

/**
 * Do'kon query key'lari (F.5.2). Katalog narxi kimga ko'rsatilayotganiga bog'liq (mehmon/dona —
 * so'm, optom — dollar), shuning uchun katalog key'larida `viewer` (hisob id yoki `guest`).
 */
export type Viewer = string;

export const shopfrontKeys = {
  all: ['shopfront'] as const,
  config: ['shopfront', 'config'] as const,
  catalog: (viewer: Viewer) => ['shopfront', 'catalog', viewer] as const,
  home: (viewer: Viewer) => ['shopfront', 'catalog', viewer, 'home'] as const,
  vehicles: ['shopfront', 'vehicles'] as const,
  products: (viewer: Viewer, f: ProductFilters) =>
    ['shopfront', 'catalog', viewer, 'products', cleanParams(f)] as const,
  product: (viewer: Viewer, id: string) => ['shopfront', 'catalog', viewer, 'product', id] as const,
  /** Kirgan mijozning shaxsiy ma'lumotlari (chiqishda o'chiriladi). */
  account: ['shopfront', 'account'] as const,
  me: ['shopfront', 'account', 'me'] as const,
  cart: ['shopfront', 'account', 'cart'] as const,
  orders: ['shopfront', 'account', 'orders'] as const,
  order: (id: string) => ['shopfront', 'account', 'orders', id] as const,
  balance: ['shopfront', 'account', 'balance'] as const,
  reconciliation: (from: string, to: string) =>
    ['shopfront', 'account', 'reconciliation', from, to] as const,
};
