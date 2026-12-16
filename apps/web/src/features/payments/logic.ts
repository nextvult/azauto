import type { PaymentReceipt, PaymentSource, PaymentStatus } from './types';

export const STATUSES: readonly PaymentStatus[] = [
  'confirmed',
  'pending',
  'mismatch',
  'noOrder',
  'failed',
];

/** Summa maket ko'rinishida: 3 xonadan bo'shliq bilan (`1 780 000`). */
export function formatSum(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** Faqat raqamlar (`"300 000 so'm"` → 300000); raqam bo'lmasa 0. */
export function digits(v: string): number {
  return parseInt(v.replace(/\D/g, ''), 10) || 0;
}

/**
 * `dd.mm.yyyy` → `yyyymmdd` kaliti (solishtirish uchun); bo'sh yoki noto'g'ri (mavjud bo'lmagan
 * sana ham: `31.02.2026`, `99.99.9999`) — `null`.
 */
export function parseDateKey(v: string): number | null {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(v.trim());
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d)
    return null;
  return y * 10000 + mo * 100 + d;
}

/** Sana maydoni noto'g'ri yozilganmi (bo'sh — to'g'ri, filtr qo'llanmaydi). */
export function isDateInvalid(v: string): boolean {
  return v.trim() !== '' && parseDateKey(v) === null;
}

/** Chekning to'liq sanasi kaliti (`month` — `YYYY-MM`, namunada hamma chek shu oyda). */
export function receiptDateKey(r: Pick<PaymentReceipt, 'day'>, month: string): number {
  const [y = 0, m = 0] = month.split('-').map(Number);
  return y * 10000 + m * 100 + r.day;
}

export type PaymentFilters = {
  status: PaymentStatus | '';
  source: PaymentSource | '';
  q: string;
  from: string;
  to: string;
};

export function filterReceipts(
  rows: readonly PaymentReceipt[],
  f: PaymentFilters,
  month: string,
): PaymentReceipt[] {
  const q = f.q.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, '');
  const from = parseDateKey(f.from);
  const to = parseDateKey(f.to);
  return rows.filter((r) => {
    if (f.status && r.status !== f.status) return false;
    if (f.source && r.source !== f.source) return false;
    const key = receiptDateKey(r, month);
    if (from !== null && key < from) return false;
    if (to !== null && key > to) return false;
    if (q) {
      const text = `${r.client} ${r.payer} ${r.order}`.toLowerCase();
      if (!text.includes(q) && !(qDigits && String(r.amount).includes(qDigits))) return false;
    }
    return true;
  });
}

/** Chek sana oralig'iga tushadimi (noto'g'ri/bo'sh chegara — cheklamaydi). */
export function inDateRange(
  r: Pick<PaymentReceipt, 'day'>,
  f: Pick<PaymentFilters, 'from' | 'to'>,
  month: string,
): boolean {
  const key = receiptDateKey(r, month);
  const from = parseDateKey(f.from);
  const to = parseDateKey(f.to);
  return (from === null || key >= from) && (to === null || key <= to);
}

/**
 * Chekni buyurtmaga bog'lash/uzish: «Buyurtma ochilmagan» chek bog'lansa — «Tasdiqlanmagan»;
 * bog'lanishi uzilsa — yana «Buyurtma ochilmagan». Tasdiqlangan va o'tmagan to'lov holati
 * o'zgarmaydi.
 */
export function linkStatus(r: Pick<PaymentReceipt, 'status'>, order: string): PaymentStatus {
  if (r.status === 'failed' || r.status === 'confirmed') return r.status;
  if (!order) return 'noOrder';
  return r.status === 'noOrder' ? 'pending' : r.status;
}

export function statusCounts(rows: readonly PaymentReceipt[]): Record<PaymentStatus | '', number> {
  const c = { '': rows.length, confirmed: 0, pending: 0, mismatch: 0, noOrder: 0, failed: 0 };
  for (const r of rows) c[r.status]++;
  return c;
}

/** Maketdagi to'rt plitka hisobi. */
export function computeStats(rows: readonly PaymentReceipt[], today: number) {
  const s = {
    today: 0,
    yesterday: 0,
    total: 0,
    totalConfirmed: 0,
    pending: 0,
    pendingSum: 0,
    unlinked: 0,
  };
  for (const r of rows) {
    if (r.day === today) {
      s.today++;
      s.total += r.amount;
      if (r.status === 'confirmed') s.totalConfirmed += r.amount;
    } else if (r.day === today - 1) s.yesterday++;
    if (r.status === 'pending') {
      s.pending++;
      s.pendingSum += r.amount;
    }
    if (r.status === 'mismatch' || r.status === 'noOrder') s.unlinked++;
  }
  return s;
}

/** Holat belgisi rangi (maket: tasdiq — yashil, mos emas/o'tmagan — qizil, qolgani neytral). */
export function statusTone(s: PaymentStatus): 'success' | 'danger' | 'neutral' {
  if (s === 'confirmed') return 'success';
  if (s === 'mismatch' || s === 'failed') return 'danger';
  return 'neutral';
}
