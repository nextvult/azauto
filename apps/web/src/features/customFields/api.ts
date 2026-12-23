import {
  CUSTOM_FIELD_TYPES,
  customFieldsPutBody,
  SEGMENTS,
  type CustomFieldsPutBody,
} from '@azauto/shared';
import { z } from 'zod';
import { api } from '@/api/client';
import type { CustomField } from '@/app/bootQueries';

// F.3: sof API funksiyasi. Yo'l: apps/api/src/modules/clients/clients.routes.ts (1.10.5).
// O'qish `useCustomFieldsQuery` (`@/app/bootQueries`, `?all=true`) orqali — kesh bitta.

/**
 * Javob sxemasi VAQTINCHA shu yerda (shared'da javob sxemalari yo'q, docs/frontend-sorovlar.md №1).
 * Shakl `customFields.service.ts` dagi `FieldDef`.
 */
const customFieldList = z
  .object({
    items: z.array(
      z
        .object({
          id: z.uuid(),
          segment: z.enum(SEGMENTS).nullable(),
          name: z.string(),
          type: z.enum(CUSTOM_FIELD_TYPES),
          options: z.array(z.string()),
          position: z.number().int(),
        })
        .strict(),
    ),
  })
  .strict();

/**
 * `PUT /custom-fields` (`settings.manage`): butun ro'yxat bitta tranzaksiyada. Javob — saqlangandan
 * keyingi hamma maydon (`?all=true` bilan bir xil shakl).
 */
export async function saveCustomFields(body: CustomFieldsPutBody): Promise<CustomField[]> {
  const res = await api.put('/custom-fields', {
    body: customFieldsPutBody.parse(body),
    schema: customFieldList,
  });
  return res.items;
}
