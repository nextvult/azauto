import {
  CHANNELS,
  LEAD_SOURCE_KINDS,
  LEAD_SOURCE_TYPES,
  leadFormSchema,
  roleField,
  SEGMENTS,
} from '@azauto/shared';
import { z } from 'zod';

// Javob sxemalari VAQTINCHA feature ichida: `packages/shared` da javob sxemalari yo'q
// (docs/frontend-sorovlar.md №1). Shakl `apps/api/src/modules/leads/leads.service.ts` dagi
// `sourceSelect` dan aynan olingan; forma sxemasi shared'dagi `leadFormSchema`.

/** `GET /lead-sources` qatori, `POST` (201) va `PATCH` javobi. */
export const leadSourceSchema = z
  .object({
    id: z.uuid(),
    type: z.enum(LEAD_SOURCE_TYPES),
    channel: z.enum(CHANNELS).nullable(),
    segment: z.enum(SEGMENTS),
    name: z.string(),
    kind: z.enum(LEAD_SOURCE_KINDS).nullable(),
    slug: z.string(),
    isActive: z.boolean(),
    /** `DEFAULT` | `UNSORTED` | bosqich id'si (1.11.1). */
    targetStage: z.string(),
    defaultOwnerId: z.uuid().nullable(),
    form: leadFormSchema.nullable(),
    submissionsCount: z.number().int(),
    lastSubmissionAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    version: z.number().int(),
  })
  .strict();
export type LeadSource = z.infer<typeof leadSourceSchema>;
export type LeadSourceKind = (typeof LEAD_SOURCE_KINDS)[number];

export const leadSourceList = z.object({ items: z.array(leadSourceSchema) }).strict();

/** `GET /users` qatori (`users.read` to'liq, `users.readBasic` qisqa) — mas'ul tanlovi uchun kerakli qismi. */
export const ownerSchema = z
  .object({ id: z.uuid(), name: z.string(), role: roleField, isActive: z.boolean() })
  .loose();
export type Owner = z.infer<typeof ownerSchema>;
export const ownerPage = z
  .object({ items: z.array(ownerSchema), nextCursor: z.string().nullable() })
  .strict();

/** `GET /settings` qatori: bu sahifaga faqat kalit, qiymat va versiya kerak (to'liq sxema `features/settings` da). */
export const settingRow = z
  .object({ key: z.string(), value: z.unknown(), version: z.number().int().min(0) })
  .loose();
export const settingRows = z.object({ items: z.array(settingRow) }).strict();
