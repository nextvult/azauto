import { z } from 'zod';
import { DEFAULT_INTERVENTION_REASONS } from './messages.js';
import { LOCALES, SEGMENTS, type Segment } from './roles.js';
import { RESERVED_PAYMENT_CODES } from './sales.js';
// --- 5-modul ---
import { staffSettings } from './staff.js';
// --- 7-modul ---
import { analyticsSettings } from './analytics.js';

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
  /** Segmentga bog'liq kalitda segment bo'yicha boshqa standart (masalan 2.20 `RETAIL: true`). */
  segmentDefaults?: Partial<Record<Segment, z.output<S>>>;
  // --- 7-modul ---
  /** `false`: `PATCH /settings` bilan o'zgartirilmaydi, faqat egasi modul yo'li orqali (7.7.7). */
  apiWritable?: boolean;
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

const lostReason = z
  .object({
    code: z.string().regex(/^[A-Z][A-Z0-9_]{1,49}$/),
    nameUz: z.string().trim().min(1).max(100),
    nameRu: z.string().trim().max(100).nullish(),
    requiresComment: z.boolean().default(false),
    requiresProduct: z.boolean().default(false),
  })
  .strict()
  .refine((r) => r.code !== 'MERGED', { error: 'RESERVED_CODE', path: ['code'] });
const codeName = z
  .object({
    code: z.string().regex(/^[A-Z][A-Z0-9_]{1,49}$/),
    name: z.string().trim().min(1).max(100),
  })
  .strict();
const uniqueCodes = (list: Array<{ code: string }>) =>
  new Set(list.map((r) => r.code)).size === list.length;
const uniqueStrings = (list: string[]) => new Set(list).size === list.length;

/** 1-modul sozlamalari (1.18, S.6). */
export const crmSettings = {
  'leads.unsortedEnabled': define({
    scope: 'SEGMENT',
    public: false,
    section: 'leads',
    schema: z.boolean(),
    default: true,
  }),
  'leads.duplicateControl': define({
    scope: 'SEGMENT',
    public: false,
    section: 'leads',
    schema: z.boolean(),
    default: true,
  }),
  'sales.wonOnlyFromOrder': define({
    scope: 'GLOBAL',
    public: true,
    section: 'sales',
    schema: z.boolean(),
    default: false,
  }),
  'deals.lostReasons': define({
    scope: 'GLOBAL',
    public: true,
    section: 'deals',
    schema: z.array(lostReason).min(1).max(50).refine(uniqueCodes, { error: 'DUPLICATE' }),
    default: [
      {
        code: 'NO_ANSWER',
        nameUz: 'Javob bermadi',
        requiresComment: false,
        requiresProduct: false,
      },
      {
        code: 'WILL_THINK',
        nameUz: "O'ylab ko'raman dedi",
        requiresComment: false,
        requiresProduct: false,
      },
      {
        code: 'PRICE',
        nameUz: "Narxi to'g'ri kelmadi",
        requiresComment: false,
        requiresProduct: false,
      },
      {
        code: 'NOT_NEEDED_NOW',
        nameUz: 'Hozir kerak emas ekan',
        requiresComment: false,
        requiresProduct: false,
      },
      {
        code: 'TERMS',
        nameUz: 'Shartlari mos kelmadi',
        requiresComment: false,
        requiresProduct: false,
      },
      {
        code: 'BOUGHT_ELSEWHERE',
        nameUz: 'Boshqa joydan oldi',
        requiresComment: false,
        requiresProduct: false,
      },
      {
        code: 'OUT_OF_STOCK',
        nameUz: "Tovar yo'q edi",
        requiresComment: false,
        requiresProduct: true,
      },
      {
        code: 'JUST_ASKED_PRICE',
        nameUz: "Shunchaki narx so'radi",
        requiresComment: false,
        requiresProduct: false,
      },
      { code: 'OTHER', nameUz: 'Boshqa sabab', requiresComment: true, requiresProduct: false },
    ],
  }),
  'clients.regions': define({
    scope: 'GLOBAL',
    public: true,
    section: 'clients',
    schema: z
      .array(z.string().trim().min(1).max(100))
      .max(200)
      .refine(uniqueStrings, { error: 'DUPLICATE' }),
    default: [
      'Toshkent shahri',
      'Toshkent viloyati',
      'Andijon',
      'Buxoro',
      "Farg'ona",
      'Jizzax',
      'Xorazm',
      'Namangan',
      'Navoiy',
      'Qashqadaryo',
      'Samarqand',
      'Sirdaryo',
      'Surxondaryo',
      "Qoraqalpog'iston",
    ],
  }),
  'clients.sources': define({
    scope: 'GLOBAL',
    public: true,
    section: 'clients',
    schema: z.array(codeName).max(100).refine(uniqueCodes, { error: 'DUPLICATE' }),
    default: [
      { code: 'INSTAGRAM', name: 'Instagram' },
      { code: 'TELEGRAM', name: 'Telegram' },
      { code: 'FACEBOOK', name: 'Facebook' },
      { code: 'WHATSAPP', name: 'WhatsApp' },
      { code: 'PHONE', name: 'Telefon' },
      { code: 'OLX', name: 'OLX' },
      { code: 'UZUM', name: 'Uzum' },
      { code: 'REFERRAL', name: 'Tavsiya' },
    ],
  }),
  'vehicles.types': define({
    scope: 'GLOBAL',
    public: true,
    section: 'vehicles',
    schema: z
      .array(
        z
          .object({
            code: z.string().regex(/^[A-Z][A-Z0-9_]{1,49}$/),
            name: z.string().trim().min(1).max(100),
            days: z.number().int().min(1).max(3650),
          })
          .strict(),
      )
      .max(50)
      .refine(uniqueCodes, { error: 'DUPLICATE' }),
    default: [
      { code: 'PETROL', name: 'Benzin', days: 100 },
      { code: 'HYBRID', name: 'Gibrid', days: 200 },
      { code: 'ELECTRIC', name: 'Elektr', days: 300 },
    ],
  }),
  'wholesale.priceTypes': define({
    scope: 'GLOBAL',
    public: true,
    section: 'wholesale',
    schema: z
      .array(
        z
          .object({
            code: z.string().regex(/^[A-Z][A-Z0-9_]{1,49}$/),
            name: z.string().trim().min(1).max(100),
            // 4.5.2.1: element sxemasini 4-modul aniqlaydi — narx turi valyutasi UZS yoki USD.
            currency: z.enum(['UZS', 'USD']),
          })
          .strict(),
      )
      .max(50)
      .refine(uniqueCodes, { error: 'DUPLICATE' }),
    default: [] as Array<{ code: string; name: string; currency: 'UZS' | 'USD' }>,
  }),
  'company.ownPhones': define({
    scope: 'GLOBAL',
    public: false,
    section: 'company',
    schema: z.array(z.string().trim().min(1).max(50)).max(100),
    default: [] as string[],
  }),
};

const interventionReason = z
  .object({
    code: z.string().regex(/^[A-Z_]{2,32}$/),
    nameUz: z.string().trim().min(1).max(100),
    nameRu: z.string().trim().max(100).default(''),
    requiresComment: z.boolean().default(false),
  })
  .strict();

/** 2-modul sozlamalari (2.20, S.6). */
export const messagesSettings = {
  'messages.interventionReasonRequired': define({
    scope: 'SEGMENT',
    public: false,
    section: 'messages',
    schema: z.boolean(),
    default: true,
    segmentDefaults: { RETAIL: true, WHOLESALE: false },
  }),
  'messages.interventionReasons': define({
    scope: 'GLOBAL',
    public: true,
    section: 'messages',
    schema: z.array(interventionReason).min(1).max(20).refine(uniqueCodes, { error: 'DUPLICATE' }),
    default: DEFAULT_INTERVENTION_REASONS,
  }),
  'messages.outboundRetries': define({
    scope: 'GLOBAL',
    public: false,
    section: 'messages',
    schema: z.number().int().min(0).max(10),
    default: 3,
  }),
  'messages.uncertainAfterSeconds': define({
    scope: 'GLOBAL',
    public: true,
    section: 'messages',
    schema: z.number().int().min(30).max(3600),
    default: 180,
  }),
  'messages.savedLocations': define({
    scope: 'GLOBAL',
    public: true,
    section: 'messages',
    schema: z
      .array(
        z
          .object({
            label: z.string().trim().min(1).max(100),
            lat: z.number().min(-90).max(90),
            lng: z.number().min(-180).max(180),
          })
          .strict(),
      )
      .max(50),
    default: [] as Array<{ label: string; lat: number; lng: number }>,
  }),
  'files.maxUploadBytes': define({
    scope: 'GLOBAL',
    public: true,
    section: 'files',
    schema: z
      .number()
      .int()
      .min(1024 * 1024)
      .max(100 * 1024 * 1024),
    default: 8 * 1024 * 1024,
  }),
};

const days = z.number().int().min(1).max(365);

/** 3-modul sozlamalari (3.25, S.6). */
export const tasksSettings = {
  'tasks.defaultDueTime': define({
    scope: 'GLOBAL',
    public: true,
    section: 'tasks',
    schema: hhmm,
    default: '14:00',
  }),
  'tasks.autoInactiveDays': define({
    scope: 'GLOBAL',
    public: false,
    section: 'tasks',
    schema: days,
    default: 30,
  }),
  'notifications.retention': define({
    scope: 'GLOBAL',
    public: false,
    section: 'notifications',
    schema: z.object({ newMessageDays: days, otherDays: days }).strict(),
    default: { newMessageDays: 2, otherDays: 30 },
  }),
  'notifications.adminCopy': define({
    scope: 'GLOBAL',
    public: false,
    section: 'notifications',
    schema: z.boolean(),
    default: true,
  }),
  'push.promptSnoozeDays': define({
    scope: 'GLOBAL',
    public: true,
    section: 'notifications',
    schema: z.number().int().min(0).max(90),
    default: 3,
  }),
};

const localized = (max: number) =>
  z
    .object({ uz: z.string().trim().min(1).max(max), ru: z.string().trim().min(1).max(max) })
    .strict();
const moneyString = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/);
const paymentMethod = z
  .object({
    code: z.string().regex(/^[A-Z_]{2,20}$/),
    name: z.string().trim().min(1).max(100),
    currency: z.enum(['UZS', 'USD']),
    requiresFirm: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((m) => !(RESERVED_PAYMENT_CODES as readonly string[]).includes(m.code), {
    error: 'RESERVED_CODE',
    path: ['code'],
  });
const postalTariffs = z
  .object({
    brackets: z
      .array(
        z
          .object({ upToGrams: z.number().int().min(1).max(1_000_000), priceUzs: moneyString })
          .strict(),
      )
      .max(50)
      .refine((b) => b.every((x, i) => i === 0 || x.upToGrams > b[i - 1]!.upToGrams), {
        error: 'BRACKETS_ORDER',
      }),
    extraPerKgUzs: moneyString.nullable(),
  })
  .strict();

/** 4-modul sozlamalari (4.21, S.6). */
export const salesSettings = {
  'orders.numberPrefix': define({
    scope: 'GLOBAL',
    public: true,
    section: 'orders',
    schema: z.string().regex(/^[A-Z]{0,3}$/),
    default: 'Z',
  }),
  'orders.paymentMethods': define({
    scope: 'GLOBAL',
    public: true,
    section: 'orders',
    schema: z
      .array(paymentMethod)
      .min(1)
      .max(20)
      .refine(uniqueCodes, { error: 'DUPLICATE' })
      .refine((l) => l.some((m) => m.code === 'CASH' && m.currency === 'UZS'), {
        error: 'CASH_REQUIRED',
      }),
    default: [
      { code: 'USD', name: 'Dollar', currency: 'USD' },
      { code: 'CASH', name: 'Naqd', currency: 'UZS' },
      { code: 'CARD', name: 'Plastik', currency: 'UZS' },
      { code: 'CLICK', name: 'Click', currency: 'UZS' },
      { code: 'TRANSFER', name: "O'tkazma", currency: 'UZS' },
      { code: 'FIRM', name: 'Firma orqali', currency: 'UZS', requiresFirm: true },
    ] as Array<{
      code: string;
      name: string;
      currency: 'UZS' | 'USD';
      requiresFirm?: boolean;
      isActive?: boolean;
    }>,
  }),
  'orders.paymentFirms': define({
    scope: 'GLOBAL',
    public: true,
    section: 'orders',
    schema: z
      .array(
        z
          .object({
            code: z.string().trim().min(1).max(50),
            name: z.string().trim().min(1).max(100),
          })
          .strict(),
      )
      .max(50)
      .refine(uniqueCodes, { error: 'DUPLICATE' }),
    default: [] as Array<{ code: string; name: string }>,
  }),
  'orders.postSaleReminder': define({
    scope: 'GLOBAL',
    public: false,
    section: 'orders',
    schema: z
      .object({
        enabled: z.boolean(),
        time: hhmm,
        text: localized(500),
        categoryDays: z
          .array(
            z
              .object({
                vehicleTypeCode: z.string().regex(/^[A-Z][A-Z0-9_]{1,49}$/),
                categoryId: z.uuid(),
                days: z.number().int().min(1).max(3650),
              })
              .strict(),
          )
          .max(500),
      })
      .strict(),
    default: {
      enabled: true,
      time: '10:00',
      text: { uz: "Mahsulot holatini so'rash", ru: 'Узнать состояние товара' },
      categoryDays: [] as Array<{ vehicleTypeCode: string; categoryId: string; days: number }>,
    },
  }),
  'orders.wholesaleDealStageId': define({
    scope: 'SEGMENT',
    public: false,
    section: 'orders',
    schema: z.uuid().nullable(),
    default: null as string | null,
  }),
  'orders.wholesaleReadyText': define({
    scope: 'GLOBAL',
    public: true,
    section: 'orders',
    schema: localized(1000),
    default: {
      uz: "{number} raqamli buyurtmangiz tayyor ✅ Jami: {total}. Olib ketishingiz yoki jo'natib berishimiz mumkin.",
      ru: 'Ваш заказ {number} готов ✅ Итого: {total}. Можете забрать или мы отправим.',
    },
  }),
  'products.chatText': define({
    scope: 'GLOBAL',
    public: true,
    section: 'products',
    schema: localized(1000),
    default: { uz: "{brand} {name} — {price} so'm", ru: '{brand} {name} — {price} сум' },
  }),
  'payments.invoiceMinAmountUzs': define({
    scope: 'GLOBAL',
    public: true,
    section: 'payments',
    schema: moneyString.refine((v) => Number(v) >= 1, { error: 'MIN_1' }),
    default: '1000',
  }),
  'payments.invoiceShareText': define({
    scope: 'GLOBAL',
    public: true,
    section: 'payments',
    schema: localized(1000),
    default: {
      uz: "Buyurtma {number}: {amount} so'm. To'lov havolasi:\n{links}",
      ru: 'Заказ {number}: {amount} сум. Ссылка на оплату:\n{links}',
    },
  }),
  'payments.receiptConfirmedText': define({
    scope: 'GLOBAL',
    public: false,
    section: 'payments',
    schema: localized(1000),
    default: {
      uz: "To'lovingiz qabul qilindi. Buyurtmangizni jo'natishga tayyorlayapmiz.",
      ru: 'Ваш платёж принят. Готовим заказ к отправке.',
    },
  }),
  'payments.receiptMatchTolerance': define({
    scope: 'GLOBAL',
    public: false,
    section: 'payments',
    schema: z
      .object({
        percent: z
          .string()
          .regex(/^\d{1,2}(\.\d{1,2})?$/)
          .refine((v) => Number(v) <= 10, { error: 'MAX_10' }),
        minUzs: moneyString,
      })
      .strict(),
    default: { percent: '1', minUzs: '1000' },
  }),
  'postal.tariffs': define({
    scope: 'GLOBAL',
    public: true,
    section: 'postal',
    schema: postalTariffs,
    default: {
      brackets: [] as Array<{ upToGrams: number; priceUzs: string }>,
      extraPerKgUzs: null as string | null,
    },
  }),
};

// --- 8-modul --- (8.14, S.6): yetkazish, katalog, mobil do'kon.
const nameUzRu = z
  .object({
    code: z.string().regex(/^[A-Z_]{2,20}$/),
    nameUz: z.string().trim().min(1).max(100),
    nameRu: z.string().trim().min(1).max(100),
  })
  .strict();
const localizedWith = (max: number, mustContain: string[]) =>
  localized(max).refine((v) => mustContain.every((m) => v.uz.includes(m) && v.ru.includes(m)), {
    error: 'MISSING_PLACEHOLDER',
  });
const clientTextTemplate = z
  .object({
    body: z.string().trim().min(1).max(500),
    stockLineYes: z.string().trim().min(1).max(500),
    stockLineNo: z.string().trim().min(1).max(500),
  })
  .strict();

export const deliverySettings = {
  'delivery.returnPercent': define({
    scope: 'GLOBAL',
    public: false,
    section: 'delivery',
    schema: z.number().int().min(0).max(100),
    default: 50,
  }),
  'delivery.returnReasons': define({
    scope: 'GLOBAL',
    public: true,
    section: 'delivery',
    schema: z
      .array(nameUzRu.refine((r) => r.code !== 'OTHER', { error: 'RESERVED_CODE', path: ['code'] }))
      .max(30)
      .refine(uniqueCodes, { error: 'DUPLICATE_CODE' }),
    default: [
      { code: 'NO_ANSWER', nameUz: 'Mijoz javob bermadi', nameRu: 'Клиент не ответил' },
      { code: 'REFUSED', nameUz: 'Mijoz rad etdi', nameRu: 'Клиент отказался' },
      { code: 'ADDRESS_NOT_FOUND', nameUz: 'Manzil topilmadi', nameRu: 'Адрес не найден' },
      { code: 'WRONG_ITEM', nameUz: 'Tovar mos kelmadi', nameRu: 'Товар не подошёл' },
    ],
  }),
  'delivery.messages': define({
    scope: 'GLOBAL',
    public: false,
    section: 'delivery',
    schema: z.object({ onRoute: localized(500), delivered: localized(500) }).strict(),
    default: {
      onRoute: {
        uz: "Buyurtmangiz yo'lga chiqdi! Kuryer: {courier}.",
        ru: 'Ваш заказ в пути! Курьер: {courier}.',
      },
      delivered: {
        uz: '✅ Buyurtmangiz yetkazildi. Xaridingiz uchun rahmat!',
        ru: '✅ Ваш заказ доставлен. Спасибо за покупку!',
      },
    },
  }),
  'delivery.mapUrlTemplate': define({
    scope: 'GLOBAL',
    public: false,
    section: 'delivery',
    schema: z
      .string()
      .max(500)
      .regex(/^https:\/\/\S+$/)
      .refine((v) => v.includes('{lat}') && v.includes('{lng}'), { error: 'MISSING_PLACEHOLDER' }),
    default: 'https://www.google.com/maps?q={lat},{lng}',
  }),
  'catalog.positions': define({
    scope: 'GLOBAL',
    public: true,
    section: 'catalog',
    schema: z.array(nameUzRu).min(1).max(10).refine(uniqueCodes, { error: 'DUPLICATE_CODE' }),
    default: [
      { code: 'FRONT', nameUz: 'Old', nameRu: 'Передняя' },
      { code: 'REAR', nameUz: 'Orqa', nameRu: 'Задняя' },
      { code: 'PARKING', nameUz: 'Ruchnoy', nameRu: 'Ручник' },
    ],
  }),
  'catalog.externalLookups': define({
    scope: 'GLOBAL',
    public: true,
    section: 'catalog',
    schema: z
      .array(
        z
          .object({
            key: z.string().regex(/^[a-z0-9_]{1,30}$/),
            name: z.string().trim().min(1).max(60),
            url: z
              .string()
              .max(500)
              .regex(/^https:\/\/\S+$/)
              .refine((u) => u.includes('{code}'), { error: 'MISSING_PLACEHOLDER' }),
          })
          .strict(),
      )
      .max(10),
    default: [] as Array<{ key: string; name: string; url: string }>,
  }),
  'catalog.clientTextTemplates': define({
    scope: 'GLOBAL',
    public: false,
    section: 'catalog',
    schema: z.object({ uz: clientTextTemplate, ru: clientTextTemplate }).strict(),
    default: {
      uz: {
        body: '{codeType} {code} — {position} ({vehicle}). Narxi: {price}. {stockLine}',
        stockLineYes: 'Omborda bor ✅',
        stockLineNo: 'Hozircha qolmagan, buyurtma bilan olib beramiz',
      },
      ru: {
        body: '{codeType} {code} — {position} ({vehicle}). Цена: {price}. {stockLine}',
        stockLineYes: 'В наличии ✅',
        stockLineNo: 'Сейчас нет в наличии, привезём под заказ',
      },
    },
  }),
  'shop.enabled': define({
    scope: 'GLOBAL',
    public: true,
    section: 'shop',
    schema: z.boolean(),
    default: false,
  }),
  'shop.testMode': define({
    scope: 'GLOBAL',
    public: false,
    section: 'shop',
    schema: z.boolean(),
    default: true,
  }),
  'shop.contacts': define({
    scope: 'GLOBAL',
    public: false,
    section: 'shop',
    schema: z
      .object({
        phone: z
          .string()
          .regex(/^\+\d{7,15}$/)
          .nullable(),
        telegram: z
          .string()
          .regex(/^[A-Za-z0-9_]{5,32}$/)
          .nullable(),
      })
      .strict(),
    default: { phone: null as string | null, telegram: null as string | null },
  }),
  'shop.deliveryMethods': define({
    scope: 'GLOBAL',
    public: false,
    section: 'shop',
    schema: z
      .array(
        z
          .object({
            code: z.string().regex(/^[A-Z_]{2,20}$/),
            nameUz: z.string().trim().min(1).max(100),
            nameRu: z.string().trim().min(1).max(100),
            requiresAddress: z.boolean(),
          })
          .strict(),
      )
      .min(1)
      .max(10)
      .refine(uniqueCodes, { error: 'DUPLICATE_CODE' }),
    default: [
      {
        code: 'PICKUP',
        nameUz: "Do'kondan olib ketaman",
        nameRu: 'Самовывоз',
        requiresAddress: false,
      },
      {
        code: 'CITY',
        nameUz: "Shahar bo'ylab yetkazish",
        nameRu: 'Доставка по городу',
        requiresAddress: true,
      },
      {
        code: 'REGION',
        nameUz: 'Viloyatga pochta',
        nameRu: 'Почта по области',
        requiresAddress: true,
      },
    ],
  }),
  'shop.stockLabels': define({
    scope: 'GLOBAL',
    public: false,
    section: 'shop',
    schema: z.object({ lowMax: z.number().int().min(1).max(10000) }).strict(),
    default: { lowMax: 3 },
  }),
  'shop.priceRoundTo': define({
    scope: 'GLOBAL',
    public: false,
    section: 'shop',
    schema: z.number().int().min(1).max(1_000_000),
    default: 100,
  }),
  'shop.featuredCount': define({
    scope: 'GLOBAL',
    public: false,
    section: 'shop',
    schema: z.number().int().min(1).max(24),
    default: 8,
  }),
  'shop.orderPrefix': define({
    scope: 'GLOBAL',
    public: false,
    section: 'shop',
    schema: z.string().regex(/^[A-Za-z]{0,3}$/),
    default: 'S',
  }),
  'shop.orderLimitPerHour': define({
    scope: 'GLOBAL',
    public: false,
    section: 'shop',
    schema: z.number().int().min(1).max(1000),
    default: 10,
  }),
  'shop.sessionDays': define({
    scope: 'GLOBAL',
    public: false,
    section: 'shop',
    schema: z.number().int().min(1).max(90),
    default: 30,
  }),
  'shop.otp': define({
    scope: 'GLOBAL',
    public: false,
    section: 'shop',
    schema: z
      .object({
        ttlMinutes: z.number().int().min(1).max(60),
        maxWrong: z.number().int().min(1).max(20),
        perPhonePerMinute: z.number().int().min(1).max(10),
        perPhonePerHour: z.number().int().min(1).max(100),
        perDevicePerHour: z.number().int().min(1).max(1000),
      })
      .strict(),
    default: {
      ttlMinutes: 5,
      maxWrong: 5,
      perPhonePerMinute: 1,
      perPhonePerHour: 5,
      perDevicePerHour: 20,
    },
  }),
  'shop.otpText': define({
    scope: 'GLOBAL',
    public: false,
    section: 'shop',
    schema: localizedWith(160, ['{code}']),
    default: { uz: 'Tasdiqlash kodi: {code}', ru: 'Код подтверждения: {code}' },
  }),
  'shop.wholesaleLoginLimit': define({
    scope: 'GLOBAL',
    public: false,
    section: 'shop',
    schema: z
      .object({
        maxAttempts: z.number().int().min(1).max(100),
        windowMinutes: z.number().int().min(1).max(1440),
      })
      .strict(),
    default: { maxAttempts: 10, windowMinutes: 15 },
  }),
  'shop.leadNames': define({
    scope: 'GLOBAL',
    public: false,
    section: 'shop',
    schema: z
      .object({
        signup: z.string().trim().min(1).max(60),
        order: z.string().trim().min(1).max(60),
      })
      .strict(),
    default: { signup: 'Ilovada yangi mijoz', order: 'Ilovadan buyurtma' },
  }),
};

/** Hamma modullar registri. Yangi modul: `...moduleSettings` qo'shiladi. */
export const SETTINGS_REGISTRY = {
  ...coreSettings,
  ...crmSettings,
  ...messagesSettings,
  ...tasksSettings,
  ...salesSettings,
  // --- 5-modul ---
  ...staffSettings,
  // --- 7-modul ---
  ...analyticsSettings,
  // --- 8-modul ---
  ...deliverySettings,
};

/** Kalitning standart qiymati (segment bo'yicha farqli standart hisobga olinadi). */
export function settingDefault<K extends SettingKey>(key: K, segment?: Segment): SettingValue<K> {
  const def = SETTINGS_REGISTRY[key] as SettingDefinition;
  const seg = segment
    ? (def.segmentDefaults as Record<string, unknown> | undefined)?.[segment]
    : undefined;
  return (seg !== undefined ? seg : def.default) as SettingValue<K>;
}

export type SettingsRegistry = typeof SETTINGS_REGISTRY;
export type SettingKey = keyof SettingsRegistry;
export type SettingValue<K extends SettingKey> = z.output<SettingsRegistry[K]['schema']>;

export function isSettingKey(key: string): key is SettingKey {
  return Object.hasOwn(SETTINGS_REGISTRY, key);
}
