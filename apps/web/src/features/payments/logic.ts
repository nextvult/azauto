import { RECEIPT_MATCHES, RECEIPT_SERVICES } from '@azauto/shared';
import type { Receipt, ReceiptListFilters, ReceiptMatch, ReceiptStatus } from './types';

export const STATUSES: readonly ReceiptStatus[] = ['NEW', 'CONFIRMED'];
export const MATCHES: readonly ReceiptMatch[] = RECEIPT_MATCHES;

/** Sahifadagi filtr holati (maydonlar matni). So'rovga `toRequestFilters` bilan o'giriladi. */
export type PaymentFilters = {
  q: string;
  /** Summa (bo'shliq bilan yozilishi mumkin: `300 000`). */
  amount: string;
  /** `kk.oo.yyyy` */
  from: string;
  to: string;
  status: ReceiptStatus | '';
  match: ReceiptMatch | '';
};

export const EMPTY_FILTERS: PaymentFilters = {
  q: '',
  amount: '',
  from: '',
  to: '',
  status: '',
  match: '',
};

/** Pul satri (`"300000.00"`) maket ko'rinishida: `300 000`; kasr bo'lsa `300 000,50`. */
export function formatAmount(decimal: string): string {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(decimal.trim());
  if (!m) return decimal;
  const int = (m[2] ?? '').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const frac = (m[3] ?? '').replace(/0+$/, '');
  return `${m[1] ?? ''}${int}${frac ? `,${frac.padEnd(2, '0')}` : ''}`;
}

/** Faqat raqamlar (`"300 000 so'm"` → `"300000"`); bosh nollar olinadi, raqam bo'lmasa `""`. */
export function digits(v: string): string {
  return v.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
}

/** `kk.oo.yyyy` → `yyyy-mm-dd`; bo'sh yoki mavjud bo'lmagan sana (`31.02.2026`) — `null`. */
export function toIsoDate(v: string): string | null {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(v.trim());
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d)
    return null;
  return `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Sana maydoni noto'g'ri yozilganmi (bo'sh — to'g'ri, filtr qo'llanmaydi). */
export function isDateInvalid(v: string): boolean {
  return v.trim() !== '' && toIsoDate(v) === null;
}

/**
 * Filtr holati → `GET /receipts` parametrlari. `q` — tayyor qidiruv so'zi (≥ 2 belgi, F.5.3),
 * noto'g'ri sana yuborilmaydi (backend `400` bermasin).
 */
export function toRequestFilters(f: PaymentFilters, q: string): ReceiptListFilters {
  const amount = digits(f.amount);
  return {
    q: q || undefined,
    amount: amount && amount !== '0' ? amount : undefined,
    status: f.status || undefined,
    match: f.match || undefined,
    from: toIsoDate(f.from) ?? undefined,
    to: toIsoDate(f.to) ?? undefined,
  };
}

/** Belgi rangi (maket: tasdiq — yashil, mos emas — qizil, qolgani neytral). */
export function statusTone(s: ReceiptStatus): 'success' | 'neutral' {
  return s === 'CONFIRMED' ? 'success' : 'neutral';
}
export function matchTone(m: ReceiptMatch): 'success' | 'danger' | 'neutral' {
  if (m === 'MATCHED') return 'success';
  if (m === 'MISMATCH') return 'danger';
  return 'neutral';
}

/** Ma'lum xizmat kodi bo'lsa i18n kaliti, aks holda `null` (xom qiymat ko'rsatiladi). */
export function serviceKey(service: string | null): string | null {
  if (!service) return null;
  return (RECEIPT_SERVICES as readonly string[]).includes(service) ? `service.${service}` : null;
}

/** Avatar bosh harflari (mijoz nomidan, ko'pi bilan 2 ta). */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}

/** Ko'rsatiladigan vaqt: chekdagi to'lov vaqti, bo'lmasa chek kelgan vaqt. */
export function receiptTime(r: Pick<Receipt, 'paidAt' | 'createdAt'>): string {
  return r.paidAt ?? r.createdAt;
}
