import { z } from 'zod';
import { SHOP_ORDER_STATUSES } from './shop.js';

/**
 * 8-modul (mobil do'kon) server JAVOB sxemalari (F.3.2, F.4.6).
 * Manba: apps/api/src/modules/shop/{shop.admin.service,shop.service,shop.auth}.ts, tz/10 8.3.
 * Pul — satr (`"495.87"`), vaqt — ISO satr.
 */

const uuid = z.uuid();
const dateTime = z.string();
const money = z.string();
const shopOrderStatus = z.enum(SHOP_ORDER_STATUSES);

// ---------- Xodim tomoni (8.3.7, 8.3.1, 8.3.3) ----------

/** `ShopOrder.items` nusxasi (8.8): buyurtma paytidagi narx. */
export const shopOrderItemSchema = z.object({
  productId: uuid,
  name: z.string(),
  catalogNumber: z.string().nullable().optional(),
  qty: z.number().int(),
  unitPriceUzs: money,
  unitPriceUsd: money.nullable().optional(),
});
export type ShopOrderItem = z.infer<typeof shopOrderItemSchema>;

/** `GET /shop/admin/orders[/:id]`, `PATCH /shop/admin/orders/:id/status` qatori. */
export const shopAdminOrderSchema = z.object({
  id: uuid,
  number: z.string(),
  client: z.object({ id: uuid, name: z.string().nullable() }),
  totalUzs: money,
  totalUsd: money.nullable(),
  deliveryMethod: z.string(),
  address: z.string().nullable(),
  comment: z.string().nullable(),
  status: shopOrderStatus,
  isTest: z.boolean(),
  /** 4-modul buyurtmasi (`/orders/:id`). */
  orderId: uuid,
  items: z.array(shopOrderItemSchema),
  createdAt: dateTime,
  version: z.number().int(),
});
export type ShopAdminOrder = z.infer<typeof shopAdminOrderSchema>;

export const shopAdminOrdersResponse = z.object({
  items: z.array(shopAdminOrderSchema),
  nextCursor: z.string().nullable(),
});
export type ShopAdminOrdersResponse = z.infer<typeof shopAdminOrdersResponse>;

/** Banner (8.3.3): `imageUrl = publicFileUrl(imageFileId)`. */
export const shopBannerSchema = z.object({
  id: uuid,
  imageFileId: uuid,
  title: z.string().nullable(),
  query: z.string().nullable(),
  position: z.number().int(),
  isActive: z.boolean(),
  imageUrl: z.string(),
});
export type ShopBanner = z.infer<typeof shopBannerSchema>;

export const shopBannersResponse = z.object({ items: z.array(shopBannerSchema) });

/** `POST /shop/admin/banners/image` → `201`. */
export const shopBannerImageResponse = z.object({ fileId: uuid, url: z.string() });

/** `GET|PUT /clients/:id/shop-account` (8.3.1). */
export const shopAccountResponse = z.object({
  login: z.string().nullable(),
  isBlocked: z.boolean(),
  lastLoginAt: dateTime.nullable(),
});
export type ShopAccountView = z.infer<typeof shopAccountResponse>;

// ---------- Mijoz tomoni (8.3.2–8.3.6) ----------

const shopKind = z.enum(['RETAIL', 'WHOLESALE']);
const stockWord = z.enum(['IN_STOCK', 'LOW', 'ON_ORDER']);

/** `shop.contacts` (8.7). */
export const shopContactsSchema = z.object({
  phone: z.string().nullable(),
  telegram: z.string().nullable(),
});

export const shopDeliveryMethodSchema = z.object({
  code: z.string(),
  nameUz: z.string(),
  nameRu: z.string(),
  requiresAddress: z.boolean(),
});
export type ShopDeliveryMethod = z.infer<typeof shopDeliveryMethodSchema>;

/** `GET /shop/config`: o'chiq do'kon faqat `{ enabled: false }` qaytaradi. */
export const shopConfigResponse = z.union([
  z.object({
    enabled: z.literal(true),
    testMode: z.boolean(),
    companyName: z.string(),
    logoUrl: z.string().nullable(),
    contacts: shopContactsSchema,
    deliveryMethods: z.array(shopDeliveryMethodSchema),
    stockLabels: z.object({ lowMax: z.number().int() }),
    currency: z.string(),
  }),
  z.object({ enabled: z.literal(false) }),
]);
export type ShopConfig = z.infer<typeof shopConfigResponse>;

/**
 * Narx va qoldiq (8.3.3): dona/mehmon — `priceUzs` (yaxlitlangan), `oldPriceUzs`, `stock` so'zi;
 * optom — `priceUsd`, `priceUzs` (taxminiy) va aniq `available`.
 */
const shopOfferFields = {
  priceUzs: money.nullable(),
  oldPriceUzs: money.nullable().optional(),
  stock: stockWord.optional(),
  priceUsd: money.nullable().optional(),
  available: z.string().optional(),
};

const shopBrand = z.object({ id: uuid, name: z.string().nullable() }).nullable();

export const shopProductListItemSchema = z.object({
  id: uuid,
  code: z.string(),
  catalogNumber: z.string().nullable(),
  name: z.string(),
  brand: shopBrand,
  quality: z.string().nullable(),
  imageUrl: z.string().nullable(),
  fits: z.array(z.string()),
  ...shopOfferFields,
});
export type ShopProductListItem = z.infer<typeof shopProductListItemSchema>;

/** `GET /shop/products`. */
export const shopProductsResponse = z.object({
  items: z.array(shopProductListItemSchema),
  nextCursor: z.string().nullable(),
});
export type ShopProductsResponse = z.infer<typeof shopProductsResponse>;

/** `GET /shop/products/:id`. */
export const shopProductResponse = z.object({
  id: uuid,
  code: z.string(),
  catalogNumber: z.string().nullable(),
  name: z.string(),
  fullName: z.string().nullable(),
  description: z.string().nullable(),
  characteristics: z.string().nullable(),
  imageUrl: z.string().nullable(),
  unit: z.string(),
  quality: z.string().nullable(),
  manufacturer: z.string().nullable(),
  brand: shopBrand,
  category: z.object({ id: uuid, name: z.string() }).nullable(),
  fits: z.array(z.object({ rawName: z.string(), vehicleModelId: uuid.nullable() })),
  ...shopOfferFields,
});
export type ShopProduct = z.infer<typeof shopProductResponse>;

/** `GET /shop/vehicles` va `home` dagi «Mashinangizni tanlang»: marka → model. */
export const shopVehicleTreeSchema = z.array(
  z.object({
    make: z.string(),
    models: z.array(
      z.object({
        vehicleModelId: uuid,
        model: z.string(),
        imageUrl: z.string().nullable(),
        productCount: z.number().int(),
      }),
    ),
  }),
);
export const shopVehiclesResponse = z.object({ items: shopVehicleTreeSchema });
export type ShopVehicleTree = z.infer<typeof shopVehicleTreeSchema>;

/** Mijozga ko'rinadigan banner (faol). */
export const shopPublicBannerSchema = z.object({
  id: uuid,
  imageUrl: z.string(),
  title: z.string().nullable(),
  query: z.string().nullable(),
});
export type ShopPublicBanner = z.infer<typeof shopPublicBannerSchema>;

/** `GET /shop/home`. `brands`, `qualities` — filtr qiymatlari (8.3.3). */
export const shopHomeResponse = z.object({
  banners: z.array(shopPublicBannerSchema),
  featured: z.array(shopProductListItemSchema),
  types: z.array(z.object({ id: uuid, name: z.string() })),
  brands: z.array(z.object({ id: uuid, name: z.string().nullable() })),
  qualities: z.array(z.string()),
  contacts: shopContactsSchema,
});
export type ShopHome = z.infer<typeof shopHomeResponse>;

/** `GET|PUT /shop/cart`: joriy narx bilan (ko'rsatish uchun). */
export const shopCartResponse = z.object({
  items: z.array(
    z.object({
      id: uuid,
      code: z.string(),
      catalogNumber: z.string().nullable(),
      name: z.string(),
      imageUrl: z.string().nullable(),
      qty: z.number().int(),
      ...shopOfferFields,
    }),
  ),
  totalUzs: money,
  totalUsd: money.optional(),
});
export type ShopCart = z.infer<typeof shopCartResponse>;

/** `POST /shop/orders` → `201`. */
export const shopOrderCreatedResponse = z.object({
  id: uuid,
  number: z.string(),
  status: z.literal('NEW'),
  messageCode: z.literal('SHOP_ORDER_ACCEPTED'),
});

/** Mijoz buyurtmasi (8.3.6). */
export const shopMyOrderSchema = z.object({
  id: uuid,
  number: z.string(),
  createdAt: dateTime,
  status: shopOrderStatus,
  totalUzs: money,
  totalUsd: money.optional(),
  items: z.array(shopOrderItemSchema),
  delivery: z.object({ method: z.string(), address: z.string().nullable() }),
  comment: z.string().nullable(),
});
export type ShopMyOrder = z.infer<typeof shopMyOrderSchema>;
export const shopMyOrdersResponse = z.object({ items: z.array(shopMyOrderSchema) });

/** `GET|PATCH /shop/me`. */
export const shopMeResponse = z.object({
  id: uuid,
  kind: shopKind,
  name: z.string().nullable(),
  phone: z.string().nullable(),
  address: z.string().nullable(),
  contactPhone: z.string().nullable(),
});
export type ShopMe = z.infer<typeof shopMeResponse>;

/** Kirish/refresh javobi (8.3.2). `account` — faqat kirishda. */
export const shopTokenResponse = z.object({
  accessToken: z.string(),
  expiresIn: z.number().int(),
  account: z
    .object({ id: uuid, kind: shopKind, name: z.string().nullable(), phone: z.string().nullable() })
    .optional(),
});
export type ShopTokenResponse = z.infer<typeof shopTokenResponse>;

/** `GET /shop/balance` (faqat optom): manfiy — qarz. */
export const shopBalanceResponse = z.object({ balanceUzs: money, balanceUsd: money.optional() });
export type ShopBalance = z.infer<typeof shopBalanceResponse>;

/** `GET /shop/reconciliation` (faqat optom). */
export const shopReconciliationResponse = z.object({
  from: z.string(),
  to: z.string(),
  openingBalanceUzs: money,
  rows: z.array(
    z.object({
      date: z.string(),
      docType: z.enum(['OPENING', 'PURCHASE', 'RETURN', 'PAYMENT']),
      docNumber: z.string().nullable(),
      amountUzs: money,
      balanceUzs: money,
    }),
  ),
  closingBalanceUzs: money,
});
export type ShopReconciliation = z.infer<typeof shopReconciliationResponse>;
