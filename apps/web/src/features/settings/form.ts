import { SEGMENTS, SETTINGS_REGISTRY, type SettingKey } from '@azauto/shared';
import type { FieldError, FieldErrors, FieldValues, Resolver } from 'react-hook-form';
import { isApiError } from '@/api/errors';
import { i18n } from '@/i18n';

/**
 * Sozlama formalari (F.11.1): forma qiymatlari kalit bo'yicha ichma-ich obyekt
 * (`company.workHours` → `{ company: { workHours: { start, end } } }`), shuning uchun forma yo'li
 * = kalit (+ ichki maydon). Kodek qiymatni forma ko'rinishiga va qaytaga o'giradi va xato yo'lini
 * (Zod yoki server `items.{i}.value.…`) forma maydoniga keltiradi — tekshiruv ham, server xatosi ham
 * BITTA joyda bir xil xaritalanadi.
 */
export type IssuePath = readonly PropertyKey[];

export type SettingCodec = {
  key: SettingKey;
  /** Forma ichidagi yo'l (RHF nuqtali). */
  path: string;
  toForm(value: unknown): unknown;
  toValue(form: unknown): unknown;
  /** Qiymat ichidagi xato yo'li → forma maydoni. */
  fieldPath(issuePath: IssuePath): string;
  /**
   * Registr sxemasidan TASHQARI qo'shimcha tekshiruv (sxemadan o'tgan qiymatga): xato bo'lsa
   * `settings:validation.<kalit>`, bo'lmasa `null`.
   */
  check?(value: unknown): string | null;
};

export type SettingValues = Partial<Record<SettingKey, unknown>>;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const rootOf = (path: string) => `${path}.root`;

/** Matn yoki son — o'zi. */
export function scalarCodec(key: SettingKey): SettingCodec {
  return {
    key,
    path: key,
    toForm: (v) => v,
    toValue: (f) => f,
    fieldPath: () => key,
  };
}

/** Bo'sh matn → `null` (masalan `company.logoUrl`). */
export function nullableTextCodec(key: SettingKey): SettingCodec {
  return {
    key,
    path: key,
    toForm: (v) => (typeof v === 'string' ? v : ''),
    toValue: (f) => {
      const s = typeof f === 'string' ? f.trim() : '';
      return s === '' ? null : s;
    },
    fieldPath: () => key,
  };
}

/**
 * Rasm havolasi (`company.logoUrl`): bo'sh → `null`, aks holda faqat `http(s)://`. Registr sxemasi
 * (`z.url()`) `javascript:`/`data:` ni ham o'tkazadi — jonli sinov; ko'rsatishda `safeImageUrl`
 * baribir to'sadi, lekin bunday qiymat saqlanib, logotip jim yo'qolmasin.
 */
export function httpUrlCodec(key: SettingKey): SettingCodec {
  return {
    ...nullableTextCodec(key),
    check: (value) =>
      value === null || (typeof value === 'string' && /^https?:\/\//i.test(value)) ? null : 'url',
  };
}

/** Obyekt (`company.workHours`, `company.currency`…): ichki maydon xatosi shu maydonga. */
export function objectCodec(key: SettingKey): SettingCodec {
  return {
    key,
    path: key,
    toForm: (v) => (isRecord(v) ? { ...v } : {}),
    toValue: (f) => (isRecord(f) ? { ...f } : {}),
    fieldPath: (p) => (p.length > 0 ? `${key}.${String(p[0])}` : rootOf(key)),
  };
}

/** Segmentlar to'plami: forma ko'rinishi `{ RETAIL: true, WHOLESALE: false }` (checkbox'lar). */
export function segmentSetCodec(key: SettingKey): SettingCodec {
  return {
    key,
    path: key,
    toForm: (v) => {
      const list = asArray(v);
      return Object.fromEntries(SEGMENTS.map((s) => [s, list.includes(s)]));
    },
    toValue: (f) => SEGMENTS.filter((s) => isRecord(f) && f[s] === true),
    fieldPath: () => rootOf(key),
  };
}

/**
 * Satrlar ro'yxati (`clients.regions`, `company.ownPhones`): `useFieldArray` obyekt talab qiladi,
 * shuning uchun forma ko'rinishi `[{ value }]`.
 */
export function stringListCodec(key: SettingKey): SettingCodec {
  return {
    key,
    path: key,
    toForm: (v) => asArray(v).map((value) => ({ value })),
    toValue: (f) => asArray(f).map((row) => (isRecord(row) ? row.value : row)),
    fieldPath: (p) => (p.length > 0 ? `${key}.${String(p[0])}.value` : rootOf(key)),
  };
}

/**
 * Obyektlar ro'yxati (`deals.lostReasons`, `vehicles.types`…). `blankToNull` maydonlari
 * (masalan ixtiyoriy `nameRu`) bo'sh bo'lsa `null` yuboriladi.
 */
export function objectListCodec(
  key: SettingKey,
  opts: { blankToNull?: readonly string[] } = {},
): SettingCodec {
  const blank = opts.blankToNull ?? [];
  return {
    key,
    path: key,
    toForm: (v) =>
      asArray(v).map((row) => {
        const r = isRecord(row) ? { ...row } : {};
        for (const f of blank) r[f] ??= '';
        return r;
      }),
    toValue: (f) =>
      asArray(f).map((row) => {
        const r = isRecord(row) ? { ...row } : {};
        for (const k of blank) {
          if (typeof r[k] !== 'string' || r[k].trim() === '') r[k] = null;
        }
        return r;
      }),
    fieldPath: (p) => (p.length >= 2 ? `${key}.${String(p[0])}.${String(p[1])}` : rootOf(key)),
  };
}

// ── Yo'l yordamchilari ────────────────────────────────────────────────────────

export function getPath(obj: unknown, path: string): unknown {
  let cur: unknown = obj;
  for (const part of path.split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

function setPath(obj: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split('.');
  let cur = obj;
  for (const part of parts.slice(0, -1)) {
    const next = cur[part];
    if (!isRecord(next) && !Array.isArray(next)) cur[part] = {};
    cur = cur[part] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1]!] = value;
}

/** Server qiymatlaridan forma qiymatlari. */
export function buildFormValues(
  codecs: readonly SettingCodec[],
  valueOf: (key: SettingKey) => unknown,
): FieldValues {
  const out: Record<string, unknown> = {};
  for (const c of codecs) setPath(out, c.path, c.toForm(valueOf(c.key)));
  return out;
}

/** Maydon xatosi matni (`.root` — ro'yxat/obyekt darajasidagi xato). */
export function errorAt(errors: FieldErrors<FieldValues>, path: string): string | undefined {
  for (const p of [path, `${path}.root`]) {
    const e = getPath(errors, p);
    if (isRecord(e) && typeof e.message === 'string') return e.message;
  }
  return undefined;
}

// ── Xato matnlari ─────────────────────────────────────────────────────────────

/** Format xatosi qaysi maydonda bo'lsa, shu maydonga xos tushuntirish. */
const FORMAT_BY_FIELD: Record<string, string> = {
  code: 'code',
  start: 'time',
  end: 'time',
  base: 'currency',
  secondary: 'currency',
  currency: 'currency',
  fallbackRate: 'decimal',
};

type IssueLike = {
  code: string;
  message: string;
  origin?: string;
  format?: string;
  expected?: string;
  minimum?: number | bigint;
  maximum?: number | bigint;
};

function v(key: string, opts?: Record<string, string>): string {
  const k = `settings:validation.${key}`;
  return opts ? i18n.t(k, opts) : i18n.t(k);
}

/** Kodli xabar (`DUPLICATE`, `START_BEFORE_END`…): `settings:validation.<KOD>`, keyin `errors:<KOD>`. */
function codeMessage(raw: string): string | null {
  if (!/^[A-Z][A-Z0-9_]*$/.test(raw)) return null;
  if (i18n.exists(`settings:validation.${raw}`)) return v(raw);
  if (i18n.exists(`errors:${raw}`)) return i18n.t(`errors:${raw}`);
  return null;
}

/** Zod xatosidan matn (F.4.6: forma darajasidagi tekshiruv). */
export function issueMessage(issue: IssueLike, formPath: string): string {
  const field = formPath.split('.').at(-1) ?? '';
  const n = (x: number | bigint | undefined) => (x === undefined ? '' : String(x));
  switch (issue.code) {
    case 'custom':
      return codeMessage(issue.message) ?? v('invalid');
    case 'too_small':
      if (issue.origin === 'string')
        return issue.minimum === 1 ? v('required') : v('minString', { min: n(issue.minimum) });
      if (issue.origin === 'array') return v('minItems', { min: n(issue.minimum) });
      return v('minNumber', { min: n(issue.minimum) });
    case 'too_big':
      if (issue.origin === 'string') return v('maxString', { max: n(issue.maximum) });
      if (issue.origin === 'array') return v('maxItems', { max: n(issue.maximum) });
      return v('maxNumber', { max: n(issue.maximum) });
    case 'invalid_format':
      if (issue.format === 'url') return v('url');
      return v(FORMAT_BY_FIELD[field] ?? 'format');
    case 'invalid_type':
      if (issue.expected === 'int') return v('integer');
      return issue.expected === 'number' ? v('number') : v('required');
    case 'invalid_value':
      return v('choice');
    default:
      return v('invalid');
  }
}

/** Server maydon xabari: Zod matni (inglizcha) yoki kod. Kod bo'lmasa umumiy matn. */
export function serverFieldMessage(raw: unknown): string {
  return (typeof raw === 'string' && codeMessage(raw)) || v('invalid');
}

// ── Resolver ──────────────────────────────────────────────────────────────────

/**
 * Har kalit registrdagi AYNAN shu sxema bilan tekshiriladi (`@azauto/shared`, qayta yozilmaydi).
 * Natija — kalit → tozalangan qiymat (trim, standartlar).
 */
export function createSettingsResolver(
  codecs: readonly SettingCodec[],
): Resolver<FieldValues, unknown, SettingValues> {
  return (values) => {
    const out: SettingValues = {};
    const errors: Record<string, unknown> = {};
    let failed = false;
    for (const c of codecs) {
      const schema = SETTINGS_REGISTRY[c.key].schema;
      const r = schema.safeParse(c.toValue(getPath(values, c.path)));
      if (r.success) {
        const extra = c.check?.(r.data) ?? null;
        if (extra) {
          failed = true;
          setPath(errors, c.path, { type: 'invalid_format', message: v(extra) });
          continue;
        }
        out[c.key] = r.data;
        continue;
      }
      failed = true;
      for (const issue of r.error.issues) {
        const path = c.fieldPath(issue.path);
        if (getPath(errors, path) !== undefined) continue; // maydonga birinchi xato
        const error: FieldError = { type: issue.code, message: issueMessage(issue, path) };
        setPath(errors, path, error);
      }
    }
    return failed
      ? { values: {}, errors: errors as FieldErrors<FieldValues> }
      : { values: out, errors: {} };
  };
}

// ── Server xatosi → forma ─────────────────────────────────────────────────────

export type FieldErrorSink = (path: string, error: { type: string; message: string }) => void;

/**
 * 400 `VALIDATION_ERROR` `details.fields` (`items.{i}.value.…`) ni forma maydonlariga joylaydi.
 * `i` — yuborilgan `items` dagi tartib raqami. Qolgan yo'llar (`items.{i}.scope`, `_`) joylanmaydi.
 * `true` — kamida bitta maydonga joylandi.
 */
export function mapServerFieldErrors(
  e: unknown,
  sentKeys: readonly SettingKey[],
  codecs: readonly SettingCodec[],
  sink: FieldErrorSink,
): boolean {
  if (!isApiError(e) || e.code !== 'VALIDATION_ERROR' || !isRecord(e.details)) return false;
  const fields = e.details.fields;
  if (!isRecord(fields)) return false;
  let mapped = false;
  for (const [path, messages] of Object.entries(fields)) {
    const m = /^items\.(\d+)\.value(?:\.(.+))?$/.exec(path);
    const key = m ? sentKeys[Number(m[1])] : undefined;
    const codec = key ? codecs.find((c) => c.key === key) : undefined;
    if (!m || !codec) continue;
    const rest: PropertyKey[] = m[2]
      ? m[2].split('.').map((p) => (/^\d+$/.test(p) ? Number(p) : p))
      : [];
    const first = Array.isArray(messages) ? (messages as unknown[])[0] : undefined;
    sink(codec.fieldPath(rest), { type: 'server', message: serverFieldMessage(first) });
    mapped = true;
  }
  return mapped;
}
