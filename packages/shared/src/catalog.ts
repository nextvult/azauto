import { z } from 'zod';

/**
 * Kod normallashtirish (8.9.3, S.3.9). 4-modul `Product.catalogNormalized` va 8-modul kross-katalog
 * **bir xil** funksiyani ishlatadi: aks holda qidiruv mos kelmaydi.
 *
 * Qadamlar: `NFKC` → katta harf → kirill o'xshash harflar lotinga → `[A-Z0-9]` dan boshqa hamma
 * belgi (bo'shliq, tire, nuqta, `/`) olib tashlanadi. `d-1660`, `D 1660`, `Д1660` → `D1660`.
 */
const CYR_LOOKALIKE: Record<string, string> = {
  А: 'A',
  В: 'B',
  Е: 'E',
  К: 'K',
  М: 'M',
  Н: 'H',
  О: 'O',
  Р: 'P',
  С: 'C',
  Т: 'T',
  Х: 'X',
  Д: 'D',
};

export function normalizeCode(s: string | null | undefined): string {
  if (!s) return '';
  let out = '';
  for (const ch of s.normalize('NFKC').toUpperCase()) out += CYR_LOOKALIKE[ch] ?? ch;
  return out.replace(/[^A-Z0-9]/g, '');
}

/** Normallashtirilgan qiymatdagi faqat raqamlar. */
export function codeDigits(s: string): string {
  return normalizeCode(s).replace(/\D/g, '');
}

// --- 8-modul --- Kross-katalog doimiylari va so'rov sxemalari (8.9, 8.14).

/** Doimiy limitlar (8.14 oxiri): sozlama emas. */
export const CATALOG_LIMITS = {
  searchFactory: 80,
  searchCards: 40,
  searchProducts: 40,
  cardCodes: 10,
  brandCodes: 30,
  vehicles: 200,
  oeNumbers: 50,
  images: 12,
  note: 300,
  imageBytes: 6 * 1024 * 1024,
  importBytes: 35 * 1024 * 1024,
  drawingsPerRequest: 50,
  bannerBytes: 3 * 1024 * 1024,
  translateBatch: 50,
  translateAttempts: 5,
} as const;

export const CATALOG_IMAGE_MIMES = ['image/webp', 'image/jpeg', 'image/png'] as const;

/** Xitoycha belgi (8.9.4): bo'lsa mashina nomi AI bilan o'giriladi. */
export const HAN_RE = /[㐀-鿿]/;

export const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;

const typeKey = z.string().regex(/^[A-Z][A-Z0-9_]{1,15}$/);

export const catalogCodeTypesPutBody = z.object({
  types: z
    .array(
      z.object({
        id: z.uuid().optional(),
        key: typeKey,
        name: z.string().trim().min(1).max(60),
        pattern: z
          .string()
          .max(200)
          .refine(
            (p) => {
              try {
                new RegExp(p);
                return true;
              } catch {
                return false;
              }
            },
            { error: 'REGEX_INVALID' },
          )
          .nullable()
          .optional(),
        optionalPrefix: z
          .string()
          .regex(/^[A-Z0-9]{1,5}$/)
          .nullable()
          .optional(),
        isPrimary: z.boolean().default(false),
        isActive: z.boolean().default(true),
      }),
    )
    .min(1)
    .max(20),
});
export type CatalogCodeTypesPutBody = z.infer<typeof catalogCodeTypesPutBody>;

const brandName = z.string().trim().min(1).max(50);

const cardFields = {
  codes: z
    .array(z.object({ type: typeKey, value: z.string().trim().min(1).max(60) }))
    .max(CATALOG_LIMITS.cardCodes),
  brandCodes: z
    .array(z.object({ brand: brandName, code: z.string().trim().min(1).max(60) }))
    .max(CATALOG_LIMITS.brandCodes),
  oeNumbers: z.array(z.string().trim().min(1).max(60)).max(CATALOG_LIMITS.oeNumbers),
  vehicles: z.array(z.string().trim().min(1).max(100)).max(CATALOG_LIMITS.vehicles),
  positionCode: z
    .string()
    .regex(/^[A-Z_]{2,20}$/)
    .nullable()
    .optional(),
  note: z.string().trim().max(CATALOG_LIMITS.note).nullable().optional(),
  imageIds: z.array(z.uuid()).max(CATALOG_LIMITS.images),
  basedOnFactoryRowId: z.uuid().nullable().optional(),
};

export const catalogCardBody = z.object({
  ...cardFields,
  codes: cardFields.codes.default([]),
  brandCodes: cardFields.brandCodes.default([]),
  oeNumbers: cardFields.oeNumbers.default([]),
  vehicles: cardFields.vehicles.default([]),
  imageIds: cardFields.imageIds.default([]),
});
export type CatalogCardBody = z.infer<typeof catalogCardBody>;

/** PATCH: berilmagan maydon o'zgarmaydi (standart qiymatlar yo'q). */
export const catalogCardPatchBody = z
  .object(cardFields)
  .partial()
  .extend({ version: z.number().int().min(0) });
export type CatalogCardPatchBody = z.infer<typeof catalogCardPatchBody>;

export const catalogOeLinkBody = z
  .object({
    oeValue: z.string().trim().min(1).max(60),
    targetKind: z.enum(['STANDARD', 'BRAND']),
    targetTypeKey: typeKey.optional(),
    targetBrand: brandName.optional(),
    targetValue: z.string().trim().min(1).max(60),
    vehicleNote: z.string().trim().max(80).optional(),
  })
  .refine((v) => (v.targetKind === 'STANDARD' ? !!v.targetTypeKey : !!v.targetBrand), {
    error: 'TARGET_REQUIRED',
    path: ['targetKind'],
  });
export type CatalogOeLinkBody = z.infer<typeof catalogOeLinkBody>;

export const catalogSearchQuery = z.object({ q: z.string().trim().min(2).max(100) });

export const catalogOeListQuery = z.object({
  q: z.string().trim().max(100).optional(),
  source: z.enum(['CARD', 'LINK', 'PRODUCT']),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type CatalogOeListQuery = z.infer<typeof catalogOeListQuery>;

export const catalogRowsQuery = z.object({
  kind: z.enum(['FACTORY', 'CARD', 'PRODUCT', 'OE_LINK']),
  q: z.string().trim().max(100).optional(),
  positionCode: z
    .string()
    .regex(/^[A-Z_]{2,20}$/)
    .optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type CatalogRowsQuery = z.infer<typeof catalogRowsQuery>;

export const catalogSuggestQuery = z.object({ q: z.string().trim().max(100).default('') });

export const catalogClientTextBody = z.object({
  clientId: z.uuid(),
  kind: z.enum(['CARD', 'FACTORY']),
  id: z.uuid(),
  code: z.object({
    type: typeKey.optional(),
    brand: brandName.optional(),
    value: z.string().trim().min(1).max(60),
  }),
});
export type CatalogClientTextBody = z.infer<typeof catalogClientTextBody>;

export const catalogAiTextBody = z.object({ text: z.string().trim().min(1).max(20_000) });

/** AI ekstrakt natijasi (8.9.11): qoralama, bazaga yozilmaydi. */
export const catalogAiDraft = z.object({
  primaryCodes: z.array(z.string()).default([]),
  otherCodes: z.array(z.string()).default([]),
  oeNumbers: z.array(z.string()).default([]),
  manufacturers: z.array(z.string()).default([]),
  brandCodes: z.array(z.object({ brand: z.string(), code: z.string() })).default([]),
});
export type CatalogAiDraft = z.infer<typeof catalogAiDraft>;
