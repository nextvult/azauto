import { z } from 'zod';
import { LOCALES, SEGMENTS } from './roles.js';
import { paginationQuery } from './schemas.js';

/**
 * 1-modul (Mijozlar va lidlar) umumiy turlari, normallashtirish funksiyalari va so'rov sxemalari.
 * tz/03-modul-1-mijozlar-lidlar.md, shartnoma S.3.2.
 */

export const DEAL_STATUSES = ['UNSORTED', 'OPEN', 'WON', 'LOST', 'SPAM'] as const;
export type DealStatus = (typeof DEAL_STATUSES)[number];
/** 1.2.3: «faol» murojaat holatlari (bazada qisman noyob indeks bilan majburlanadi). */
export const ACTIVE_DEAL_STATUSES = ['UNSORTED', 'OPEN', 'SPAM'] as const satisfies DealStatus[];

export const STAGE_ROLES = ['NEW', 'VEHICLE', 'INTERESTED', 'PRICE_GIVEN', 'FOLLOW_UP'] as const;
export type StageRole = (typeof STAGE_ROLES)[number];

export const CHANNELS = [
  'TELEGRAM',
  'TELEGRAM_BUSINESS',
  'INSTAGRAM',
  'MESSENGER',
  'WHATSAPP',
  'SMS',
  'PHONE',
  'FORM',
  'TEST',
] as const;
export type Channel = (typeof CHANNELS)[number];

export const ACTOR_TYPES = ['USER', 'AI', 'SYSTEM'] as const;
export type ActorType = (typeof ACTOR_TYPES)[number];

export const LEAD_SOURCE_TYPES = ['CHANNEL', 'FORM', 'LEAD_ADS', 'MOBILE_APP'] as const;
export type LeadSourceType = (typeof LEAD_SOURCE_TYPES)[number];
export const LEAD_SOURCE_KINDS = [
  'SITE',
  'OLX',
  'UZUM',
  'INSTAGRAM_BIO',
  // --- 9-modul --- (9.6.5, 9.10.2): Instagram izoh manbasi, kiruvchi va chiquvchi qo'ng'iroq.
  'INSTAGRAM_COMMENT',
  'PHONE_IN',
  'PHONE_OUT',
] as const;

export const CUSTOM_FIELD_TYPES = ['TEXT', 'NUMBER', 'DATE', 'SELECT', 'PHONE', 'BOOLEAN'] as const;
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

export const DISTRIBUTION_MODES = ['ROUND_ROBIN', 'FIRST_REPLY'] as const;
export const SPAM_REASONS = ['AD_SPAM', 'WRONG_CHAT'] as const;
export const COMPLAINT_RESOLUTIONS = ['REPLACED', 'REFUNDED', 'EXPLAINED', 'OTHER'] as const;
/** `FOUND` — 3-modul (S.8): tovar topildi, so'rov avtomatik yopildi. */
export const PRODUCT_REQUEST_RESOLUTIONS = [
  'TOLD_CLIENT',
  'CLIENT_BOUGHT',
  'NOT_NEEDED',
  'OTHER',
  'FOUND',
] as const;
export const PHONE_SOURCES = ['USER', 'AI_EXTRACT', 'LEAD', 'IMPORT'] as const;
export type PhoneSource = (typeof PHONE_SOURCES)[number];

export const CLIENT_TABS = [
  'ALL',
  'BOUGHT',
  'NOT_BOUGHT',
  'REQUESTS_PENDING',
  'REQUESTS_RESOLVED',
  'COMPLAINTS_OPEN',
  'COMPLAINTS_RESOLVED',
] as const;
export type ClientTab = (typeof CLIENT_TABS)[number];

/** Tizim sababi (1.15.2): birlashtirishda yopilgan murojaat. Sozlamadagi ro'yxatda ko'rinmaydi. */
export const LOST_REASON_MERGED = 'MERGED';

export const FORM_MAP_TARGETS = [
  'client.name',
  'client.phone',
  'client.vehicle',
  'client.region',
  'deal.note',
  'skip',
] as const;

// --- Normallashtirish ---

export interface NormalizedPhone {
  raw: string;
  /** `+998901234567` */
  e164: string;
  /** Oxirgi 9 raqam — dublikat kaliti (1.4.2). */
  key: string;
}

/**
 * 1.4.2: raqam bo'lmagan belgilar olinadi; kamida 9 raqam; 9 ta bo'lsa `+998` qo'shiladi.
 * Noto'g'ri bo'lsa `null`.
 */
export function normalizePhone(raw: string): NormalizedPhone | null {
  const trimmed = raw.trim();
  let digits = trimmed.replace(/\D/g, '');
  if (digits.length < 9 || digits.length > 15) return null;
  if (digits.length === 9) digits = `998${digits}`;
  return { raw: trimmed.slice(0, 50), e164: `+${digits}`, key: digits.slice(-9) };
}

const CYR: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'yo',
  ж: 'j',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'x',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sh',
  ъ: '',
  ы: 'i',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
  ў: 'o',
  қ: 'q',
  ғ: 'g',
  ҳ: 'h',
  і: 'i',
  є: 'e',
  ї: 'i',
};

/** Kirill → lotin (o'zbekcha lotin yozuviga yaqin). Apostroflar olib tashlanadi (o'/g'). */
export function transliterate(text: string): string {
  let out = '';
  for (const ch of text.toLowerCase()) out += CYR[ch] ?? ch;
  return out;
}

/**
 * 1.13.2: qidiruv matni — kichik harf, kirill → lotin, faqat `[a-z0-9]` va bitta bo'shliq.
 * Saqlashda ham, so'rovda ham shu funksiya ishlatiladi.
 */
export function toSearchText(...parts: Array<string | number | null | undefined>): string {
  return transliterate(
    parts
      .filter((p) => p !== null && p !== undefined && p !== '')
      .map(String)
      .join(' '),
  )
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[ʻʼ'`‘’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** 1.4.1: `@`, `t.me/`, `https://t.me/` olib tashlanadi. Noto'g'ri bo'lsa `null`. */
export function normalizeTelegramUsername(raw: string): string | null {
  const v = raw
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^(www\.)?t\.me\//i, '')
    .replace(/^@/, '');
  return /^[a-zA-Z0-9_]{4,32}$/.test(v) ? v : null;
}

export const normalizePlate = (raw: string) => raw.toUpperCase().replace(/\s+/g, '');

/** Ikki nuqta orasidagi masofa, metr (Haversine). */
export function haversineMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

// --- Sxemalar ---

const version = z.number().int().min(0);
const uuid = z.uuid();
const booleanString = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((v) => v === true || v === 'true');

/** Pul: son yoki satr → `"125000.00"` ko'rinishidagi satr (A.4.5). */
export const moneyField = z
  .union([z.number().min(0), z.string().trim()])
  .transform((v) => String(v))
  .pipe(z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, { error: 'MONEY_FORMAT' }));

const currentYear = new Date().getUTCFullYear();
export const vehicleInput = z
  .object({
    model: z.string().trim().min(1).max(100),
    year: z
      .number()
      .int()
      .min(1950)
      .max(currentYear + 1)
      .nullish(),
    vehicleTypeCode: z.string().trim().min(1).max(50).nullish(),
    mileageKm: z.number().int().min(0).max(10_000_000).nullish(),
    vin: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .pipe(z.string().regex(/^[A-HJ-NPR-Z0-9]{17}$/, { error: 'VIN_FORMAT' }))
      .nullish(),
    plateNumber: z.string().trim().min(1).max(20).transform(normalizePlate).nullish(),
  })
  .strict();
export type VehicleInput = z.infer<typeof vehicleInput>;
export const vehiclePatch = vehicleInput.partial().strict();

/** Kursor bilan sahifalash (shaffof bo'lmagan kursor satri). */
const cursorQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().min(1).max(500).optional(),
});

// Voronka
export const stagesPutBody = z.object({
  stages: z
    .array(
      z
        .object({
          id: uuid.optional(),
          nameUz: z.string().trim().min(1).max(50),
          nameRu: z.string().trim().max(50).nullish(),
          color: z
            .string()
            .regex(/^#[0-9a-fA-F]{6}$/)
            .default('#888888'),
          role: z.enum(STAGE_ROLES).nullish(),
        })
        .strict(),
    )
    .min(1)
    .max(50),
});
export type StagesPutBody = z.infer<typeof stagesPutBody>;

// Doska
export const boardQuery = z.object({
  ownerId: uuid.optional(),
  q: z.string().trim().max(100).optional(),
  noTask: booleanString.optional(),
  includeClosed: booleanString.optional(),
});
export type BoardQuery = z.infer<typeof boardQuery>;
export const boardColumnQuery = boardQuery.extend({
  cursor: z.string().max(500).optional(),
  old: booleanString.optional(),
});
export type BoardColumnQuery = z.infer<typeof boardColumnQuery>;
export const boardColumnParams = z.object({
  stageId: z.union([uuid, z.enum(['WON', 'LOST'])]),
});

export const unsortedQuery = cursorQuery;

// Murojaat amallari
export const dealStageBody = z
  .object({ stageId: uuid, expectedFromStageId: uuid.nullable().optional(), version })
  .strict();
export const dealWinBody = z.object({ amount: moneyField.optional(), version }).strict();
export const dealLoseBody = z
  .object({
    reasonCode: z.string().trim().min(1).max(50),
    comment: z.string().trim().min(1).max(1000).optional(),
    productText: z.string().trim().min(1).max(500).optional(),
    version,
  })
  .strict();
export const dealSpamBody = z
  .object({
    reason: z.enum(SPAM_REASONS),
    comment: z.string().trim().min(1).max(1000).optional(),
    version,
  })
  .strict();
export const dealReopenBody = z
  .object({ reason: z.string().trim().min(1).max(500), version })
  .strict();
export const dealPatchBody = z
  .object({
    vehicleId: uuid.nullable().optional(),
    amount: moneyField.nullable().optional(),
    version,
  })
  .strict();

// Mijozlar
export const clientListQuery = cursorQuery.extend({
  tab: z.enum(CLIENT_TABS).default('ALL'),
  q: z.string().trim().max(100).optional(),
  ownerId: uuid.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type ClientListQuery = z.infer<typeof clientListQuery>;
export const clientCountsQuery = z.object({
  q: z.string().trim().max(100).optional(),
  ownerId: uuid.optional(),
});
export const clientCreateBody = z
  .object({
    name: z.string().trim().min(1).max(150),
    phone: z.string().trim().min(1).max(50),
    vehicle: z
      .object({
        model: z.string().trim().min(1).max(100),
        vehicleTypeCode: z.string().trim().min(1).max(50).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type ClientCreateBody = z.infer<typeof clientCreateBody>;

export const wholesaleProfileInput = z
  .object({
    shopName: z.string().trim().max(150).nullish(),
    priceType: z.string().trim().max(50).nullish(),
    market: z.string().trim().max(150).nullish(),
    forVehicles: z.string().trim().max(300).nullish(),
    monthlyVolume: z.string().trim().max(100).nullish(),
  })
  .strict();

export const clientPatchBody = z
  .object({
    name: z.string().trim().min(1).max(150).optional(),
    phones: z.array(z.string().trim().min(1).max(50)).min(1).max(20).optional(),
    telegramUsername: z.string().trim().max(100).nullable().optional(),
    region: z.string().trim().max(100).nullable().optional(),
    sourceCode: z.string().trim().max(50).nullable().optional(),
    locale: z.enum(LOCALES).optional(),
    customFields: z.record(z.string(), z.unknown()).optional(),
    wholesaleProfile: wholesaleProfileInput.nullable().optional(),
    isBlocked: z.boolean().optional(),
    version,
  })
  .strict();
export type ClientPatchBody = z.infer<typeof clientPatchBody>;

export const clientAssignBody = z
  .object({
    clientIds: z.array(uuid).min(1).max(500),
    ownerId: uuid.nullable(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();
export const clientIdsBody = z.object({ clientIds: z.array(uuid).min(1).max(500) }).strict();
export const clientMergeBody = z.object({ primaryId: uuid, secondaryId: uuid }).strict();
export const moveSegmentBody = z.object({ to: z.enum(SEGMENTS) }).strict();
export const eventsQuery = paginationQuery;
export const trashQuery = paginationQuery;
export const vehicleModelsQuery = z.object({ q: z.string().trim().max(100).optional() });

export const complaintCreateBody = z
  .object({ text: z.string().trim().min(1).max(2000), orderId: uuid.optional() })
  .strict();
export const complaintResolveBody = z
  .object({
    resolution: z.enum(COMPLAINT_RESOLUTIONS),
    comment: z.string().trim().min(1).max(1000).optional(),
  })
  .strict();
export const productRequestCreateBody = z
  .object({
    text: z.string().trim().min(1).max(500),
    dealId: uuid.optional(),
    vehicleId: uuid.optional(),
  })
  .strict();
export const productRequestResolveBody = z
  .object({
    resolution: z.enum(PRODUCT_REQUEST_RESOLUTIONS),
    comment: z.string().trim().min(1).max(1000).optional(),
  })
  .strict();

// Qo'shimcha maydonlar
export const customFieldsPutBody = z.object({
  fields: z
    .array(
      z
        .object({
          id: uuid.optional(),
          segment: z.enum(SEGMENTS).nullish(),
          name: z.string().trim().max(60),
          type: z.enum(CUSTOM_FIELD_TYPES),
          options: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
        })
        .strict(),
    )
    .max(200),
});
export type CustomFieldsPutBody = z.infer<typeof customFieldsPutBody>;
export const customFieldsQuery = z.object({ all: booleanString.optional() });

// Taqsimlash
export const distributionPutBody = z
  .object({
    mode: z.enum(DISTRIBUTION_MODES),
    members: z.array(z.object({ userId: uuid, receivesLeads: z.boolean() }).strict()).max(500),
  })
  .strict();
export type DistributionPutBody = z.infer<typeof distributionPutBody>;

// Lid manbalari
const formFieldSchema = z
  .object({
    key: z
      .string()
      .trim()
      .regex(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/),
    label: z.string().trim().min(1).max(100),
    type: z.enum(['TEXT', 'PHONE', 'TEXTAREA']),
    required: z.boolean().default(false),
    mapTo: z
      .union([z.enum(FORM_MAP_TARGETS), z.string().regex(/^custom:[0-9a-f-]{36}$/)])
      .optional(),
  })
  .strict();
export const leadFormSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(1000).default(''),
    buttonText: z.string().trim().min(1).max(50),
    fields: z
      .array(formFieldSchema)
      .min(1)
      .max(20)
      .refine((f) => new Set(f.map((x) => x.key)).size === f.length, { error: 'DUPLICATE_KEY' })
      .refine((f) => f.every((x) => x.key !== 'website'), { error: 'RESERVED_KEY' }),
  })
  .strict();
export type LeadForm = z.infer<typeof leadFormSchema>;

/** 1.11.1: yangi forma standart ko'rinishi (umumiy matn; kompaniyaga xos matn sozlamada). */
export const DEFAULT_LEAD_FORM: LeadForm = {
  title: 'Ariza qoldiring',
  description: "Operatorimiz tez orada siz bilan bog'lanadi.",
  buttonText: 'Yuborish',
  fields: [
    { key: 'name', label: 'Ism', type: 'TEXT', required: true, mapTo: 'client.name' },
    { key: 'phone', label: 'Telefon', type: 'PHONE', required: true, mapTo: 'client.phone' },
    { key: 'vehicle', label: 'Mashina', type: 'TEXT', required: false, mapTo: 'client.vehicle' },
  ],
};

export const leadSourceCreateBody = z
  .object({
    type: z.enum(LEAD_SOURCE_TYPES),
    channel: z.enum(CHANNELS).nullish(),
    segment: z.enum(SEGMENTS),
    name: z.string().trim().min(1).max(100),
    kind: z.enum(LEAD_SOURCE_KINDS).nullish(),
    isActive: z.boolean().default(true),
    targetStage: z.union([z.enum(['DEFAULT', 'UNSORTED']), uuid]).default('DEFAULT'),
    defaultOwnerId: uuid.nullish(),
    form: leadFormSchema.optional(),
  })
  .strict();
export type LeadSourceCreateBody = z.input<typeof leadSourceCreateBody>;
export const leadSourcePatchBody = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    kind: z.enum(LEAD_SOURCE_KINDS).nullable().optional(),
    isActive: z.boolean().optional(),
    targetStage: z.union([z.enum(['DEFAULT', 'UNSORTED']), uuid]).optional(),
    defaultOwnerId: uuid.nullable().optional(),
    channel: z.enum(CHANNELS).nullable().optional(),
    form: leadFormSchema.optional(),
    /** Berilsa va eskirgan bo'lsa → 409 `CONFLICT` (A.5.4). */
    version: z.number().int().min(0).optional(),
  })
  .strict();
export type LeadSourcePatchBody = z.infer<typeof leadSourcePatchBody>;
export const slugParams = z.object({ slug: z.string().regex(/^[a-z0-9]{10}$/) });
