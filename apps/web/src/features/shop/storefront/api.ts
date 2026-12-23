import {
  shopBalanceResponse,
  shopCartResponse,
  shopConfigResponse,
  shopHomeResponse,
  shopMeResponse,
  shopMyOrderSchema,
  shopMyOrdersResponse,
  shopOrderCreatedResponse,
  shopProductResponse,
  shopProductsResponse,
  shopReconciliationResponse,
  shopTokenResponse,
  shopVehiclesResponse,
  type ShopBalance,
  type ShopCart,
  type ShopConfig,
  type ShopHome,
  type ShopMe,
  type ShopMyOrder,
  type ShopProduct,
  type ShopProductsResponse,
  type ShopReconciliation,
  type ShopTokenResponse,
  type ShopVehicleTree,
} from '@azauto/shared';
import { setShopToken, shopApi } from '@/api/shopClient';
import type { ShopCartLine } from '@/lib/storage';

/**
 * Do'kon API (tz/10 8.3.2–8.3.6). Javob sxemalari faqat ishlab chiqishda tekshiriladi (F.4.6):
 * productionda shart konstanta bo'lib yig'iladi va `zod` do'kon bundle'iga tushmaydi (F.14.1).
 */
const S = import.meta.env.PROD
  ? null
  : {
      config: shopConfigResponse,
      home: shopHomeResponse,
      vehicles: shopVehiclesResponse,
      products: shopProductsResponse,
      product: shopProductResponse,
      token: shopTokenResponse,
      cart: shopCartResponse,
      created: shopOrderCreatedResponse,
      order: shopMyOrderSchema,
      orders: shopMyOrdersResponse,
      me: shopMeResponse,
      balance: shopBalanceResponse,
      reconciliation: shopReconciliationResponse,
    };

export type ProductFilters = {
  q?: string;
  vehicle?: string;
  type?: string;
  brand?: string;
  quality?: string;
};

export const fetchConfig = (signal?: AbortSignal): Promise<ShopConfig> =>
  shopApi.get('/config', { signal, schema: S?.config });

export const fetchHome = (signal?: AbortSignal): Promise<ShopHome> =>
  shopApi.get('/home', { signal, schema: S?.home });

export const fetchVehicles = async (signal?: AbortSignal): Promise<ShopVehicleTree> =>
  (await shopApi.get('/vehicles', { signal, schema: S?.vehicles })).items;

export const fetchProducts = (
  f: ProductFilters,
  cursor: string | undefined,
  signal?: AbortSignal,
): Promise<ShopProductsResponse> =>
  shopApi.get('/products', {
    signal,
    query: { ...f, cursor, limit: 20 },
    schema: S?.products,
  });

export const fetchProduct = (id: string, signal?: AbortSignal): Promise<ShopProduct> =>
  shopApi.get(`/products/${encodeURIComponent(id)}`, { signal, schema: S?.product });

// --- Kirish (8.3.2) ---

function signedIn(r: ShopTokenResponse): ShopTokenResponse {
  setShopToken(r.accessToken);
  return r;
}

export const requestOtp = (phone: string, deviceId: string): Promise<void> =>
  shopApi.post('/auth/otp/request', { body: { phone, deviceId } });

export const verifyOtp = async (body: {
  phone: string;
  code: string;
  name?: string;
  deviceId: string;
}): Promise<ShopTokenResponse> =>
  signedIn(await shopApi.post('/auth/otp/verify', { body, schema: S?.token }));

export const wholesaleLogin = async (body: {
  login: string;
  password: string;
}): Promise<ShopTokenResponse> =>
  signedIn(await shopApi.post('/auth/login', { body, schema: S?.token }));

export async function logout(): Promise<void> {
  try {
    await shopApi.post('/auth/logout');
  } finally {
    setShopToken(null);
  }
}

// --- Savatcha (8.3.4) ---

export const fetchCart = (signal?: AbortSignal): Promise<ShopCart> =>
  shopApi.get('/cart', { signal, schema: S?.cart });

export const putCart = (items: ShopCartLine[]): Promise<ShopCart> =>
  shopApi.put('/cart', { body: { items }, schema: S?.cart });

// --- Buyurtma (8.3.5) ---

export const createOrder = (
  body: { delivery: { method: string; address?: string }; comment?: string },
  idempotencyKey: string,
) => shopApi.post('/orders', { body, idempotencyKey, schema: S?.created });

export const fetchMyOrders = async (signal?: AbortSignal): Promise<ShopMyOrder[]> =>
  (await shopApi.get('/orders', { signal, schema: S?.orders })).items;

export const fetchMyOrder = (id: string, signal?: AbortSignal): Promise<ShopMyOrder> =>
  shopApi.get(`/orders/${encodeURIComponent(id)}`, { signal, schema: S?.order });

export const cancelMyOrder = (id: string): Promise<ShopMyOrder> =>
  shopApi.post(`/orders/${encodeURIComponent(id)}/cancel`, { schema: S?.order });

// --- Kabinet (8.3.6) ---

export const fetchMe = (signal?: AbortSignal): Promise<ShopMe> =>
  shopApi.get('/me', { signal, schema: S?.me });

export const patchMe = (body: { name?: string; address?: string | null }): Promise<ShopMe> =>
  shopApi.patch('/me', { body, schema: S?.me });

export const requestPhoneOtp = (phone: string, deviceId: string): Promise<void> =>
  shopApi.post('/me/phone/otp', { body: { phone, deviceId } });

export const verifyPhoneOtp = (phone: string, code: string): Promise<ShopMe> =>
  shopApi.post('/me/phone/verify', { body: { phone, code }, schema: S?.me });

export const fetchBalance = (signal?: AbortSignal): Promise<ShopBalance> =>
  shopApi.get('/balance', { signal, schema: S?.balance });

export const fetchReconciliation = (
  period: { from?: string; to?: string },
  signal?: AbortSignal,
): Promise<ShopReconciliation> =>
  shopApi.get('/reconciliation', {
    signal,
    query: period,
    schema: S?.reconciliation,
  });
