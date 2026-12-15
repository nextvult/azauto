import { clientCreateBody, normalizePhone, type ClientCreateBody } from '@azauto/shared';
import { z } from 'zod';

// Oyna formalarining sxemalari (komponentsiz — test va Fast Refresh uchun alohida fayl).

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
      comment: z.string().trim().max(1000),
      productText: z.string().trim().max(500),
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
