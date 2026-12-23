import {
  clientPatchBody,
  normalizePhone,
  normalizeTelegramUsername,
  vehiclePatch,
  wholesaleProfileInput,
} from '@azauto/shared';
import type { CustomField } from '@/app/bootQueries';
import type { ClientFormValues, VehicleFormValues } from './types';

// F.11.2: yuborishdan oldin tekshiruv (shared sxema va normallashtirish funksiyalari bilan).
// Natija — i18n kaliti (`clientCard:validation.*`); xato maydon yuborilmaydi.

export const MAX_PHONES = 20;
const TEXT_FIELD_MAX = 1000; // 1.10.3
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

type Errors = Record<string, string>;

/** Bitta raqam serverga E.164 ko'rinishida (forma «+998 90 123 45 67» ko'rsatadi, B-08). */
function phoneToServer(row: string): string {
  const v = row.trim();
  return normalizePhone(v)?.e164 ?? v;
}

/** Bo'sh qatorlarsiz telefonlar ro'yxati (serverga shu ketadi). */
export function cleanPhones(rows: readonly string[]): string[] {
  return rows
    .map((r) => r.trim())
    .filter((r) => r !== '')
    .map(phoneToServer);
}

/**
 * B-10: navbatga qo'yiladigan telefonlar. Yangi (hali saqlanmagan) bo'sh qator tashlanadi, lekin
 * SAQLANGAN raqam tozalab qo'yilgan bo'lsa `''` qoladi — validatsiya uni to'xtatadi va raqam
 * serverdan jimgina o'chmaydi (o'chirish faqat ✕ bilan).
 */
export function phonesToSend(rows: readonly string[], saved: readonly boolean[]): string[] {
  return rows.flatMap((r, i) => (r.trim() ? [phoneToServer(r)] : saved[i] ? [''] : []));
}

/** Qo'shimcha maydon qiymati turi bo'yicha (1.10.3). `null` — tozalash. */
export function validateCustomValue(def: CustomField, value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  switch (def.type) {
    case 'TEXT':
      return typeof value === 'string' && value.length <= TEXT_FIELD_MAX
        ? null
        : 'validation.tooLong';
    case 'NUMBER':
      return typeof value === 'number' && Number.isFinite(value) ? null : 'validation.number';
    case 'DATE':
      return typeof value === 'string' &&
        DATE_RE.test(value) &&
        !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
        ? null
        : 'validation.date';
    case 'SELECT':
      return typeof value === 'string' && def.options.includes(value) ? null : 'validation.option';
    case 'PHONE':
      return typeof value === 'string' && normalizePhone(value) ? null : 'validation.phone';
    case 'BOOLEAN':
      return typeof value === 'boolean' ? null : 'validation.invalid';
  }
}

export function validateClientPatch(
  patch: Partial<ClientFormValues>,
  defs: ReadonlyMap<string, CustomField>,
): Errors | null {
  const errors: Errors = {};
  for (const [field, raw] of Object.entries(patch)) {
    const error = validateClientField(field, raw, defs);
    if (error) errors[field] = error;
  }
  return Object.keys(errors).length ? errors : null;
}

function validateClientField(
  field: string,
  value: unknown,
  defs: ReadonlyMap<string, CustomField>,
): string | null {
  if (field.startsWith('cf.')) {
    const def = defs.get(field.slice(3));
    return def ? validateCustomValue(def, value) : null;
  }
  if (field.startsWith('wp.')) {
    const key = field.slice(3) as keyof typeof wholesaleProfileInput.shape;
    const schema = wholesaleProfileInput.shape[key];
    if (!schema || typeof value !== 'string' || value === '') return null;
    return schema.safeParse(value).success ? null : 'validation.tooLong';
  }
  switch (field) {
    case 'name': {
      const v = typeof value === 'string' ? value.trim() : '';
      if (!v) return 'validation.required';
      return clientPatchBody.shape.name.safeParse(v).success ? null : 'validation.tooLong';
    }
    case 'telegramUsername':
      return typeof value === 'string' && value.trim() !== '' && !normalizeTelegramUsername(value)
        ? 'validation.telegram'
        : null;
    case 'phones': {
      const list = Array.isArray(value) ? (value as string[]) : [];
      if (list.some((p) => p.trim() === '')) return 'validation.phoneEmpty';
      if (list.length === 0) return 'validation.phonesRequired';
      if (list.length > MAX_PHONES) return 'validation.phonesTooMany';
      return list.every((p) => normalizePhone(p)) ? null : 'validation.phone';
    }
    default:
      return null;
  }
}

/** Mashina maydonlari: satr → server turi (`''` — `null`, raqamlar son). */
export function vehicleFieldToServer(field: keyof VehicleFormValues, value: string): unknown {
  const v = value.trim();
  if (field === 'model') return v;
  if (v === '') return null;
  if (field === 'year' || field === 'mileageKm') return /^\d+$/.test(v) ? Number(v) : v;
  return v;
}

export function validateVehiclePatch(patch: Partial<Record<string, unknown>>): Errors | null {
  const errors: Errors = {};
  for (const [field, value] of Object.entries(patch)) {
    const key = field as keyof typeof vehiclePatch.shape;
    const schema = vehiclePatch.shape[key];
    if (!schema) continue;
    if (field === 'model' && (typeof value !== 'string' || value === '')) {
      errors[field] = 'validation.required';
      continue;
    }
    if (!schema.safeParse(value).success) errors[field] = `validation.vehicle.${field}`;
  }
  return Object.keys(errors).length ? errors : null;
}
