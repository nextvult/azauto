import {
  clientCreateBody,
  moneyField,
  normalizePhone,
  type ClientCreateBody,
} from '@azauto/shared';
import { z } from 'zod';

// Oyna formalarining sxemalari (komponentsiz — test va Fast Refresh uchun alohida fayl).

// --- Summa (Sotildi 1.7.2, Summa 1.7.6) ---

/**
 * Foydalanuvchi yozgan summani backend formatiga (`125000.50`) keltiradi: kartochkada summa
 * «1 250 000,50» ko'rinishida chiqadi, shuning uchun aynan shu yozuv ham qabul qilinadi.
 * Bo'shliqlar (oddiy, NBSP, tor NBSP — `Intl` ming ajratuvchilari) olib tashlanadi; nuqta yo'q va
 * bitta vergul bo'lsa u o'nlik ajratuvchi. Boshqa holatlar o'zgarishsiz qaytadi — `moneyField`
 * ularni rad etadi (masalan `1,250,000` noaniq: ming ajratuvchimi yoki o'nlikmi).
 */
export function normalizeMoneyInput(raw: string): string {
  const s = raw.replace(/[\s\u00a0\u202f]/g, '');
  if (!s.includes('.') && s.split(',').length === 2) return s.replace(',', '.');
  return s;
}

/** Ixtiyoriy summa maydoni: bo'sh qator yoki `moneyField` (vergul/bo'shliq bilan ham). */
export const optionalMoneyInput = z.string().transform((raw, ctx) => {
  const v = normalizeMoneyInput(raw);
  if (v === '') return '';
  const r = moneyField.safeParse(v);
  if (r.success) return r.data;
  ctx.addIssue({ code: 'custom', message: 'MONEY_FORMAT' });
  return z.NEVER;
});

export const amountFormSchema = z.object({ amount: optionalMoneyInput });
export type AmountFormInput = z.input<typeof amountFormSchema>;
export type AmountFormValues = z.output<typeof amountFormSchema>;

/** Olmadi/Spam/Qayta ochish matn maydonlari chegarasi (backend `deal*Body` bilan bir xil). */
export const TEXT_LIMITS = { comment: 1000, productText: 500, reopenReason: 500 } as const;

// --- Olmadi (1.7.3) ---

export type LostReason = {
  code: string;
  nameUz: string;
  nameRu?: string | null;
  requiresComment: boolean;
  requiresProduct: boolean;
};

/** T26: `requiresComment` → izoh, `requiresProduct` → tovar matni majburiy (forma darajasida). */
export function loseFormSchema(reasons: readonly LostReason[]) {
  return z
    .object({
      reasonCode: z.string().min(1),
      comment: z.string().trim().max(TEXT_LIMITS.comment),
      productText: z.string().trim().max(TEXT_LIMITS.productText),
    })
    .superRefine((v, ctx) => {
      const r = reasons.find((x) => x.code === v.reasonCode);
      if (r?.requiresComment && !v.comment) {
        ctx.addIssue({ code: 'custom', path: ['comment'], message: 'REQUIRED' });
      }
      if (r?.requiresProduct && !v.productText) {
        ctx.addIssue({ code: 'custom', path: ['productText'], message: 'REQUIRED' });
      }
    });
}
export type LoseValues = { reasonCode: string; comment: string; productText: string };

// --- Tez qo'shish (1.13.3): maydonlar backend sxemasidan (`clientCreateBody`) ---

const shape = clientCreateBody.shape;
const vehicleShape = clientCreateBody.shape.vehicle.unwrap().shape;

export const quickAddForm = z.object({
  name: shape.name,
  phone: shape.phone.refine((v) => normalizePhone(v) !== null, { message: 'PHONE' }),
  vehicleModel: z.union([z.literal(''), vehicleShape.model]),
  vehicleTypeCode: z.string(),
});
export type QuickAddValues = z.output<typeof quickAddForm>;

/** Forma → `POST /clients` tanasi: mashina modeli bo'lmasa `vehicle` yuborilmaydi. */
export function toCreateBody(v: QuickAddValues): ClientCreateBody {
  return {
    name: v.name,
    phone: v.phone,
    ...(v.vehicleModel
      ? {
          vehicle: {
            model: v.vehicleModel,
            ...(v.vehicleTypeCode ? { vehicleTypeCode: v.vehicleTypeCode } : {}),
          },
        }
      : {}),
  };
}
