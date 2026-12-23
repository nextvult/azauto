/**
 * Backend javoblarining Zod sxemalari — MSW handlerlari javobni shu bilan yasaydi/tekshiradi (F.15.0.2).
 * VAQTINCHA shu yerda: `packages/shared` da javob sxemalari yo'q (docs/frontend-sorovlar.md №1).
 * Shakl `apps/api/src/modules/{auth,settings,pipeline,clients}` kodidan aynan olingan.
 * Maydon sxemalari (`roleField`, `localeField`…) shared'dan — qayta yozilmaydi.
 */
import {
  CUSTOM_FIELD_TYPES,
  DEVICE_TYPES,
  PERMISSIONS,
  SEGMENTS,
  SETTINGS_REGISTRY,
  STAGE_ROLES,
  localeField,
  roleField,
  type SettingKey,
  type SettingValue,
} from '@azauto/shared';
import { z } from 'zod';

const permission = z.enum(PERMISSIONS);
const segment = z.enum(SEGMENTS);

/** `GET /auth/me` (auth.service.ts `me`, F.4.2). */
export const meResponse = z
  .object({
    id: z.uuid(),
    login: z.string(),
    name: z.string(),
    role: roleField,
    segment,
    permissions: z.array(permission),
    locale: localeField,
    extension: z.string().nullable(),
    phone: z.string().nullable(),
  })
  .strict();
export type MeResponse = z.infer<typeof meResponse>;

/** `POST /auth/login` — `user` qisqa shaklda (login/extension/phone yo'q). */
export const loginResponse = z
  .object({
    accessToken: z.string().min(1),
    expiresIn: z.number().int().positive(),
    user: meResponse.pick({
      id: true,
      name: true,
      role: true,
      segment: true,
      permissions: true,
      locale: true,
    }),
  })
  .strict();
export type LoginResponse = z.infer<typeof loginResponse>;

/** `POST /auth/refresh`, `POST /auth/change-password`. */
export const tokenResponse = z
  .object({ accessToken: z.string().min(1), expiresIn: z.number().int().positive() })
  .strict();
export type TokenResponse = z.infer<typeof tokenResponse>;

/** `GET /auth/sessions` (session.service.ts `listOpenSessions`). */
export const sessionItem = z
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
export const sessionsResponse = z.object({ items: z.array(sessionItem) }).strict();
export type SessionItem = z.infer<typeof sessionItem>;

/** `GET /settings/public` — faqat `public` kalitlar, qiymati registr sxemasi bo'yicha. */
export type PublicSettings = { [K in SettingKey]?: SettingValue<K> };
export const publicSettingsResponse = z.record(z.string(), z.unknown()).superRefine((obj, ctx) => {
  for (const [key, value] of Object.entries(obj)) {
    const def = (SETTINGS_REGISTRY as Record<string, { public: boolean; schema: z.ZodType }>)[key];
    if (!def) {
      ctx.addIssue({ code: 'custom', message: `noma'lum sozlama: ${key}` });
      continue;
    }
    if (!def.public) ctx.addIssue({ code: 'custom', message: `public emas: ${key}` });
    const r = def.schema.safeParse(value);
    if (!r.success) ctx.addIssue({ code: 'custom', message: `${key}: ${r.error.message}` });
  }
});

/** `GET /pipeline/stages` (pipeline.service.ts `stageSelect`). */
export const pipelineStage = z
  .object({
    id: z.uuid(),
    segment,
    position: z.number().int(),
    nameUz: z.string(),
    nameRu: z.string().nullable(),
    color: z.string(),
    role: z.enum(STAGE_ROLES).nullable(),
  })
  .strict();
export const pipelineStagesResponse = z.object({ items: z.array(pipelineStage) }).strict();
export type PipelineStage = z.infer<typeof pipelineStage>;

/** `GET /custom-fields` (customFields.service.ts `FieldDef`). */
export const customField = z
  .object({
    id: z.uuid(),
    segment: segment.nullable(),
    name: z.string(),
    type: z.enum(CUSTOM_FIELD_TYPES),
    options: z.array(z.string()),
    position: z.number().int(),
  })
  .strict();
export const customFieldsResponse = z.object({ items: z.array(customField) }).strict();
export type CustomField = z.infer<typeof customField>;

/** A.5.3 xato tanasi. */
export const errorBody = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});
