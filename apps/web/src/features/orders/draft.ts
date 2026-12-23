/**
 * «Yangi buyurtma» formasi holati (sof funksiyalar) + qoralama saqlash. Narx, qoldiq va tekshiruv
 * serverda (4.6.3, 4.8.2); bu yerda faqat ekrandagi yozuvni API tanasiga aylantirish, avtomatik naqd
 * (manba 2.2, 7-qadam) va darhol ko'rinadigan jami (narx tovar qidiruvi javobidan, tiyinda).
 */
import type { Segment, SettingValue } from '@azauto/shared';
import { sessionStore } from '@/lib/storage';
import { uuid } from '@/lib/uuid';
import { amountOf, fromTiyin, inputTiyin, isAmountInvalid, lineTotal, toTiyin } from './money';
import type { OrderCreateBody, ParsedLineProduct, PaymentInput, Product } from './types';

export type PaymentMethod = SettingValue<'orders.paymentMethods'>[number];

/** Savatdagi qator: tovar qidiruvidan olingan narx va qoldiq nusxasi (ko'rsatish uchun). */
export type CartLine = {
  productId: string;
  qty: number;
  name: string;
  brand: string | null;
  code: string;
  unitPriceUzs: string;
  listPriceUzs: string;
  discountPercent: number;
  priceUsd: string;
  retailPriceUzs?: string | undefined;
  available: string;
};

/** Qidiruvdan tanlangan mijoz (`GET /clients`). */
export type PickedClient = {
  id: string;
  number: number;
  name: string;
  phone: string | null;
  ownerName: string | null;
  channel: string | null;
};

export type Draft = {
  segment: Segment;
  client: PickedClient | null;
  /** Mijoz qidiruvi ochiqmi («Almashtirish»). */
  searching: boolean;
  vehicleId: string | null;
  cart: CartLine[];
  /** `null` — segmentning standart ombori (server tanlaydi, 4.8.1). */
  warehouseId: string | null;
  note: string;
  /** To'lov usuli kodi → yozuv. */
  pay: Record<string, string>;
  /** Dona: naqd qo'lda kiritilganmi (aks holda qolgan summa avtomatik). */
  cashManual: boolean;
  firmCode: string;
  /** 4.8.1: `Idempotency-Key` — qayta yuborishda (aloqa uzilganda) o'zgarmaydi. */
  key: string;
};

export const CASH = 'CASH';

export function initialDraft(segment: Segment): Draft {
  return {
    segment,
    client: null,
    searching: true,
    vehicleId: null,
    cart: [],
    warehouseId: null,
    note: '',
    pay: {},
    cashManual: false,
    firmCode: '',
    key: uuid(),
  };
}

export function cartLineOf(p: Product, qty: number): CartLine | null {
  if (!p.price) return null;
  return {
    productId: p.id,
    qty,
    name: p.name,
    brand: p.brand?.name ?? null,
    code: p.catalogNumber ?? p.code,
    unitPriceUzs: p.price.unitPriceUzs,
    listPriceUzs: p.price.listPriceUzs,
    discountPercent: p.price.discountPercent,
    priceUsd: p.price.priceUsd,
    retailPriceUzs: p.price.retailPriceUzs,
    available: p.available,
  };
}

/** «Ro'yxatni qo'yish» natijasidan savat qatori (4.9.2). */
export function cartLineFromParsed(p: ParsedLineProduct, qty: number): CartLine | null {
  if (!p.price) return null;
  return {
    productId: p.id,
    qty,
    name: p.name,
    brand: p.brand,
    code: p.catalogNumber ?? p.code,
    unitPriceUzs: p.price.unitPriceUzs,
    listPriceUzs: p.price.listPriceUzs,
    discountPercent: p.price.discountPercent,
    priceUsd: p.price.priceUsd,
    retailPriceUzs: p.price.retailPriceUzs,
    available: p.available,
  };
}

/** Mavjud qoldiq (butun dona, pastga): `"3.000"` → 3. */
export function availableQty(s: string): number {
  const t = toTiyin(s);
  return t === null ? 0 : Number(t / 100n);
}

export type LocalState = 'empty' | 'over' | 'zero' | 'full' | 'discount' | 'debt';

export type DraftTotals = {
  total: bigint;
  pieces: number;
  kinds: number;
  /** Naqd maydonida ko'rinadigan qiymat (dona, avtomatik bo'lsa hisoblangan). */
  cashShown: string;
  paid: bigint;
  state: LocalState;
  /** Ortiqcha yoki to'lanmagan farq (tiyin). */
  diff: bigint;
  /** Noto'g'ri yozilgan to'lov maydonlari (usul kodlari). */
  invalid: string[];
  firmMissing: boolean;
};

const active = (methods: readonly PaymentMethod[]) => methods.filter((m) => m.isActive !== false);

/** Ekrandagi jami va to'lov holati (4.7.3 formulalari; server preview bilan bir xil). */
export function draftTotals(
  d: Draft,
  methods: readonly PaymentMethod[],
  rate: string,
): DraftTotals {
  const total = d.cart.reduce((s, l) => s + lineTotal(l.qty, l.unitPriceUzs), 0n);
  const pieces = d.cart.reduce((s, l) => s + l.qty, 0);
  const list = active(methods);
  const others = list
    .filter((m) => m.code !== CASH)
    .reduce((s, m) => s + inputTiyin(d.pay[m.code] ?? '', m.currency, rate), 0n);
  const auto = d.segment === 'RETAIL' && !d.cashManual;
  const autoCash = total > others ? total - others : 0n;
  const cashShown = auto
    ? autoCash > 0n
      ? fromTiyin(autoCash).replace(/\.00$/, '')
      : ''
    : (d.pay[CASH] ?? '');
  const hasCash = list.some((m) => m.code === CASH);
  const paid = others + (hasCash ? inputTiyin(cashShown, 'UZS', rate) : 0n);
  const invalid = list
    .filter((m) => isAmountInvalid(m.code === CASH ? cashShown : (d.pay[m.code] ?? ''), m.currency))
    .map((m) => m.code);
  const firmMissing = list.some(
    (m) => m.requiresFirm && inputTiyin(d.pay[m.code] ?? '', m.currency, rate) > 0n && !d.firmCode,
  );
  let state: LocalState;
  if (total <= 0n && paid <= 0n) state = 'empty';
  else if (paid > total) state = 'over';
  else if (d.segment === 'RETAIL' && paid <= 0n) state = 'zero';
  else if (paid === total) state = 'full';
  else state = d.segment === 'WHOLESALE' ? 'debt' : 'discount';
  return {
    total,
    pieces,
    kinds: d.cart.length,
    cashShown,
    paid,
    state,
    diff: paid > total ? paid - total : total - paid,
    invalid,
    firmMissing,
  };
}

/** Kiritilgan to'lovlar → API qatorlari (nol va bo'shlari tashlanadi). */
export function draftPayments(
  d: Draft,
  methods: readonly PaymentMethod[],
  cashShown: string,
): PaymentInput[] {
  return active(methods).flatMap((m) => {
    const a = amountOf(m.code === CASH ? cashShown : (d.pay[m.code] ?? ''), m.currency);
    if (!a || (toTiyin(a) ?? 0n) === 0n) return [];
    return [{ method: m.code, amount: a, ...(m.requiresFirm ? { firmCode: d.firmCode } : {}) }];
  });
}

/** API tanasi (4.8.1). Mijoz yoki tovar bo'lmasa — `null`. */
export function draftBody(
  d: Draft,
  methods: readonly PaymentMethod[],
  cashShown: string,
): OrderCreateBody | null {
  if (!d.client || d.cart.length === 0) return null;
  const note = d.note.trim();
  return {
    clientId: d.client.id,
    ...(d.vehicleId ? { vehicleId: d.vehicleId } : {}),
    ...(d.warehouseId ? { warehouseId: d.warehouseId } : {}),
    ...(note ? { note } : {}),
    items: d.cart.map((l) => ({ productId: l.productId, quantity: String(l.qty) })),
    payments: draftPayments(d, methods, cashShown),
  };
}

// ─── Qoralamani saqlash (F5 da yo'qolmasin) ───────────────────────────────────────────────────────
// `sessionStore` (faqat shu tab, xodimga bog'langan); saqlangach, bekor qilinganda yoki sessiya
// tugaganda o'chiriladi. Boshqa segmentdagi qoralama tiklanmaydi (mijoz va narx segmentga bog'liq).

function isDraft(v: unknown): v is Draft {
  if (!v || typeof v !== 'object') return false;
  const d = v as Partial<Draft>;
  return (
    (d.segment === 'RETAIL' || d.segment === 'WHOLESALE') &&
    Array.isArray(d.cart) &&
    typeof d.key === 'string' &&
    !!d.pay &&
    typeof d.pay === 'object'
  );
}

export function loadSavedDraft(userId: string | null, segment: Segment): Draft | null {
  if (!userId) return null;
  const v = sessionStore.getOrderDraft(userId);
  return isDraft(v) && v.segment === segment ? v : null;
}

export function saveDraft(userId: string | null, d: Draft): void {
  if (userId) sessionStore.setOrderDraft(userId, d);
}

export function clearSavedDraft(): void {
  sessionStore.clearOrderDraft();
}

export function hasContent(d: Draft): boolean {
  return !!d.client || d.cart.length > 0 || Object.values(d.pay).some((v) => v.trim() !== '');
}
