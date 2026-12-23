import { formatPhone } from '../list/format';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Telefon maydonlari: massiv/satr ichidagi har raqam maket formatida. */
export const PHONE_FIELDS = new Set(['phones', 'phone']);
const E164_RE = /^\+\d{9,15}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/;

export type HistoryValueFormat = {
  yes: string;
  no: string;
  /** ISO sana/vaqt → kompaniya zonasidagi ko'rinish. */
  date: (iso: string, withTime: boolean) => string;
  /** Kod → nom (manba, til). Topilmasa `undefined`. */
  label?: (code: string) => string | undefined;
  phone?: boolean;
};

/**
 * B-04: tarixdagi qiymat odamcha ko'rinishda — `["+998…"]` xom JSON emas: massiv vergul bilan,
 * telefon formatlangan, bool «Ha/Yo'q», ISO sana — sana, bo'sh — «—».
 */
export function showHistoryValue(v: unknown, f: HistoryValueFormat): string {
  if (v === null || v === undefined || v === '') return '—';
  if (Array.isArray(v)) {
    const parts = v.map((x) => showHistoryValue(x, f)).filter((x) => x !== '—');
    return parts.length ? parts.join(', ') : '—';
  }
  if (typeof v === 'boolean') return v ? f.yes : f.no;
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string') {
    // Telefon maydoni yoki aniq E.164 satri (ta'rifi o'chirilgan PHONE qo'shimcha maydon ham).
    if (f.phone || E164_RE.test(v)) return formatPhone(v);
    if (ISO_DATE_RE.test(v)) return f.date(v, v.includes('T')) || v;
    return f.label?.(v) ?? v;
  }
  if (isRecord(v)) {
    const parts = Object.entries(v)
      .map(([k, x]) => [k, showHistoryValue(x, f)] as const)
      .filter(([, x]) => x !== '—');
    return parts.length ? parts.map(([k, x]) => `${k}: ${x}`).join(', ') : '—';
  }
  return typeof v === 'bigint' ? v.toString() : '—';
}
