import type { OrderStatus, RECEIPT_MATCHES, ReceiptFile, ReceiptView } from '@azauto/shared';

/** To'lov cheklari (tz/06 4.11). Javob turi `@azauto/shared` `receiptSchema` dan (F.3.2). Pul — satr. */
export type Receipt = ReceiptView;
export type ReceiptMatch = (typeof RECEIPT_MATCHES)[number];
/** `ReceiptStatus` (4.22): `NEW` — tasdiqlanmagan, `CONFIRMED` — tasdiqlangan. */
export type ReceiptStatus = Receipt['status'];

export type ReceiptOrderRef = NonNullable<Receipt['order']>;
export type { ReceiptFile };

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
