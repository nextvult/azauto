/**
 * 4-modul javob turlari — backendga AYNAN mos (`apps/api/src/modules/sales/orders.core.ts`
 * `orderView`, `orders.service.ts` `listOrders`/`previewOrder`, `products.service.ts` `decorate`,
 * `wholesale.service.ts`, `invoices.service.ts`). Shared'da javob sxemalari yo'q
 * (docs/frontend-sorovlar.md №1) — kelganda shu fayl `@azauto/shared` importiga almashadi.
 * Pul — satr (`"125000.00"`), kurs — 4 xonali satr, son — satr (`"2"`).
 */
import type {
  Currency,
  InvoiceCancelReason,
  InvoiceStatus,
  OrderKind,
  OrderStatus,
  OrderTab,
  RateSource,
  Segment,
  WholesaleStage,
} from '@azauto/shared';

export type IdName = { id: string; name: string };

// ─── Ro'yxat (4.8.7) ─────────────────────────────────────────────────────────────────────────────

export type OrderListPayment = {
  method: string;
  methodName: string;
  currency: Currency;
  amount: string;
  firmCode: string | null;
};

export type OrderListItem = {
  id: string;
  number: number;
  /** `orders.numberPrefix` + raqam (`Z1234`). */
  label: string;
  createdAt: string;
  externalNumber: string | null;
  warehouse: IdName | null;
  client: IdName;
  seller: IdName | null;
  itemsSummary: string;
  totalUzs: string;
  totalUsd: string;
  payments: OrderListPayment[];
  /** Dona. */
  discountUzs?: string;
  /** Optom. */
  debtUzs?: string;
  status: OrderStatus;
  kind: OrderKind;
};

export type OrderListFilters = { tab: OrderTab; q?: string | undefined };

export type OrderCounts = { all: number; inProgress: number; delivered: number };

// ─── Buyurtma oynasi (4.8.8) ─────────────────────────────────────────────────────────────────────

export type OrderItem = {
  id: string;
  position: number;
  productId: string;
  productCode: string;
  catalogNumber: string | null;
  name: string;
  brandId: string | null;
  brandName: string | null;
  categoryId: string | null;
  unit: string;
  quantity: string;
  unitPriceUzs: string;
  listPriceUzs: string;
  priceSource: string;
  priceOriginal: string;
  priceCurrency: Currency;
  lineTotalUzs: string;
  /** Faqat `products.costPrice` bilan (4.3.2). */
  unitCostUzs?: string | null;
};

export type PaymentSource = 'MANUAL' | 'ONLINE' | 'SETTLEMENT';
export type PaymentStatus = 'PLANNED' | 'ACCEPTED' | 'VOIDED';

export type OrderPayment = {
  id: string;
  method: string;
  methodName: string;
  currency: Currency;
  amount: string;
  amountUzs: string;
  firmCode: string | null;
  source: PaymentSource;
  status: PaymentStatus;
  invoiceId: string | null;
  createdAt: string;
  acceptedAt: string | null;
  voidedAt: string | null;
};

export type OrderInvoice = {
  id: string;
  number: number;
  groupId: string;
  provider: string;
  amountUzs: string;
  status: InvoiceStatus;
  paymentUrl: string;
  cancelReason: InvoiceCancelReason | null;
  createdAt: string;
  paidAt: string | null;
};

export type OrderTotals = {
  totalUzs: string;
  totalUsd: string;
  paidUzs: string;
  acceptedUzs: string;
  plannedUzs: string;
  unpaidUzs: string;
  overpaidUzs: string;
  discountUzs?: string;
  debtUzs?: string;
};

export type Order = {
  id: string;
  number: number;
  label: string;
  segment: Segment;
  kind: OrderKind;
  status: OrderStatus;
  wholesaleStage: WholesaleStage | null;
  wholesaleStageChangedAt: string | null;
  externalNumber: string | null;
  externalSource: string | null;
  isTest: boolean;
  client: { id: string; name: string; phone: string | null; locale: 'uz' | 'ru' };
  dealId: string | null;
  vehicle: {
    id: string;
    model: string;
    year: number | null;
    vehicleTypeCode: string | null;
  } | null;
  seller: IdName | null;
  warehouse: { id: string; code: string; name: string } | null;
  rate: string;
  rateSource: RateSource;
  itemsQuantity: string;
  itemsSummary: string;
  note: string | null;
  quoteId: string | null;
  postSaleTaskId: string | null;
  items: OrderItem[];
  payments: OrderPayment[];
  invoices: OrderInvoice[];
  totals: OrderTotals;
  steps: {
    created: string;
    confirmed: string | null;
    delivered: string | null;
    cancelled: string | null;
  };
  cancelReason: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
  can: { deliver: boolean; cancel: boolean; createInvoice: boolean; moveStage: boolean };
};

// ─── Yaratish va oldindan hisob (4.8.1, 4.8.2) ──────────────────────────────────────────────────

export type PaymentInput = { method: string; amount: string; firmCode?: string | null };

export type OrderCreateBody = {
  clientId: string;
  vehicleId?: string | null;
  warehouseId?: string | null;
  note?: string | null;
  items: { productId: string; quantity: string }[];
  payments?: PaymentInput[];
};

export type PaymentState = 'FULL' | 'PARTIAL' | 'EXCEEDS' | 'EMPTY';

export type OrderPreview = {
  items: {
    productId: string;
    name: string;
    brandName: string | null;
    quantity: string;
    unitPriceUzs: string;
    listPriceUzs: string;
    discountPercent: number;
    priceSource: string;
    lineTotalUzs: string;
    available: string;
    stockOk: boolean;
  }[];
  rate: string;
  totalUzs: string;
  totalUsd: string;
  paidUzs: string;
  discountUzs?: string;
  debtUzs?: string;
  paymentState: PaymentState;
  errors: { code: string; details?: Record<string, unknown> }[];
};

// ─── Tovar qidiruvi (4.5.5) ──────────────────────────────────────────────────────────────────────

export type PriceView = {
  unitPriceUzs: string;
  listPriceUzs: string;
  discountPercent: number;
  priceUsd: string;
  source: 'RETAIL' | 'WHOLESALE' | 'PRICE_TYPE';
  retailPriceUzs?: string;
};

export type Product = {
  id: string;
  code: string;
  catalogNumber: string | null;
  name: string;
  brand: { id: string; name: string | null } | null;
  quality: string | null;
  unit: string;
  imageUrl: string | null;
  fitsNames: { names: string[]; total: number };
  /** Tanlangan mashinaga mos («Mos» belgisi). */
  fits: boolean;
  stocks: { warehouseId: string; quantity: string }[];
  /** Jami qoldiq minus bron (4.7.3). */
  available: string;
  price: PriceView | null;
};

export type ProductFilters = {
  q?: string | undefined;
  brandId?: string | undefined;
  quality?: string | undefined;
  fitVehicleModelId?: string | undefined;
  clientVehicleId?: string | undefined;
  clientId?: string | undefined;
};

export type ProductFacets = {
  brands: { id: string; name: string | null; count: number }[];
  qualities: { quality: string; count: number }[];
};

export type VehicleTree = {
  make: string;
  models: {
    vehicleModelId: string;
    model: string;
    imageUrl: string | null;
    productCount: number;
  }[];
}[];

export type Warehouse = {
  id: string;
  code: string;
  name: string;
  position: number;
  isActive: boolean;
  isDefaultRetail: boolean;
  isDefaultWholesale: boolean;
};

export type CurrentRate = { rate: string; source: RateSource; effectiveAt: string | null };

// ─── Mijoz (1-modul, buyurtma oynasi uchun kerakli qism) ─────────────────────────────────────────

/** `GET /clients?q=` qatori. */
export type ClientOption = {
  id: string;
  number: number;
  name: string;
  primaryPhone: string | null;
  ownerName: string | null;
  channel: string | null;
};

/** `GET /clients/:id` dan kerakli qism. */
export type ClientDetail = {
  id: string;
  number: number;
  name: string;
  phones: { e164: string; isPrimary?: boolean }[];
  vehicles: { id: string; model: string; year: number | null }[];
  owner: { id: string; name: string } | null;
  wholesaleProfile: { shopName: string | null; priceType: string | null } | null;
};

// ─── Optom (4.9) ─────────────────────────────────────────────────────────────────────────────────

export type ParsedLineProduct = {
  id: string;
  code: string;
  catalogNumber: string | null;
  name: string;
  brand: string | null;
  available: string;
  price: PriceView | null;
};

export type ParsedLine = {
  raw: string;
  query: string;
  quantity: string;
  status: 'FOUND' | 'AMBIGUOUS' | 'NOT_FOUND';
  product?: ParsedLineProduct;
  candidates?: ParsedLineProduct[];
};

export type WholesaleCard = {
  id: string;
  number: number;
  label: string;
  createdAt: string;
  shopName: string | null;
  clientName: string;
  itemsQuantity: string;
  totalUzs: string;
  debtUzs?: string;
  wholesaleStageChangedAt: string;
};

export type WholesaleColumn = {
  stage: WholesaleStage;
  count: number;
  sumUzs: string;
  items: WholesaleCard[];
  nextCursor: string | null;
};

export type StageChangeBody = {
  direction: 'FORWARD' | 'BACK';
  version: number;
  notify?: boolean;
  messageText?: string;
  confirmUnpaid?: boolean;
};

export type StageChangeResponse = {
  order: Order;
  notification?: { sent: boolean; reason?: string };
};

// ─── Online to'lov (4.10) ────────────────────────────────────────────────────────────────────────

export type InvoiceCreateResponse = {
  groupId: string;
  invoices: {
    id: string;
    provider: string;
    amountUzs: string;
    status: InvoiceStatus;
    paymentUrl: string;
  }[];
  errors?: { provider: string; code: string }[];
};

// ─── Mijoz kartasidagi «Xaridlar» (4.16.1, `GET /clients/:id/purchases`) ─────────────────────────

export type PurchaseOrder = {
  id: string;
  number: number;
  label: string;
  status: OrderStatus;
  kind: OrderKind;
  segment: Segment;
  createdAt: string;
  deliveredAt: string | null;
  itemsSummary: string;
  totalUzs: string;
  acceptedUzs: string;
};

export type PurchaseQuote = {
  id: string;
  totalUzs: string;
  createdAt: string;
  createdById: string;
  lastOrderId: string | null;
  itemsCount: number;
};

export type ClientPurchases = {
  summary: { count: number; sumUzs: string; lastPurchaseAt: string | null; debtUzs: string };
  orders: { items: PurchaseOrder[]; nextCursor: string | null };
  quotes: PurchaseQuote[];
};
