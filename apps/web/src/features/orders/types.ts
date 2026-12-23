/**
 * 4-modul javob turlari — `@azauto/shared` `responses-sales.ts` sxemalaridan (F.3.2: sxema bitta joyda).
 * Pul — satr (`"125000.00"`), kurs — 4 xonali satr, son — satr (`"2"`).
 */
import type {
  InvoiceCreateResponse,
  OrderInvoice,
  OrderItem,
  OrderKind,
  OrderListItem,
  OrderPayment,
  OrderPreviewResponse,
  OrderStatus,
  OrderTab,
  OrderTotals,
  OrderView,
  ParsedLine,
  ParsedLineProduct,
  PaymentSource,
  PaymentState,
  PaymentStatus,
  PriceView,
  ProductSearchItem,
  RateSource,
  Segment,
  WholesaleCard,
  WholesaleColumn,
  WholesaleStage,
} from '@azauto/shared';

export type {
  InvoiceCreateResponse,
  OrderInvoice,
  OrderItem,
  OrderListItem,
  OrderPayment,
  OrderTotals,
  ParsedLine,
  ParsedLineProduct,
  PaymentSource,
  PaymentState,
  PaymentStatus,
  PriceView,
  WholesaleCard,
  WholesaleColumn,
};
export type OrderListPayment = OrderListItem['payments'][number];
export type Order = OrderView;
export type OrderPreview = OrderPreviewResponse;
export type Product = ProductSearchItem;

export type IdName = { id: string; name: string };

// ─── Ro'yxat (4.8.7) ─────────────────────────────────────────────────────────────────────────────

export type OrderListFilters = { tab: OrderTab; q?: string | undefined };

export type OrderCounts = { all: number; inProgress: number; delivered: number };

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

// ─── Tovar qidiruvi (4.5.5) ──────────────────────────────────────────────────────────────────────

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

/**
 * Bosqich o'zgartirish oqimi kerak qiladigan qism. `Order` ham, doska kartochkasi ham (`version`
 * kartochkada bor, 4.9.3 — qo'shimcha `GET /orders/:id` kerak emas) shunga mos.
 */
export type StageSubject = {
  id: string;
  label: string;
  version: number;
  wholesaleStage: WholesaleStage | null;
  totals?: { debtUzs?: string };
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
