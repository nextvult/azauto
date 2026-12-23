import type {
  ShopCart,
  ShopConfig,
  ShopHome,
  ShopMe,
  ShopMyOrder,
  ShopProductListItem,
} from '@azauto/shared';
import { apiError, http, HttpResponse, type server } from '@/test';

/** Do'kon testlari uchun MSW handlerlari va fabrikalar (F.15.0.3). */
export const SHOP = '/api/v1/shop';

type Handler = Parameters<typeof server.use>[number];

export const PRODUCT_ID = '11111111-1111-4111-8111-111111111111';
export const PRODUCT_ID_2 = '22222222-2222-4222-8222-222222222222';
export const ACCOUNT_ID = '33333333-3333-4333-8333-333333333333';
export const ORDER_ID = '44444444-4444-4444-8444-444444444444';

export function makeShopConfig(over: Partial<Extract<ShopConfig, { enabled: true }>> = {}) {
  return {
    enabled: true as const,
    testMode: false,
    companyName: 'Test do‘kon',
    logoUrl: null,
    contacts: { phone: '+998901112233', telegram: 'testshop' },
    deliveryMethods: [
      { code: 'PICKUP', nameUz: 'Olib ketaman', nameRu: 'Самовывоз', requiresAddress: false },
      { code: 'COURIER', nameUz: 'Kuryer', nameRu: 'Курьер', requiresAddress: true },
    ],
    stockLabels: { lowMax: 3 },
    currency: 'UZS',
    ...over,
  };
}

export function makeShopProduct(over: Partial<ShopProductListItem> = {}): ShopProductListItem {
  return {
    id: PRODUCT_ID,
    code: 'A-1',
    catalogNumber: '90915-YZZE1',
    name: 'Moy filtri',
    imageUrl: null,
    brand: null,
    quality: null,
    fits: [],
    priceUzs: '45000.00',
    stock: 'IN_STOCK',
    ...over,
  };
}

export function makeShopHome(over: Partial<ShopHome> = {}): ShopHome {
  return {
    banners: [],
    featured: [makeShopProduct()],
    types: [{ id: '55555555-5555-4555-8555-555555555555', name: 'Filtrlar' }],
    brands: [],
    qualities: [],
    contacts: { phone: null, telegram: null },
    ...over,
  };
}

export function makeShopMe(over: Partial<ShopMe> = {}): ShopMe {
  return {
    id: ACCOUNT_ID,
    kind: 'RETAIL',
    name: 'Ali',
    phone: '+998901234567',
    address: null,
    contactPhone: '+998901112233',
    ...over,
  };
}

export function makeShopCart(items: Array<{ id: string; qty: number }> = []): ShopCart {
  return {
    items: items.map((i) => ({
      id: i.id,
      code: 'A-1',
      catalogNumber: null,
      name: i.id === PRODUCT_ID ? 'Moy filtri' : 'Havo filtri',
      imageUrl: null,
      qty: i.qty,
      priceUzs: '45000.00',
      stock: 'IN_STOCK' as const,
    })),
    totalUzs: '0.00',
  };
}

export function makeShopOrder(over: Partial<ShopMyOrder> = {}): ShopMyOrder {
  return {
    id: ORDER_ID,
    number: '1001',
    createdAt: '2026-12-20T10:00:00.000Z',
    status: 'NEW',
    totalUzs: '45000.00',
    items: [{ productId: PRODUCT_ID, name: 'Moy filtri', qty: 1, unitPriceUzs: '45000.00' }],
    delivery: { method: 'PICKUP', address: null },
    comment: null,
    ...over,
  };
}

/**
 * Asosiy handlerlar: yoqilgan do'kon, bosh sahifa, mashinalar, mehmon (refresh → 401).
 * `signedIn` berilsa refresh token qaytaradi va `/me` shu hisobni beradi.
 */
export function createShopHandlers(
  opts: {
    config?: ShopConfig;
    home?: ShopHome;
    me?: ShopMe | null;
  } = {},
): Handler[] {
  const me = opts.me ?? null;
  return [
    http.get(`${SHOP}/config`, () => HttpResponse.json(opts.config ?? makeShopConfig())),
    http.get(`${SHOP}/home`, () => HttpResponse.json(opts.home ?? makeShopHome())),
    http.get(`${SHOP}/vehicles`, () => HttpResponse.json({ items: [] })),
    http.post(`${SHOP}/auth/refresh`, () =>
      me
        ? HttpResponse.json({ accessToken: 'tok-1', expiresIn: 900 })
        : apiError(401, 'SHOP_AUTH_REQUIRED'),
    ),
    http.get(`${SHOP}/me`, () =>
      me ? HttpResponse.json(me) : apiError(401, 'SHOP_AUTH_REQUIRED'),
    ),
    http.get(`${SHOP}/cart`, () => HttpResponse.json(makeShopCart())),
    http.get(`${SHOP}/products/:id`, ({ params }) =>
      HttpResponse.json({
        ...makeShopProduct({ id: String(params.id) }),
        fullName: null,
        description: null,
        characteristics: null,
        unit: 'dona',
        manufacturer: null,
        category: null,
        fits: [],
      }),
    ),
  ];
}
