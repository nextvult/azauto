import {
  DEVICE_TYPES,
  extensionField,
  localeField,
  loginField,
  nameField,
  passwordField,
  phoneField,
  roleField,
} from '@azauto/shared';
import { z } from 'zod';

// Javob sxemalari VAQTINCHA shu yerda: `packages/shared` da javob sxemalari yo'q
// (docs/frontend-sorovlar.md №1). Shakl `apps/api/src/modules/users/users.service.ts` dagi
// `userFullSelect` va `auth/session.service.ts` dagi `listOpenSessions` dan aynan olingan.
// Maydon sxemalari (`roleField`, `localeField`…) shared'dan — qayta yozilmaydi.

/** `GET /users` (`users.read` bilan), `POST /users`, `PATCH /users/:id` javobi. */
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
export type StaffUser = z.infer<typeof staffUser>;

export const staffUserPage = z
  .object({ items: z.array(staffUser), nextCursor: z.uuid().nullable() })
  .strict();

/** `GET /users/:id/sessions` (`sessions.manage`). */
export const staffSession = z
  .object({
    id: z.uuid(),
    deviceType: z.enum(DEVICE_TYPES),
    userAgent: z.string().nullable(),
    ip: z.string(),
    createdAt: z.iso.datetime(),
    lastUsedAt: z.iso.datetime(),
    expiresAt: z.iso.datetime(),
    current: z.boolean(),
  })
  .strict();
export const staffSessions = z.object({ items: z.array(staffSession) }).strict();
export type StaffSession = z.infer<typeof staffSession>;

// --- Forma (manba 4.11) ---
// Forma qiymatlari satr: bo'sh telefon/ichki raqam → `null`, bo'sh parol (tahrirda) → o'zgarmaydi.
// Maydon qoidalari shared sxemalaridan; login `loginField` orqali normallashtiriladi (0.5.2, F.4.8).

const empty = z.literal('');

function staffFormSchema(passwordRequired: boolean) {
  return z.object({
    login: loginField,
    name: nameField,
    role: roleField,
    phone: z.union([empty, phoneField]),
    extension: z.union([empty, extensionField]),
    locale: localeField,
    isActive: z.boolean(),
    password: passwordRequired ? passwordField : z.union([empty, passwordField]),
  });
}

/** Yaratish: parol majburiy (0.5.4). */
export const createStaffForm = staffFormSchema(true);
/** Tahrirlash: parol bo'sh qoldirilsa o'zgarmaydi (manba 4.11). */
export const editStaffForm = staffFormSchema(false);

export type StaffFormInput = z.input<typeof createStaffForm>;
export type StaffFormValues = z.output<typeof createStaffForm>;
