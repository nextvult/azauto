import { z } from 'zod';

/**
 * 8-modul: kuryer va usta (8.3–8.8). API so'rov sxemalari va bot uchun matn tahlilchilari.
 * Pul API'da satr (`"150000.00"`), ichkarida `Decimal` (A.4.5).
 */

const money = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, { error: 'MONEY_INVALID' });
const positiveMoney = money.refine((v) => Number(v) > 0, { error: 'MUST_BE_POSITIVE' });
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const localDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const limit = (max: number, def: number) => z.coerce.number().int().min(1).max(max).default(def);

export const DELIVERY_STATUSES = ['ON_ROUTE', 'DELIVERED', 'RETURNED', 'CANCELLED'] as const;
export type DeliveryStatusCode = (typeof DELIVERY_STATUSES)[number];

/** Yetkazish kodi alifbosi (8.4.1): 0/O/1/I/L yo'q. */
export const DELIVERY_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const DELIVERY_CODE_RE = /^[A-HJ-NP-Z2-9]{5}$/;

// --- Zonalar (8.3.2) ---
export const deliveryZonesPutBody = z.object({
  zones: z
    .array(
      z.object({
        id: z.uuid().optional(),
        name: z.string().trim().max(60),
        priceUzs: money,
      }),
    )
    .max(50),
});
export type DeliveryZonesPutBody = z.infer<typeof deliveryZonesPutBody>;

// --- Yetkazish (8.4) ---
const lat = z.coerce.number().min(-90).max(90);
const lng = z.coerce.number().min(-180).max(180);

export const deliveryCreateBody = z.object({
  orderId: z.uuid(),
  courierId: z.uuid(),
  zoneId: z.uuid(),
  phone: z.string().trim().max(30).optional(),
  cashToCollectUzs: money.optional(),
  addressText: z.string().trim().max(300).optional(),
  lat: lat.optional(),
  lng: lng.optional(),
  note: z.string().trim().max(300).optional(),
  notifyClient: z.boolean().optional(),
});
export type DeliveryCreateBody = z.infer<typeof deliveryCreateBody>;

export const deliveryDraftQuery = z.object({ orderId: z.uuid() });

const statusList = z
  .string()
  .max(100)
  .transform((s, ctx) => {
    const out = new Set<DeliveryStatusCode>();
    for (const raw of s.split(',').map((x) => x.trim().toUpperCase())) {
      if (!raw) continue;
      if (raw === 'CLOSED') {
        out.add('DELIVERED');
        out.add('RETURNED');
      } else if ((DELIVERY_STATUSES as readonly string[]).includes(raw)) {
        out.add(raw as DeliveryStatusCode);
      } else {
        ctx.addIssue({ code: 'custom', message: 'STATUS_INVALID' });
        return z.NEVER;
      }
    }
    return [...out];
  });

export const deliveryListQuery = z
  .object({
    status: statusList.optional(),
    courierId: z.uuid().optional(),
    orderId: z.uuid().optional(),
    period: z.enum(['TODAY', '7D', 'MONTH', 'CUSTOM']).optional(),
    from: localDay.optional(),
    to: localDay.optional(),
    q: z.string().trim().min(2).max(100).optional(),
    cursor: z.string().max(200).optional(),
    limit: limit(100, 50),
  })
  .refine((v) => v.period !== 'CUSTOM' || (v.from && v.to), {
    error: 'FROM_TO_REQUIRED',
    path: ['from'],
  });
export type DeliveryListQuery = z.infer<typeof deliveryListQuery>;

export const deliveryCancelBody = z.object({
  reason: z.string().trim().max(200).optional(),
  version: z.number().int().min(0),
});

const reasonCode = z.string().regex(/^[A-Z_]{2,20}$/);
const reasonText = z.string().trim().min(1).max(200);

export const deliveryCloseBody = z.object({
  result: z.enum(['DELIVERED', 'RETURNED']),
  cashCollectedUzs: money.optional(),
  reasonCode: reasonCode.optional(),
  reasonText: reasonText.optional(),
  version: z.number().int().min(0),
});
export type DeliveryCloseBody = z.infer<typeof deliveryCloseBody>;

export const deliveryPatchBody = z.object({
  result: z.enum(['DELIVERED', 'RETURNED']).optional(),
  cashCollectedUzs: money.optional(),
  reasonCode: reasonCode.optional(),
  reasonText: reasonText.optional(),
  version: z.number().int().min(0),
});
export type DeliveryPatchBody = z.infer<typeof deliveryPatchBody>;

// --- Naqd (8.5) ---
export const cashHandoverBody = z.object({
  amountUzs: positiveMoney.optional(),
  note: z.string().trim().max(200).optional(),
});
export type CashHandoverBody = z.infer<typeof cashHandoverBody>;

export const courierCashQuery = z.object({
  cursor: z.string().max(200).optional(),
  limit: limit(100, 50),
});

// --- Usta (8.7) ---
export const masterServicesPutBody = z.object({
  services: z
    .array(
      z.object({
        id: z.uuid().optional(),
        name: z.string().trim().max(100),
        priceUzs: money,
      }),
    )
    .max(100),
});
export type MasterServicesPutBody = z.infer<typeof masterServicesPutBody>;

export const masterWorkCreateBody = z
  .object({
    masterId: z.uuid(),
    serviceId: z.uuid().optional(),
    title: z.string().trim().min(1).max(200).optional(),
    amountUzs: positiveMoney.optional(),
    workedAt: z.coerce.date(),
  })
  .refine((v) => v.serviceId || (v.title && v.amountUzs), {
    error: 'TITLE_AND_AMOUNT_REQUIRED',
    path: ['title'],
  });
export type MasterWorkCreateBody = z.infer<typeof masterWorkCreateBody>;

export const masterWorksQuery = z.object({
  masterId: z.uuid().optional(),
  date: localDay.optional(),
  month: month.optional(),
  status: z.enum(['APPROVED', 'PENDING']).optional(),
  cursor: z.string().max(200).optional(),
  limit: limit(200, 100),
});
export type MasterWorksQuery = z.infer<typeof masterWorksQuery>;

export const mastersOverviewQuery = z.object({ month: month.optional() });

// --- Bot matnlari (8.6, 8.7.4) ---

const AMOUNT_RE = /^(\d{1,3}(?:[ ,.]\d{3})+|\d+)$/;
const MAX_BOT_AMOUNT = 999_999_999;

/**
 * «Boshqa summa» (8.6): faqat raqam, minglar bo'shliq/vergul/nuqta bilan (`150 000`,
 * `150,000`, `150.000`). Harf yoki kasr bo'lsa `null`. `0 ≤ summa ≤ 999 999 999`.
 * Natija — butun so'm satri (`"150000"`); `Decimal`ga API tomonida o'giriladi.
 */
export function parseMoneyInput(text: string): string | null {
  const t = text.trim().replace(/\s+/g, ' ');
  if (!AMOUNT_RE.test(t)) return null;
  const n = Number(t.replace(/[ ,.]/g, ''));
  if (!Number.isSafeInteger(n) || n < 0 || n > MAX_BOT_AMOUNT) return null;
  return String(n);
}

const FREE_WORK_RE = /^(.+?)\s+(\d{1,3}(?:[ ,.]\d{3})+|\d+)\s*$/s;

/**
 * Usta erkin ishi (8.7.4): matn oxiridagi raqam guruhi — summa, qolgani — nom. Minglik
 * ajratgich faqat keyin aynan 3 raqam kelsa (`50.5` → `null`). Summa ≤ 0, nom bo'sh yoki
 * 200 dan uzun bo'lsa `null` (`MASTER_WORK_TEXT_INVALID`).
 */
export function parseFreeWorkText(text: string): { title: string; amountUzs: string } | null {
  const m = FREE_WORK_RE.exec(text.trim());
  if (!m) return null;
  const title = m[1]!.trim().replace(/\s+/g, ' ');
  const n = Number(m[2]!.replace(/[ ,.]/g, ''));
  if (!title || title.length > 200 || !Number.isSafeInteger(n) || n <= 0) return null;
  if (n > MAX_BOT_AMOUNT) return null;
  return { title, amountUzs: String(n) };
}
