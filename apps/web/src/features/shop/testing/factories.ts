import type { ShopAdminOrder } from '@azauto/shared';

let n = 0;
const uuid = () => `00000000-0000-4000-9000-${String(++n).padStart(12, '0')}`;

/** Backend `shop.admin.service` `toAdminOrder` shakli. */
export function makeShopOrder(over: Partial<ShopAdminOrder> = {}): ShopAdminOrder {
  return {
    id: uuid(),
    number: `S${100 + n}`,
    client: { id: uuid(), name: 'Rustam Ergashev' },
    totalUzs: '250000.00',
    totalUsd: null,
    deliveryMethod: 'PICKUP',
    address: null,
    comment: null,
    status: 'NEW',
    isTest: false,
    orderId: uuid(),
    items: [
      {
        productId: uuid(),
        name: 'Kolodka',
        catalogNumber: null,
        qty: 2,
        unitPriceUzs: '125000.00',
      },
    ],
    createdAt: '2026-12-20T06:00:00.000Z',
    version: 0,
    ...over,
  };
}
