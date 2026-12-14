import { z } from 'zod';
import { LOCALES, SEGMENTS } from './roles.js';

/**
 * Sozlamalar registri (0.7.1). Har kalit: Zod sxema, standart qiymat, scope turi,
 * `public` belgisi va bo'lim. Har modul o'z ta'riflarini alohida obyektda yozadi
 * va `SETTINGS_REGISTRY`ga qo'shadi.
 */
export type SettingScopeKind = 'GLOBAL' | 'SEGMENT';

export interface SettingDefinition<S extends z.ZodType = z.ZodType> {
  scope: SettingScopeKind;
  public: boolean;
  section: string;
  schema: S;
  default: z.output<S>;
}

/** Tur sxemadan olinadi; standart qiymat shu turga mos bo'lishi shart. */
function define<S extends z.ZodType>(def: SettingDefinition<S>): SettingDefinition<S> {
  return def;
}

function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const decimalString = z
  .string()
  .regex(/^\d{1,10}(\.\d{1,4})?$/)
  .refine((v) => Number(v) > 0, { error: 'MUST_BE_POSITIVE' });
const currencyCode = z.string().regex(/^[A-Z]{3}$/);

/** 0-modul sozlamalari (0.7.3 + 0.8.2 `audit.retentionDays`). */
export const coreSettings = {
  'company.name': define({
    scope: 'GLOBAL',
    public: true,
    section: 'company',
    schema: z.string().trim().min(1).max(100),
    default: 'CRM',
  }),
  'company.logoUrl': define({
    scope: 'GLOBAL',
    public: true,
    section: 'company',
    schema: z.url().max(2000).nullable(),
    default: null,
  }),
  'company.timezone': define({
    scope: 'GLOBAL',
    public: true,
    section: 'company',
    schema: z.string().refine(isValidTimeZone, { error: 'INVALID_TIMEZONE' }),
    default: 'Asia/Tashkent',
  }),
  'company.workHours': define({
    scope: 'GLOBAL',
    public: true,
    section: 'company',
    schema: z
      .object({ start: hhmm, end: hhmm })
      .strict()
      .refine((v) => v.start < v.end, { error: 'START_BEFORE_END', path: ['end'] }),
    default: { start: '09:00', end: '20:00' },
  }),
  'company.segments': define({
    scope: 'GLOBAL',
    public: true,
    section: 'company',
    schema: z
      .array(z.enum(SEGMENTS))
      .min(1)
      .refine((v) => new Set(v).size === v.length, { error: 'DUPLICATE' }),
    default: ['RETAIL', 'WHOLESALE'],
  }),
  'company.defaultLocale': define({
    scope: 'GLOBAL',
    public: true,
    section: 'company',
    schema: z.enum(LOCALES),
    default: 'uz',
  }),
  'company.currency': define({
    scope: 'GLOBAL',
    public: true,
    section: 'company',
    schema: z
      .object({ base: currencyCode, secondary: currencyCode, fallbackRate: decimalString })
      .strict(),
    default: { base: 'UZS', secondary: 'USD', fallbackRate: '12100' },
  }),
  'security.loginRateLimit': define({
    scope: 'GLOBAL',
    public: false,
    section: 'security',
    schema: z
      .object({
        maxAttempts: z.number().int().min(1).max(100),
        windowMinutes: z.number().int().min(1).max(1440),
      })
      .strict(),
    default: { maxAttempts: 8, windowMinutes: 15 },
  }),
  'security.sessionDays': define({
    scope: 'GLOBAL',
    public: false,
    section: 'security',
    schema: z.number().int().min(1).max(90),
    default: 14,
  }),
  'audit.retentionDays': define({
    scope: 'GLOBAL',
    public: false,
    section: 'audit',
    schema: z.number().int().min(1).max(3650),
    default: 365,
  }),
};

/** Hamma modullar registri. Yangi modul: `...moduleSettings` qo'shiladi. */
export const SETTINGS_REGISTRY = {
  ...coreSettings,
};

export type SettingsRegistry = typeof SETTINGS_REGISTRY;
export type SettingKey = keyof SettingsRegistry;
export type SettingValue<K extends SettingKey> = z.output<SettingsRegistry[K]['schema']>;

export function isSettingKey(key: string): key is SettingKey {
  return Object.hasOwn(SETTINGS_REGISTRY, key);
}
