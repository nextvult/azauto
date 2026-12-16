// Ochiq forma (F.8.4, TZ 1.11.3, manba 3.4) — sof mantiq. ATAYLAB `@azauto/shared` va `zod` ni
// ish vaqtida import qilmaydi: bu sahifa alohida yengil bundle bo'lishi kerak (F.14.1), shared
// barrel'i esa butun Zod sxemalarini tortadi. Qoidalar backend bilan bir xil (izohlarda manzil).

import type { Locale } from '@azauto/shared';
import { safeImageUrl } from '@/lib/safeUrl';

/** Yashirin bot tuzog'i maydoni (1.11.3: `HONEYPOT_FIELD`). Har doim yuboriladi, odamda bo'sh. */
export const HONEYPOT = 'website';
/** Manba 3.4: «Telefon maydoni «+998 » bilan boshlanadi». */
export const PHONE_PREFIX = '+998 ';
/** Backend shu uzunlikda kesadi (leads.service `submitPublicForm`). */
export const MAX_LENGTH = { TEXT: 300, PHONE: 300, TEXTAREA: 2000 } as const;

export type PublicFieldType = keyof typeof MAX_LENGTH;
export type PublicFormField = {
  key: string;
  label: string;
  type: PublicFieldType;
  required: boolean;
};
/** `GET /api/public/forms/:slug` javobi (leads.service `getPublicForm`). */
export type PublicFormView = {
  title: string;
  description: string;
  buttonText: string;
  fields: PublicFormField[];
  logoUrl: string | null;
  companyName: string | null;
};

const isStr = (v: unknown): v is string => typeof v === 'string';
const isStrOrNull = (v: unknown): v is string | null => v === null || typeof v === 'string';

function isField(v: unknown): v is PublicFormField {
  if (typeof v !== 'object' || v === null) return false;
  const f = v as Record<string, unknown>;
  return (
    isStr(f.key) &&
    isStr(f.label) &&
    (f.type === 'TEXT' || f.type === 'PHONE' || f.type === 'TEXTAREA') &&
    typeof f.required === 'boolean'
  );
}

/**
 * Javob shaklini tekshirish (F.4.6 o'rnida, Zod'siz): noto'g'ri bo'lsa forma chizilmaydi.
 * `logoUrl`/`companyName` sozlamadan (bo'sh bo'lishi mumkin).
 */
export function parsePublicForm(v: unknown): PublicFormView | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  if (!isStr(o.title) || !isStr(o.buttonText) || !Array.isArray(o.fields)) return null;
  if (!o.fields.every(isField)) return null;
  return {
    title: o.title,
    description: isStr(o.description) ? o.description : '',
    buttonText: o.buttonText,
    fields: o.fields,
    logoUrl: safeImageUrl(o.logoUrl),
    companyName: isStrOrNull(o.companyName) && o.companyName ? o.companyName : null,
  };
}

/** Backend `slugParams` (shared): 10 ta kichik lotin harfi/raqam. Boshqasi — so'rovsiz «topilmadi». */
export function isValidSlug(slug: string | undefined): slug is string {
  return typeof slug === 'string' && /^[a-z0-9]{10}$/.test(slug);
}

/** F.8.4: til — brauzer tili (uz/ru); tanlov saqlanmaydi, xodim tanlovi (storage) ishlatilmaydi. */
export function detectFormLocale(languages: readonly string[]): Locale {
  for (const lang of languages) {
    const l = lang.toLowerCase();
    if (l.startsWith('ru')) return 'ru';
    if (l.startsWith('uz')) return 'uz';
  }
  return 'uz';
}

export function initialValues(fields: readonly PublicFormField[]): Record<string, string> {
  return Object.fromEntries(fields.map((f) => [f.key, f.type === 'PHONE' ? PHONE_PREFIX : '']));
}

/** Yuboriladigan qiymat: chetdagi bo'shliqsiz; faqat «+998» qolgan telefon — bo'sh. */
export function cleanValue(field: PublicFormField, raw: string | undefined): string {
  const v = (raw ?? '').trim();
  if (field.type === 'PHONE' && v.replace(/\D/g, '') === PHONE_PREFIX.replace(/\D/g, '')) return '';
  return v;
}

/** 1.4.2 `normalizePhone` qoidasi: 9–15 raqam (9 raqam — mahalliy, +998 qo'shiladi). */
export function isPhoneLike(v: string): boolean {
  const digits = v.replace(/\D/g, '').length;
  return digits >= 9 && digits <= 15;
}

export type FieldErrorCode = 'REQUIRED' | 'PHONE_INVALID' | 'INVALID';

/** Mijoz tomonida: backend bilan bir xil tartib (majburiy → telefon). */
export function validate(
  fields: readonly PublicFormField[],
  values: Record<string, string>,
): Record<string, FieldErrorCode> {
  const errors: Record<string, FieldErrorCode> = {};
  for (const f of fields) {
    const v = cleanValue(f, values[f.key]);
    if (!v) {
      if (f.required) errors[f.key] = 'REQUIRED';
    } else if (f.type === 'PHONE' && !isPhoneLike(v)) {
      errors[f.key] = 'PHONE_INVALID';
    }
  }
  return errors;
}

/** POST tanasi: har maydon kaliti + honeypot (odam uchun har doim bo'sh, T28). */
export function buildBody(
  fields: readonly PublicFormField[],
  values: Record<string, string>,
  honeypot: string,
): Record<string, string> {
  const body: Record<string, string> = {};
  for (const f of fields) body[f.key] = cleanValue(f, values[f.key]);
  body[HONEYPOT] = honeypot;
  return body;
}

/** 400 `VALIDATION_ERROR.details.fields` (`{ phone: ['PHONE_INVALID'] }`) → maydon xatolari. */
export function fieldErrorsFromDetails(details: unknown): Record<string, FieldErrorCode> {
  const out: Record<string, FieldErrorCode> = {};
  if (typeof details !== 'object' || details === null) return out;
  const fields = (details as { fields?: unknown }).fields;
  if (typeof fields !== 'object' || fields === null) return out;
  for (const [key, codes] of Object.entries(fields as Record<string, unknown>)) {
    const first: unknown = Array.isArray(codes) ? codes[0] : undefined;
    out[key] = first === 'REQUIRED' || first === 'PHONE_INVALID' ? first : 'INVALID';
  }
  return out;
}
