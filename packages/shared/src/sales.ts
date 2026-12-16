import { z } from 'zod';
import { SEGMENTS } from './roles.js';

/**
 * 4-modul (Sotuv) umumiy turlari va so'rov sxemalari. tz/06-modul-4-sotuv.md, shartnoma S.3.5.
 * Pul API'da satr (`"125000.00"`), hisob serverda `Decimal` bilan (4.7.1).
 */

export const CURRENCIES = ['UZS', 'USD'] as const;
export type Currency = (typeof CURRENCIES)[number];
export const ORDER_KINDS = ['STANDARD', 'MANUAL', 'EXTERNAL'] as const;
export type OrderKind = (typeof ORDER_KINDS)[number];
export const ORDER_STATUSES = ['NEW', 'CONFIRMED', 'DELIVERED', 'CANCELLED'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const WHOLESALE_STAGES = ['LIST_RECEIVED', 'PICKING', 'READY', 'SHIPPED', 'PAID'] as const;
export type WholesaleStage = (typeof WHOLESALE_STAGES)[number];
export const ORDER_TABS = ['ALL', 'IN_PROGRESS', 'DELIVERED', 'CANCELLED'] as const;
export type OrderTab = (typeof ORDER_TABS)[number];
export const RATE_SOURCES = ['ONE_C', 'MANUAL', 'SETTING'] as const;
export type RateSource = (typeof RATE_SOURCES)[number];
export const INVOICE_STATUSES = ['NEW', 'PENDING', 'PAID', 'CANCELLED'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];
export const INVOICE_CANCEL_REASONS = [
  'ORDER_CANCELLED',
  'SIBLING_PAID',
  'PROVIDER_CANCELLED',
  'REFUNDED',
  'EXPIRED',
] as const;
export type InvoiceCancelReason = (typeof INVOICE_CANCEL_REASONS)[number];
export const RECEIPT_MATCHES = ['MATCHED', 'MISMATCH', 'NO_ORDER'] as const;
export const RECEIPT_SERVICES = ['CLICK', 'PAYME', 'UZUM', 'BANK', 'OTHER'] as const;
/**
 * 4.21: `SETTLEMENT` to'lov usuli sifatida band. Provayder kodlari (`PAYME`, `CLICK`) standart
 * ro'yxatning o'zida qo'lda usul sifatida bor (masalan «Click»), shuning uchun ular band
 * qilinmaydi: online qator `source = ONLINE` bilan farqlanadi.
 */
export const RESERVED_PAYMENT_CODES = ['SETTLEMENT'] as const;

const uuid = z.uuid();
const version = z.number().int().min(0);
const booleanString = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((v) => v === true || v === 'true');
const limit = (def: number) => z.coerce.number().int().min(1).max(100).default(def);

/** Pul satri: 0 yoki musbat, 2 xonagacha. Son ham qabul qilinadi. */
export const amountField = z
  .union([z.number().min(0), z.string().trim()])
  .transform((v) => String(v))
  .pipe(z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, { error: 'MONEY_FORMAT' }));
/** Tovar soni: > 0, 3 xonagacha (4.8.1, 4-tekshiruv). */
export const quantityField = z
  .union([z.number().positive(), z.string().trim()])
  .transform((v) => String(v))
  .pipe(z.string().regex(/^\d{1,10}(\.\d{1,3})?$/, { error: 'QUANTITY_FORMAT' }))
  .refine((v) => Number(v) > 0, { error: 'MUST_BE_POSITIVE' });
/** Kurs: 1–1 000 000, 4 xonagacha (4.4.4). */
export const rateField = z
  .union([z.number(), z.string().trim()])
  .transform((v) => String(v))
  .pipe(z.string().regex(/^\d{1,7}(\.\d{1,4})?$/, { error: 'RATE_INVALID' }));

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const optText = (max: number) => z.string().trim().max(max).nullish();

// --- Kurs (4.4.5) ---
export const exchangeRateBody = z.object({ rate: rateField }).strict();
export const exchangeRatesQuery = z.object({ cursor: uuid.optional(), limit: limit(50) });

// --- Ma'lumotnomalar (4.5.3) ---
export const brandCreateBody = z.object({ name: text(1, 100) }).strict();
export const brandPatchBody = z
  .object({ name: text(1, 100).optional(), isActive: z.boolean().optional() })
  .strict();
export const categoriesPutBody = z
  .object({
    items: z
      .array(
        z
          .object({
            id: uuid.optional(),
            name: text(1, 100),
            position: z.number().int().min(0).max(10_000).optional(),
            isActive: z.boolean().default(true),
          })
          .strict(),
      )
      .max(500),
  })
  .strict();
export const warehousesPutBody = z
  .object({
    items: z
      .array(
        z
          .object({
            id: uuid.optional(),
            code: z.string().regex(/^[A-Z0-9_]{1,20}$/),
            name: text(1, 100),
            position: z.number().int().min(0).max(10_000).optional(),
            isActive: z.boolean().default(true),
            isDefaultRetail: z.boolean().default(false),
            isDefaultWholesale: z.boolean().default(false),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();

// --- Tovar (4.5.2, 4.5.3) ---
const productFields = {
  code: text(1, 50),
  catalogNumber: z.string().trim().min(1).max(50).nullish(),
  name: text(1, 300),
  fullName: optText(500),
  brandName: z.string().trim().min(1).max(100).nullish(),
  categoryId: uuid.nullish(),
  quality: z.string().trim().min(1).max(100).nullish(),
  unit: text(1, 20).optional(),
  manufacturer: optText(200),
  model: optText(200),
  color: optText(100),
  characteristics: optText(2000),
  description: optText(5000),
  imageUrl: z.url().max(2000).nullish(),
  retailPrice: amountField.nullish(),
  retailSalePrice: amountField.nullish(),
  wholesalePriceUsd: amountField.nullish(),
  costPrice: amountField.nullish(),
  costCurrency: z.enum(CURRENCIES).optional(),
  isHidden: z.boolean().optional(),
  prices: z
    .array(
      z
        .object({
          priceTypeCode: z.string().regex(/^[A-Z][A-Z0-9_]{1,49}$/),
          amount: amountField,
        })
        .strict(),
    )
    .max(50)
    .optional(),
  fits: z.array(text(1, 200)).max(500).optional(),
};
export const productCreateBody = z.object(productFields).strict();
export type ProductCreateBody = z.infer<typeof productCreateBody>;
export const productPatchBody = z
  .object({
    ...Object.fromEntries(
      Object.entries(productFields).map(([k, v]) => [k, (v as z.ZodType).optional()]),
    ),
    version,
  })
  .strict() as unknown as z.ZodType<Partial<ProductCreateBody> & { version: number }>;
export type ProductPatchBody = Partial<ProductCreateBody> & { version: number };
export const productStockBody = z
  .object({
    items: z
      .array(z.object({ warehouseId: uuid, quantity: amountQuantity() }).strict())
      .min(1)
      .max(100),
    note: optText(500),
  })
  .strict();

/** Qoldiq: 0 yoki musbat, 3 xonagacha. */
function amountQuantity() {
  return z
    .union([z.number().min(0), z.string().trim()])
    .transform((v) => String(v))
    .pipe(z.string().regex(/^\d{1,10}(\.\d{1,3})?$/, { error: 'QUANTITY_FORMAT' }));
}

export const productSearchQuery = z.object({
  q: z.string().trim().max(200).optional(),
  brandId: uuid.optional(),
  quality: z.string().trim().max(100).optional(),
  categoryId: uuid.optional(),
  fitVehicleModelId: uuid.optional(),
  clientVehicleId: uuid.optional(),
  inStock: booleanString.optional(),
  clientId: uuid.optional(),
  cursor: z.string().max(500).optional(),
  limit: limit(30),
});
export type ProductSearchQuery = z.infer<typeof productSearchQuery>;
export const productFacetsQuery = z.object({
  q: z.string().trim().max(200).optional(),
  categoryId: uuid.optional(),
});
export const productChatTextQuery = z.object({ clientId: uuid.optional() });

// --- Buyurtma (4.8, 4.9) ---
export const orderItemInput = z.object({ productId: uuid, quantity: quantityField }).strict();
export const paymentInput = z
  .object({
    method: z.string().regex(/^[A-Z_]{2,20}$/),
    amount: amountField,
    firmCode: z.string().trim().min(1).max(50).nullish(),
  })
  .strict();
export const orderCreateBody = z
  .object({
    clientId: uuid,
    vehicleId: uuid.nullish(),
    warehouseId: uuid.nullish(),
    quoteId: uuid.nullish(),
    note: optText(1000),
    items: z.array(orderItemInput).min(1).max(200),
    payments: z.array(paymentInput).max(20).optional(),
  })
  .strict();
export type OrderCreateBody = z.infer<typeof orderCreateBody>;
export const orderListQuery = z.object({
  tab: z.enum(ORDER_TABS).default('ALL'),
  q: z.string().trim().max(200).optional(),
  sellerId: uuid.optional(),
  clientId: uuid.optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  cursor: z.string().max(200).optional(),
  limit: limit(30),
});
export type OrderListQuery = z.infer<typeof orderListQuery>;
export const orderCountsQuery = orderListQuery.omit({ tab: true, cursor: true, limit: true });
export const orderDeliverBody = z
  .object({
    version,
    warehouseId: uuid.nullish(),
    payments: z.array(paymentInput).max(20).optional(),
  })
  .strict();
export const orderCancelBody = z.object({ reason: text(1, 500), version }).strict();
export const orderPatchBody = z
  .object({ note: optText(1000), vehicleId: uuid.nullish(), version })
  .strict();
export const wholesaleStageBody = z
  .object({
    direction: z.enum(['FORWARD', 'BACK']),
    version,
    notify: z.boolean().optional(),
    messageText: text(1, 2000).optional(),
    confirmUnpaid: z.boolean().optional(),
  })
  .strict();
export const wholesalePaymentBody = z
  .object({
    method: z.string().regex(/^[A-Z_]{2,20}$/),
    amount: amountField,
    currency: z.enum(CURRENCIES).optional(),
    firmCode: z.string().trim().min(1).max(50).nullish(),
    version,
  })
  .strict();
export const paymentVoidBody = z.object({ version: version.optional() }).strict();
export const parseListBody = z.object({ text: text(1, 20_000), clientId: uuid }).strict();
export const wholesaleBoardQuery = z.object({
  q: z.string().trim().max(200).optional(),
  includePaid: booleanString.default(false),
});
export const wholesaleBoardColumnQuery = z.object({
  q: z.string().trim().max(200).optional(),
  cursor: z.string().max(200).optional(),
  limit: limit(20),
});

// --- Online to'lov (4.10) ---
export const invoiceCreateBody = z.object({ amountUzs: amountField.optional() }).strict();
export const invoiceShareQuery = z.object({ groupId: uuid.optional() });
export const invoiceListQuery = z.object({
  status: z.enum(INVOICE_STATUSES).optional(),
  provider: z.string().max(30).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  // `status=PAID` da `(paidAt, id)` juftligi (base64url), aks holda `id`.
  cursor: z.string().max(200).optional(),
  limit: limit(50),
});

// --- Cheklar (4.11) ---
export const receiptListQuery = z.object({
  q: z.string().trim().max(200).optional(),
  amount: amountField.optional(),
  status: z.enum(['NEW', 'CONFIRMED']).optional(),
  match: z.enum(RECEIPT_MATCHES).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  cursor: uuid.optional(),
  limit: limit(50),
});
export const receiptPatchBody = z.object({ orderId: uuid.nullable(), version }).strict();

// --- Takliflar (4.12) ---
export const quoteCreateBody = z
  .object({ items: z.array(orderItemInput).min(1).max(200) })
  .strict();
export const quoteTextBody = z
  .object({ clientId: uuid, items: z.array(orderItemInput).min(1).max(200) })
  .strict();

// --- Prays-list (4.13) ---
export const priceListParams = z
  .object({
    format: z.enum(['PDF', 'XLSX']).default('XLSX'),
    priceTypeCode: z
      .string()
      .regex(/^[A-Z][A-Z0-9_]{1,49}$/)
      .optional(),
    brandIds: z.array(uuid).max(200).default([]),
    qualities: z.array(text(1, 100)).max(200).default([]),
    q: z.string().trim().max(200).default(''),
    inStockOnly: z.boolean().default(false),
    showUsd: z.boolean().optional(),
    showStock: z.boolean().default(false),
    showFits: z.boolean().default(true),
  })
  .strict();
export type PriceListParams = z.infer<typeof priceListParams>;

// --- Qo'shib sotish (4.14) ---
export const crossSellRulesPutBody = z
  .object({
    items: z
      .array(
        z
          .object({
            id: uuid.optional(),
            name: text(1, 100),
            segment: z.enum(SEGMENTS),
            offerCategoryId: uuid,
            packQuantity: quantityField.default('1'),
            maxOffers: z.number().int().min(1).max(10).default(2),
            cooldownDays: z.number().int().min(0).max(3650).default(30),
            requireVehicleFit: z.boolean().default(true),
            requireInStock: z.boolean().default(true),
            messageTemplate: z.object({ uz: text(1, 1000), ru: text(1, 1000) }).strict(),
            isActive: z.boolean().default(true),
            position: z.number().int().min(0).max(10_000).optional(),
          })
          .strict(),
      )
      .max(50),
  })
  .strict();
export const crossSellOfferBody = z.object({ ruleId: uuid, productId: uuid }).strict();

// --- Pochta (4.15) ---
export const postalCalculateBody = z
  .object({ weightGrams: z.number().int().min(1).max(1_000_000) })
  .strict();

// --- Xaridlar (4.16) ---
export const purchasesQuery = z.object({
  cursor: z.string().max(200).optional(),
  limit: limit(30),
});
