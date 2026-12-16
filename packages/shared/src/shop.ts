import { z } from 'zod';
import { loginField } from './schemas.js';

/** 8-modul: mijozlar uchun mobil do'kon (8.10). So'rov sxemalari. */

export const SHOP_ORDER_STATUSES = [
  'NEW',
  'CONFIRMED',
  'READY',
  'SHIPPED',
  'COMPLETED',
  'CANCELLED',
] as const;
export type ShopOrderStatusCode = (typeof SHOP_ORDER_STATUSES)[number];

/** 8.10.5 jadvali: xodim o'zgartiradigan holat o'tishlari. */
export const SHOP_ORDER_TRANSITIONS: Readonly<
  Record<ShopOrderStatusCode, readonly ShopOrderStatusCode[]>
> = {
  NEW: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['READY', 'CANCELLED'],
  READY: ['SHIPPED', 'COMPLETED', 'CANCELLED'],
  SHIPPED: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};

const phone = z.string().trim().min(3).max(30);
const deviceId = z.string().trim().min(1).max(100);

export const shopOtpRequestBody = z.object({ phone, deviceId: deviceId.optional() });
export const shopOtpVerifyBody = z.object({
  phone,
  code: z.string().regex(/^\d{4}$/),
  name: z.string().trim().min(1).max(150).optional(),
  deviceId: deviceId.optional(),
});
export type ShopOtpVerifyBody = z.infer<typeof shopOtpVerifyBody>;

export const shopLoginBody = z.object({
  login: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(128),
});

export const shopAccountPutBody = z.object({
  login: loginField,
  password: z.string().min(8).max(128).optional(),
  isBlocked: z.boolean().optional(),
});
export type ShopAccountPutBody = z.infer<typeof shopAccountPutBody>;

export const shopProductsQuery = z.object({
  q: z.string().trim().max(100).optional(),
  vehicle: z.uuid().optional(),
  type: z.uuid().optional(),
  brand: z.uuid().optional(),
  quality: z.string().trim().max(50).optional(),
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(40).default(20),
});
export type ShopProductsQuery = z.infer<typeof shopProductsQuery>;

export const shopCartPutBody = z.object({
  items: z.array(z.object({ productId: z.uuid(), qty: z.number().int().min(1).max(999) })).max(200),
});
export type ShopCartPutBody = z.infer<typeof shopCartPutBody>;

export const shopOrderCreateBody = z.object({
  delivery: z.object({
    method: z.string().regex(/^[A-Z_]{2,20}$/),
    address: z.string().trim().min(1).max(300).optional(),
  }),
  comment: z.string().trim().max(500).optional(),
});
export type ShopOrderCreateBody = z.infer<typeof shopOrderCreateBody>;

export const shopMePatchBody = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  address: z.string().trim().max(300).nullable().optional(),
});

export const shopPhoneVerifyBody = z.object({ phone, code: z.string().regex(/^\d{4}$/) });

export const shopReconciliationQuery = z.object({
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export const shopAdminOrdersQuery = z.object({
  status: z.enum(SHOP_ORDER_STATUSES).optional(),
  q: z.string().trim().min(1).max(100).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const shopOrderStatusBody = z.object({
  status: z.enum(SHOP_ORDER_STATUSES),
  version: z.number().int().min(0),
});

export const shopBannerBody = z.object({
  imageFileId: z.uuid(),
  title: z.string().trim().max(100).nullable().optional(),
  query: z.string().trim().max(100).nullable().optional(),
  position: z.number().int().min(0).max(1000).optional(),
  isActive: z.boolean().optional(),
});
export const shopBannerPatchBody = shopBannerBody.partial();
