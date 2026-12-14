import { z } from 'zod';
import { DEVICE_TYPES, LOCALES, ROLES, SETTING_SCOPES } from './roles.js';

/** 0.5.2: trim → kichik harf → ketma-ket bo'shliqlar bittaga. */
export function normalizeLogin(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

export const LOGIN_REGEX = /^[a-z0-9._\- ]{3,32}$/;
export const PHONE_E164_REGEX = /^\+[1-9]\d{6,14}$/;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

export const loginField = z
  .string()
  .max(200)
  .transform(normalizeLogin)
  .pipe(z.string().regex(LOGIN_REGEX, { error: 'LOGIN_FORMAT' }));

export const passwordField = z.string().min(PASSWORD_MIN).max(PASSWORD_MAX);

export const nameField = z.string().trim().min(1).max(100);

export const phoneField = z.string().trim().regex(PHONE_E164_REGEX, { error: 'PHONE_FORMAT' });

export const extensionField = z.string().trim().min(1).max(20);

export const roleField = z.enum(ROLES);
export const deviceTypeField = z.enum(DEVICE_TYPES);
export const localeField = z.enum(LOCALES);
export const settingScopeField = z.enum(SETTING_SCOPES);

/** Kursorli sahifalash (A.5.2). */
export const paginationQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.uuid().optional(),
});

const booleanString = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((v) => v === true || v === 'true');

// --- Auth ---
export const loginBody = z.object({
  // Kirishda format tekshirilmaydi: noto'g'ri login ham oddiy 401 bo'ladi (0.6.3).
  login: z.string().min(1).max(200),
  password: z.string().min(1).max(1024),
  deviceType: deviceTypeField,
});
export type LoginBody = z.infer<typeof loginBody>;

export const changePasswordBody = z.object({
  currentPassword: z.string().min(1).max(1024),
  newPassword: z.string().max(PASSWORD_MAX),
  newPasswordConfirm: z.string().max(PASSWORD_MAX),
});
export type ChangePasswordBody = z.infer<typeof changePasswordBody>;

// --- Users ---
export const userCreateBody = z.object({
  login: loginField,
  password: passwordField,
  name: nameField,
  role: roleField,
  phone: phoneField.nullish(),
  extension: extensionField.nullish(),
  locale: localeField.optional(),
});
export type UserCreateBody = z.infer<typeof userCreateBody>;

export const userUpdateBody = z
  .object({
    version: z.number().int().min(0),
    login: loginField.optional(),
    name: nameField.optional(),
    role: roleField.optional(),
    phone: phoneField.nullable().optional(),
    extension: extensionField.nullable().optional(),
    isActive: z.boolean().optional(),
    locale: localeField.optional(),
  })
  .strict();
export type UserUpdateBody = z.infer<typeof userUpdateBody>;

export const userPasswordBody = z.object({ password: passwordField });

export const userListQuery = paginationQuery.extend({
  role: roleField.optional(),
  isActive: booleanString.optional(),
  q: z.string().trim().min(1).max(100).optional(),
});
export type UserListQuery = z.infer<typeof userListQuery>;

// --- Settings ---
export const settingsPatchBody = z.object({
  items: z
    .array(
      z.object({
        key: z.string().min(1).max(100),
        scope: settingScopeField.default('GLOBAL'),
        value: z.unknown(),
        version: z.number().int().min(0).optional(),
      }),
    )
    .min(1)
    .max(100),
});
export type SettingsPatchBody = z.infer<typeof settingsPatchBody>;

// --- Audit ---
export const auditListQuery = paginationQuery.extend({
  entityType: z.string().max(100).optional(),
  entityId: z.string().max(100).optional(),
  actorId: z.uuid().optional(),
  action: z.string().max(100).optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
});
export type AuditListQuery = z.infer<typeof auditListQuery>;

export const idParams = z.object({ id: z.uuid() });
