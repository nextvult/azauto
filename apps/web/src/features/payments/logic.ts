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

/** `dd.mm.yyyy` dan oy kuni; noto'g'ri bo'lsa `null` (filtr qo'llanmaydi). */
export function parseDay(v: string): number | null {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(v.trim());
  return m ? Number(m[1]) : null;
}

export type PaymentFilters = {
  status: PaymentStatus | '';
  source: PaymentSource | '';
  q: string;
  from: string;
  to: string;
};

export function filterReceipts(rows: readonly PaymentReceipt[], f: PaymentFilters) {
  const q = f.q.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, '');
  const from = parseDay(f.from);
  const to = parseDay(f.to);
  return rows.filter((r) => {
    if (f.status && r.status !== f.status) return false;
    if (f.source && r.source !== f.source) return false;
    if (from !== null && r.day < from) return false;
    if (to !== null && r.day > to) return false;
    if (q) {
      const text = `${r.client} ${r.payer} ${r.order}`.toLowerCase();
      if (!text.includes(q) && !(qDigits && String(r.amount).includes(qDigits))) return false;
    }
    return true;
  });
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
