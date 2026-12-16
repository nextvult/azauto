/** Buyurtma hisob-kitobi (sof funksiyalar; maket 06/07 skriptlaridagi qoidalar). */
import type { Order, OrderMode, OrderStatus, Product } from './types';

/** `1582000` → `1 582 000` (maketdagidek bo'sh joy bilan guruhlash). */
export function formatSum(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** Jadvaldagi dollar: `$47.83`, butun bo'lsa `$50`. */
export function formatUsdShort(som: number, rate: number): string {
  return `$${(som / rate).toFixed(2).replace(/\.00$/, '')}`;
}

/** Hisobdagi dollar: `123.11` (ikki xona, guruhlangan). */
export function formatUsd(som: number, rate: number): string {
  return (Math.round((som / rate) * 100) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** Kiritilgan matn → son (`'1 500 000'`, `'12,5'`); noto'g'ri yoki bo'sh — 0. */
export function parseAmount(s: string): number {
  const n = Number.parseFloat(s.replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function orderTotal(o: Pick<Order, 'items'>): number {
  return o.items.reduce((s, i) => s + i.qty * i.price, 0);
}

export function orderPaid(o: Pick<Order, 'payments'>): number {
  return o.payments.reduce((s, p) => s + p.amount, 0);
}

/** To'lanmagan qism: donada — chegirma, optomda — nasiya (qarz). */
export function orderRemainder(o: Pick<Order, 'items' | 'payments'>): number {
  return Math.max(0, orderTotal(o) - orderPaid(o));
}

/**
 * To'lov havolasining standart summasi (maket `qoldiqSumma`): chegirma/nasiya bo'lsa yoki to'liq
 * to'langan bo'lsa — jami, aks holda to'lanmagan qism.
 */
export function paymentLinkDefault(o: Pick<Order, 'items' | 'payments'>): number {
  const total = orderTotal(o);
  const paid = orderPaid(o);
  return orderRemainder(o) > 0 || total <= paid ? total : total - paid;
}

/** Ombordagi jami qoldiq. */
export function totalStock(p: Pick<Product, 'stock'>): number {
  return Object.values(p.stock).reduce((s, n) => s + n, 0);
}

export type PaymentFields = {
  usd: string;
  cash: string;
  card: string;
  click: string;
  transfer: string;
  firm: string;
};
export type PaymentField = keyof PaymentFields;
export const PAYMENT_FIELDS: readonly PaymentField[] = [
  'usd',
  'cash',
  'card',
  'click',
  'transfer',
  'firm',
];

/** Naqddan boshqa to'lovlar yig'indisi (so'm; dollar kurs bo'yicha). */
export function paidWithoutCash(f: PaymentFields, rate: number): number {
  return (
    parseAmount(f.usd) * rate +
    parseAmount(f.card) +
    parseAmount(f.click) +
    parseAmount(f.transfer) +
    parseAmount(f.firm)
  );
}

/** Dona: naqd qo'lda kiritilmagan bo'lsa — qolgan summa (avtomatik). */
export function autoCash(total: number, f: PaymentFields, rate: number): number {
  return Math.max(0, total - paidWithoutCash(f, rate));
}

export type PaymentState = 'empty' | 'over' | 'zero' | 'full' | 'discount' | 'debt';

/**
 * To'lov xulosasi (maket `hisobla`): ortiqcha — saqlab bo'lmaydi; donada nol — saqlab bo'lmaydi;
 * teng — to'liq; kam — donada chegirma, optomda nasiya. Tovar ham, to'lov ham yo'q — `empty`.
 */
export function paymentState(total: number, paid: number, mode: OrderMode): PaymentState {
  if (total <= 0 && paid <= 0) return 'empty';
  if (paid > total) return 'over';
  if (mode === 'retail' && paid <= 0) return 'zero';
  if (paid === total) return 'full';
  return mode === 'wholesale' ? 'debt' : 'discount';
}

/** Yangi buyurtma raqami: eng kattasidan keyingisi (`Z1299`). */
export function nextOrderId(orders: readonly Pick<Order, 'id'>[]): string {
  const max = orders.reduce((m, o) => Math.max(m, Number(o.id.replace(/\D/g, '')) || 0), 0);
  return `Z${max + 1}`;
}

/** Ism → bosh harflar (avatar). */
export function initials(name: string): string {
  const parts = name
    .replace(/[«»"'()]/g, '')
    .split(/\s+/)
    .filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

export type StatusFilter = 'all' | 'inProgress' | 'delivered';

/** «Jarayonda» filtri «Yuborilmadi» ni ham o'z ichiga oladi (maket 06). */
export function matchesFilter(status: OrderStatus, f: StatusFilter): boolean {
  if (f === 'all') return true;
  if (f === 'inProgress') return status === 'inProgress' || status === 'notSent';
  return status === 'delivered';
}
