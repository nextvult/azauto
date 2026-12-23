import { localeField, roleField } from '@azauto/shared';
import { z } from 'zod';

// Javob sxemasi VAQTINCHA shu yerda (shared'da javob sxemalari yo'q, docs/frontend-sorovlar.md №1).
// Shakl: `apps/api/src/modules/users/users.service.ts` `userFullSelect` (`users.read` bilan).
export const staffUser = z
  .object({
    id: z.uuid(),
    login: z.string(),
    name: z.string(),
    role: roleField,
    isActive: z.boolean(),
    phone: z.string().nullable(),
    extension: z.string().nullable(),
    locale: localeField,
    lastLoginAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    version: z.number().int(),
  })
  .strict();
export type StaffMember = z.infer<typeof staffUser>;

export const staffUserPage = z
  .object({ items: z.array(staffUser), nextCursor: z.uuid().nullable() })
  .strict();
export type StaffPage = z.infer<typeof staffUserPage>;
