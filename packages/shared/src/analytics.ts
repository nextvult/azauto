import { z } from 'zod';
import type { SettingDefinition } from './settings.js';

/**
 * 7-modul: analitika, ish stoli, qidiruv, tizim holati, import/eksport, chop etish.
 * Sozlamalar (7.15, S.6), so'rov sxemalari (7.16) va umumiy turlar.
 */

function define<S extends z.ZodType>(def: SettingDefinition<S>): SettingDefinition<S> {
  return def;
}

const pct = z.number().min(1).max(100);
const posInt = z.number().int().min(1);

export const ADVICE_KINDS = ['PRICE', 'NO_ANSWER', 'GENERIC'] as const;
export type AdviceKind = (typeof ADVICE_KINDS)[number];

const sourceGroup = z
  .object({
    key: z.string().regex(/^[A-Z][A-Z0-9_]{0,39}$/),
    nameUz: z.string().trim().min(1).max(100),
    nameRu: z.string().trim().max(100),
    match: z.array(z.string().trim().min(1).max(100)).max(100),
  })
  .strict();

/** 7.15: standart guruhlar (kompaniyaga xos nomlarsiz). */
export const DEFAULT_SOURCE_GROUPS: Array<z.infer<typeof sourceGroup>> = [
  {
    key: 'INSTAGRAM',
    nameUz: 'Instagram',
    nameRu: 'Instagram',
    match: ['code:instagram', 'ls:CHANNEL:INSTAGRAM'],
  },
  {
    key: 'MESSENGER',
    nameUz: 'Facebook (Messenger)',
    nameRu: 'Facebook (Messenger)',
    match: ['code:facebook', 'ls:CHANNEL:MESSENGER'],
  },
  {
    key: 'TELEGRAM',
    nameUz: 'Telegram',
    nameRu: 'Telegram',
    match: ['code:telegram', 'ls:CHANNEL:TELEGRAM', 'ls:CHANNEL:TELEGRAM_BUSINESS'],
  },
  {
    key: 'WHATSAPP',
    nameUz: 'WhatsApp',
    nameRu: 'WhatsApp',
    match: ['code:whatsapp', 'ls:CHANNEL:WHATSAPP'],
  },
  {
    key: 'PHONE',
    nameUz: "Qo'ng'iroq",
    nameRu: 'Звонок',
    match: ['code:telefon', 'ls:CHANNEL:PHONE'],
  },
  {
    key: 'AD_FORM',
    nameUz: 'Reklama formasi (lid)',
    nameRu: 'Рекламная форма',
    match: ['ls:LEAD_ADS'],
  },
  {
    key: 'SITE_FORM',
    nameUz: 'Sayt formasi',
    nameRu: 'Форма сайта',
    match: ['ls:SITE', 'ls:FORM'],
  },
  { key: 'OLX', nameUz: 'OLX', nameRu: 'OLX', match: ['code:olx', 'ls:OLX'] },
  { key: 'UZUM', nameUz: 'Uzum', nameRu: 'Uzum', match: ['code:uzum', 'ls:UZUM'] },
  { key: 'REFERRAL', nameUz: 'Tavsiya', nameRu: 'Рекомендация', match: ['code:tavsiya'] },
  { key: 'UNKNOWN', nameUz: "Noma'lum", nameRu: 'Неизвестно', match: ['unknown'] },
];

const rulesBookPart = z
  .object({ title: z.string().max(300), body: z.string().max(200_000) })
  .strict();

export const analyticsSettings = {
  'analytics.sourceGroups': define({
    scope: 'GLOBAL',
    public: false,
    section: 'analytics',
    schema: z
      .array(sourceGroup)
      .max(100)
      .refine((v) => new Set(v.map((g) => g.key)).size === v.length, { error: 'DUPLICATE' }),
    default: DEFAULT_SOURCE_GROUPS,
  }),
  'analytics.advice': define({
    scope: 'GLOBAL',
    public: false,
    section: 'analytics',
    schema: z
      .object({
        minDeals: posInt,
        minSharePct: pct,
        followUpSharePct: pct,
        lostMinCount: posInt,
        slowMinCases: posInt,
        slowMedianMinutes: posInt,
        targetFirstResponseMinutes: posInt,
        lostReasonKinds: z.record(z.string().max(50), z.enum(ADVICE_KINDS)),
      })
      .strict(),
    default: {
      minDeals: 10,
      minSharePct: 5,
      followUpSharePct: 20,
      lostMinCount: 5,
      slowMinCases: 5,
      slowMedianMinutes: 30,
      targetFirstResponseMinutes: 5,
      lostReasonKinds: { PRICE: 'PRICE', NO_ANSWER: 'NO_ANSWER' },
    },
  }),
  'analytics.firstResponse': define({
    scope: 'GLOBAL',
    public: true,
    section: 'analytics',
    schema: z
      .object({ goodMinutes: posInt, badMinutes: posInt })
      .strict()
      .refine((v) => v.goodMinutes < v.badMinutes, { error: 'GOOD_LESS_THAN_BAD' }),
    default: { goodMinutes: 5, badMinutes: 30 },
  }),
  'analytics.dailyPlan': define({
    scope: 'GLOBAL',
    public: false,
    section: 'analytics',
    schema: z
      .object({
        multiplier: z.number().min(1).max(10),
        minReplies: posInt,
        minCalls: posInt,
        lookbackWorkdays: posInt.max(60),
        workdayWindowDays: posInt.max(120),
        workdayMinActions: posInt,
      })
      .strict(),
    default: {
      multiplier: 1.1,
      minReplies: 5,
      minCalls: 3,
      lookbackWorkdays: 7,
      workdayWindowDays: 14,
      workdayMinActions: 3,
    },
  }),
  'monitor.intervalMinutes': define({
    scope: 'GLOBAL',
    public: false,
    section: 'monitor',
    schema: z.number().int().min(5).max(240),
    default: 20,
  }),
  'monitor.alertCooldownHours': define({
    scope: 'GLOBAL',
    public: false,
    section: 'monitor',
    schema: z.number().int().min(1).max(168),
    default: 12,
  }),
  'monitor.disk': define({
    scope: 'GLOBAL',
    public: false,
    section: 'monitor',
    schema: z
      .object({ warnFreePct: pct, critFreePct: pct })
      .strict()
      .refine((v) => v.critFreePct < v.warnFreePct, { error: 'CRIT_LESS_THAN_WARN' }),
    default: { warnFreePct: 20, critFreePct: 10 },
  }),
  /** 7.7.7: faqat `PUT /system/status/ignore` orqali (`PATCH /settings` rad etadi). */
  'monitor.ignored': define({
    scope: 'GLOBAL',
    public: false,
    section: 'monitor',
    apiWritable: false,
    schema: z.array(z.string().min(1).max(300)).max(1000),
    default: [] as string[],
  }),
  'data.maxImportMb': define({
    scope: 'GLOBAL',
    public: false,
    section: 'data',
    schema: z.number().int().min(1).max(500),
    default: 50,
  }),
  'data.fileRetentionDays': define({
    scope: 'GLOBAL',
    public: false,
    section: 'data',
    schema: z.number().int().min(1).max(90),
    default: 7,
  }),
  'print.fileRetentionDays': define({
    scope: 'GLOBAL',
    public: false,
    section: 'print',
    schema: z.number().int().min(1).max(90),
    default: 7,
  }),
  'print.rulesBook': define({
    scope: 'GLOBAL',
    public: false,
    section: 'print',
    schema: z.object({ uz: rulesBookPart, ru: rulesBookPart }).strict(),
    default: { uz: { title: '', body: '' }, ru: { title: '', body: '' } },
  }),
};

// --- So'rov sxemalari (7.16) ---

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'DATE_FORMAT' });

export const ANALYTICS_PRESETS = ['today', '7d', 'month'] as const;
export type AnalyticsPreset = (typeof ANALYTICS_PRESETS)[number];

/** 7.3.1. `from`/`to` mosligi servisda tekshiriladi (`ANALYTICS_RANGE_INVALID`). */
export const analyticsQuery = z.object({
  preset: z.enum(ANALYTICS_PRESETS).default('month'),
  from: ymd.optional(),
  to: ymd.optional(),
  userId: z.uuid().optional(),
});
export type AnalyticsQuery = z.infer<typeof analyticsQuery>;

export const analyticsRebuildBody = z
  .object({ from: ymd.optional(), to: ymd.optional() })
  .strict()
  .default({});

export const searchQuery = z.object({ q: z.string().max(200).default('') });

export const monitorIgnoreBody = z
  .object({
    key: z.string().min(1).max(100),
    subject: z.string().max(200).optional(),
    ignored: z.boolean(),
  })
  .strict();

export const DATA_JOB_KINDS = ['IMPORT', 'EXPORT'] as const;
export const dataJobsQuery = z.object({
  entity: z.string().max(50).optional(),
  kind: z.enum(DATA_JOB_KINDS).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type DataJobsQuery = z.infer<typeof dataJobsQuery>;

export const dataExportBody = z
  .object({ entity: z.string().min(1).max(50), filters: z.unknown().optional() })
  .strict();

export const backupsQuery = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const printJobBody = z
  .object({
    type: z.string().min(1).max(50),
    params: z.unknown().default({}),
    locale: z.enum(['uz', 'ru']).optional(),
  })
  .strict();
