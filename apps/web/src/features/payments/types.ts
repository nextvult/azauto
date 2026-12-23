import type { Currency, OrderStatus, RECEIPT_MATCHES, Segment } from '@azauto/shared';

/**
 * To'lov cheklari (tz/06 4.11). Javob sxemasi shared'da yo'q (docs/frontend-sorovlar.md №1), shuning uchun
 * tur backend `receipts.service.ts` `views()` javobiga AYNAN mos yozilgan. Pul — satr (`"300000.00"`).
 */
export type ReceiptMatch = (typeof RECEIPT_MATCHES)[number];
/** `ReceiptStatus` (4.22): `NEW` — tasdiqlanmagan, `CONFIRMED` — tasdiqlangan. */
export type ReceiptStatus = 'NEW' | 'CONFIRMED';

export type ReceiptOrderRef = {
  id: string;
  number: number;
  /** Prefiks bilan raqam (`Z1298`). */
  label: string;
  totalUzs: string;
};

export type Receipt = {
  id: string;
  clientId: string;
  segment: Segment;
  messageId: string | null;
  fileId: string | null;
  amount: string;
  currency: Currency;
  /** AI o'qigan to'lov vaqti (ISO). */
  paidAt: string | null;
  payerName: string | null;
  payeeName: string | null;
  cardLast4: string | null;
  /** `CLICK` / `PAYME` / `UZUM` / `BANK` / `OTHER` (9-modul yozadi, satr). */
  service: string | null;
  isSuccessful: boolean;
  orderId: string | null;
  matchStatus: ReceiptMatch;
  matchedBy: 'AUTO' | 'MANUAL' | null;
  status: ReceiptStatus;
  confirmedById: string | null;
  confirmedAt: string | null;
  createdAt: string;
  version: number;
  client: { id: string; name: string } | null;
  order: ReceiptOrderRef | null;
};

/** `GET /receipts` so'rov parametrlari (shared `receiptListQuery`, `cursor`/`limit` siz). */
export type ReceiptListFilters = {
  q?: string;
  amount?: string;
  status?: ReceiptStatus;
  match?: ReceiptMatch;
  /** `YYYY-MM-DD` (kompaniya vaqt zonasida, backend o'giradi). */
  from?: string;
  to?: string;
};

/** Bog'lash tanlovi uchun mijoz buyurtmasi (`GET /orders?clientId=` qatoridan kerakli qismi). */
export type ClientOrderOption = {
  id: string;
  label: string;
  totalUzs: string;
  status: OrderStatus;
};
