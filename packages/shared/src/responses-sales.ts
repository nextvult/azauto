import { z } from 'zod';
import {
  CURRENCIES,
  INVOICE_CANCEL_REASONS,
  INVOICE_STATUSES,
  ORDER_KINDS,
  ORDER_STATUSES,
  RATE_SOURCES,
  RECEIPT_MATCHES,
  WHOLESALE_STAGES,
} from './sales.js';
import { SEGMENTS } from './roles.js';

/**
 * 4-modul JAVOB sxemalari (F.3.2): shakl `apps/api/src/modules/sales/**` DTO'siga aynan mos.
 * Pul — satr (`"125000.00"`), kurs — 4 xonali satr, son — satr, vaqt — ISO satr.
 */

const dateTime = z.string();
const uuid = z.uuid();
const money = z.string();
const currency = z.enum(CURRENCIES);
const idName = z.object({ id: uuid, name: z.string() });

// ---------- Buyurtma oynasi (4.8.8) ----------

export const orderItemSchema = z.object({
  id: uuid,
  position: z.number().int(),
  productId: uuid,
  productCode: z.string(),
  catalogNumber: z.string().nullable(),
  name: z.string(),
  brandId: uuid.nullable(),
  brandName: z.string().nullable(),
  categoryId: uuid.nullable(),
  unit: z.string(),
  quantity: z.string(),
  unitPriceUzs: money,
  listPriceUzs: money,
  priceSource: z.string(),
  priceOriginal: money,
  priceCurrency: currency,
  lineTotalUzs: money,
  /** Faqat `products.costPrice` huquqi bilan (4.3.2). */
  unitCostUzs: money.nullable().optional(),
});
export type OrderItem = z.infer<typeof orderItemSchema>;

export const PAYMENT_SOURCES = ['MANUAL', 'ONLINE', 'SETTLEMENT'] as const;
export const PAYMENT_STATUSES = ['PLANNED', 'ACCEPTED', 'VOIDED'] as const;
export type PaymentSource = (typeof PAYMENT_SOURCES)[number];
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const orderPaymentSchema = z.object({
  id: uuid,
  method: z.string(),
  methodName: z.string(),
  currency,
  amount: money,
  amountUzs: money,
  firmCode: z.string().nullable(),
  source: z.enum(PAYMENT_SOURCES),
  status: z.enum(PAYMENT_STATUSES),
  invoiceId: uuid.nullable(),
  createdAt: dateTime,
  acceptedAt: dateTime.nullable(),
  voidedAt: dateTime.nullable(),
});
export type OrderPayment = z.infer<typeof orderPaymentSchema>;

export const orderInvoiceSchema = z.object({
  id: uuid,
  number: z.number().int(),
  groupId: uuid,
  provider: z.string(),
  amountUzs: money,
  status: z.enum(INVOICE_STATUSES),
  paymentUrl: z.string(),
  cancelReason: z.enum(INVOICE_CANCEL_REASONS).nullable(),
  createdAt: dateTime,
  paidAt: dateTime.nullable(),
});
export type OrderInvoice = z.infer<typeof orderInvoiceSchema>;

export const orderTotalsSchema = z.object({
  totalUzs: money,
  totalUsd: money,
  paidUzs: money,
  acceptedUzs: money,
  plannedUzs: money,
  unpaidUzs: money,
  overpaidUzs: money,
  /** Dona. */
  discountUzs: money.optional(),
  /** Optom. */
  debtUzs: money.optional(),
});
export type OrderTotals = z.infer<typeof orderTotalsSchema>;

export const orderViewSchema = z.object({
  id: uuid,
  number: z.number().int(),
  label: z.string(),
  segment: z.enum(SEGMENTS),
  kind: z.enum(ORDER_KINDS),
  status: z.enum(ORDER_STATUSES),
  wholesaleStage: z.enum(WHOLESALE_STAGES).nullable(),
  wholesaleStageChangedAt: dateTime.nullable(),
  externalNumber: z.string().nullable(),
  externalSource: z.string().nullable(),
  isTest: z.boolean(),
  client: z.object({
    id: uuid,
    name: z.string(),
    phone: z.string().nullable(),
    locale: z.enum(['uz', 'ru']),
  }),
  dealId: uuid.nullable(),
  vehicle: z
    .object({
      id: uuid,
      model: z.string(),
      year: z.number().int().nullable(),
      vehicleTypeCode: z.string().nullable(),
    })
    .nullable(),
  seller: idName.nullable(),
  warehouse: z.object({ id: uuid, code: z.string(), name: z.string() }).nullable(),
  rate: z.string(),
  rateSource: z.enum(RATE_SOURCES),
  itemsQuantity: z.string(),
  itemsSummary: z.string(),
  note: z.string().nullable(),
  quoteId: uuid.nullable(),
  postSaleTaskId: uuid.nullable(),
  items: z.array(orderItemSchema),
  payments: z.array(orderPaymentSchema),
  invoices: z.array(orderInvoiceSchema),
  totals: orderTotalsSchema,
  steps: z.object({
    created: dateTime,
    confirmed: dateTime.nullable(),
    delivered: dateTime.nullable(),
    cancelled: dateTime.nullable(),
  }),
  cancelReason: z.string().nullable(),
  createdAt: dateTime,
  updatedAt: dateTime,
  version: z.number().int(),
  can: z.object({
    deliver: z.boolean(),
    cancel: z.boolean(),
    createInvoice: z.boolean(),
    moveStage: z.boolean(),
  }),
});
export type OrderView = z.infer<typeof orderViewSchema>;

/** `POST /orders` javobi. */
export const orderCreateResponse = z.object({ created: z.boolean(), order: orderViewSchema });
export type OrderCreateResponse = z.infer<typeof orderCreateResponse>;

// ---------- Ro'yxat (4.8.7) ----------

export const orderListPaymentSchema = z.object({
  method: z.string(),
  methodName: z.string(),
  currency,
  amount: money,
  firmCode: z.string().nullable(),
});

export const orderListItemSchema = z.object({
  id: uuid,
  number: z.number().int(),
  label: z.string(),
  createdAt: dateTime,
  externalNumber: z.string().nullable(),
  warehouse: idName.nullable(),
  client: idName,
  seller: idName.nullable(),
  itemsSummary: z.string(),
  totalUzs: money,
  totalUsd: money,
  payments: z.array(orderListPaymentSchema),
  discountUzs: money.optional(),
  debtUzs: money.optional(),
  status: z.enum(ORDER_STATUSES),
  kind: z.enum(ORDER_KINDS),
});
export type OrderListItem = z.infer<typeof orderListItemSchema>;

/** Ro'yxat jami: joriy filtrlar bo'yicha, sahifalashsiz (4-modul, 54-qaror). */
export const listSummarySchema = z.object({ count: z.number().int(), totalUzs: money });
export type ListSummary = z.infer<typeof listSummarySchema>;

export const orderListResponse = z.object({
  items: z.array(orderListItemSchema),
  nextCursor: z.string().nullable(),
  summary: listSummarySchema,
});
export type OrderListResponse = z.infer<typeof orderListResponse>;

/** `GET /orders/counts`. */
export const orderCountsResponse = z.object({
  all: z.number().int(),
  inProgress: z.number().int(),
  delivered: z.number().int(),
});
export type OrderCountsResponse = z.infer<typeof orderCountsResponse>;

// ---------- Oldindan hisob (4.8.2) ----------

export const PAYMENT_STATES = ['FULL', 'PARTIAL', 'EXCEEDS', 'EMPTY'] as const;
export type PaymentState = (typeof PAYMENT_STATES)[number];

export const orderPreviewResponse = z.object({
  items: z.array(
    z.object({
      productId: uuid,
      name: z.string(),
      brandName: z.string().nullable(),
      quantity: z.string(),
      unitPriceUzs: money,
      listPriceUzs: money,
      discountPercent: z.number(),
      priceSource: z.string(),
      lineTotalUzs: money,
      available: z.string(),
      stockOk: z.boolean(),
      /** Faqat `products.costPrice` huquqi bilan. */
      unitCostUzs: money.nullable().optional(),
    }),
  ),
  rate: z.string(),
  totalUzs: money,
  totalUsd: money,
  paidUzs: money,
  discountUzs: money.optional(),
  debtUzs: money.optional(),
  paymentState: z.enum(PAYMENT_STATES),
  errors: z.array(
    z.object({ code: z.string(), details: z.record(z.string(), z.unknown()).optional() }),
  ),
});
export type OrderPreviewResponse = z.infer<typeof orderPreviewResponse>;

// ---------- Tovar qidiruvi (4.5.5) ----------

export const priceViewSchema = z.object({
  unitPriceUzs: money,
  listPriceUzs: money,
  discountPercent: z.number(),
  priceUsd: money,
  source: z.enum(['RETAIL', 'WHOLESALE', 'PRICE_TYPE']),
  retailPriceUzs: money.optional(),
});
export type PriceView = z.infer<typeof priceViewSchema>;

export const productSearchItemSchema = z.object({
  id: uuid,
  code: z.string(),
  catalogNumber: z.string().nullable(),
  name: z.string(),
  brand: z.object({ id: uuid, name: z.string().nullable() }).nullable(),
  quality: z.string().nullable(),
  unit: z.string(),
  imageUrl: z.string().nullable(),
  fitsNames: z.object({ names: z.array(z.string()), total: z.number().int() }),
  fits: z.boolean(),
  stocks: z.array(z.object({ warehouseId: uuid, quantity: z.string() })),
  available: z.string(),
  price: priceViewSchema.nullable(),
  /** Faqat `products.costPrice` huquqi bilan. */
  costPrice: money.nullable().optional(),
  costCurrency: currency.optional(),
});
export type ProductSearchItem = z.infer<typeof productSearchItemSchema>;

export const productSearchResponse = z.object({
  items: z.array(productSearchItemSchema),
  nextCursor: z.string().nullable(),
});
export type ProductSearchResponse = z.infer<typeof productSearchResponse>;

// ---------- Optom (4.9) ----------

export const parsedLineProductSchema = z.object({
  id: uuid,
  code: z.string(),
  catalogNumber: z.string().nullable(),
  name: z.string(),
  brand: z.string().nullable(),
  available: z.string(),
  price: priceViewSchema.nullable(),
});

export type ParsedLineProduct = z.infer<typeof parsedLineProductSchema>;

/** `POST /orders/wholesale/parse-list` qatori. */
export const parsedLineSchema = z.object({
  raw: z.string(),
  query: z.string(),
  quantity: z.string(),
  status: z.enum(['FOUND', 'AMBIGUOUS', 'NOT_FOUND']),
  product: parsedLineProductSchema.optional(),
  candidates: z.array(parsedLineProductSchema).optional(),
});
export type ParsedLine = z.infer<typeof parsedLineSchema>;
export const parseListResponse = z.object({ lines: z.array(parsedLineSchema) });
export type ParseListResponse = z.infer<typeof parseListResponse>;

/** Optom doskasi kartochkasi (4.9.3). `version` — bosqich o'zgartirishda to'g'ridan-to'g'ri yuboriladi. */
export const wholesaleCardSchema = z.object({
  id: uuid,
  number: z.number().int(),
  label: z.string(),
  createdAt: dateTime,
  shopName: z.string().nullable(),
  clientName: z.string(),
  itemsQuantity: z.string(),
  totalUzs: money,
  debtUzs: money.optional(),
  wholesaleStageChangedAt: dateTime,
  version: z.number().int(),
});
export type WholesaleCard = z.infer<typeof wholesaleCardSchema>;

export const wholesaleColumnSchema = z.object({
  stage: z.enum(WHOLESALE_STAGES),
  count: z.number().int(),
  sumUzs: money,
  items: z.array(wholesaleCardSchema),
  nextCursor: z.string().nullable(),
});
export type WholesaleColumn = z.infer<typeof wholesaleColumnSchema>;
export const wholesaleBoardResponse = z.object({ columns: z.array(wholesaleColumnSchema) });
export type WholesaleBoardResponse = z.infer<typeof wholesaleBoardResponse>;
export const wholesaleBoardColumnResponse = z.object({
  items: z.array(wholesaleCardSchema),
  nextCursor: z.string().nullable(),
});

// ---------- Online to'lov (4.10) ----------

/** `POST /orders/:id/invoices` javobi. */
export const invoiceCreateResponse = z.object({
  groupId: uuid,
  invoices: z.array(
    z.object({
      id: uuid,
      provider: z.string(),
      amountUzs: money,
      status: z.enum(INVOICE_STATUSES),
      paymentUrl: z.string(),
    }),
  ),
  errors: z.array(z.object({ provider: z.string(), code: z.string() })).optional(),
});
export type InvoiceCreateResponse = z.infer<typeof invoiceCreateResponse>;

// ---------- Cheklar (4.11) ----------

export const receiptFileSchema = z.object({
  url: z.string(),
  /** Rasm bo'lmasa (PDF) `null`. */
  previewUrl: z.string().nullable(),
  mime: z.string(),
});
export type ReceiptFile = z.infer<typeof receiptFileSchema>;

export const receiptSchema = z.object({
  id: uuid,
  clientId: uuid,
  segment: z.enum(SEGMENTS),
  messageId: uuid.nullable(),
  fileId: uuid.nullable(),
  /** Imzolangan havola; fayl yo'q yoki tayyor emas bo'lsa `null`. */
  file: receiptFileSchema.nullable(),
  amount: money,
  currency,
  paidAt: dateTime.nullable(),
  payerName: z.string().nullable(),
  payeeName: z.string().nullable(),
  cardLast4: z.string().nullable(),
  service: z.string().nullable(),
  isSuccessful: z.boolean(),
  orderId: uuid.nullable(),
  matchStatus: z.enum(RECEIPT_MATCHES),
  matchedBy: z.enum(['AUTO', 'MANUAL']).nullable(),
  status: z.enum(['NEW', 'CONFIRMED']),
  confirmedById: uuid.nullable(),
  confirmedAt: dateTime.nullable(),
  createdAt: dateTime,
  version: z.number().int(),
  client: idName.nullable(),
  order: z
    .object({ id: uuid, number: z.number().int(), label: z.string(), totalUzs: money })
    .nullable(),
});
export type ReceiptView = z.infer<typeof receiptSchema>;

export const receiptListResponse = z.object({
  items: z.array(receiptSchema),
  nextCursor: z.string().nullable(),
  summary: listSummarySchema,
});
export type ReceiptListResponse = z.infer<typeof receiptListResponse>;
