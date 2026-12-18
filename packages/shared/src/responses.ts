import { z } from 'zod';
import { CUSTOM_FIELD_TYPES, STAGE_ROLES } from './crm.js';
import {
  DEVICE_TYPES,
  LOCALES,
  REVOKE_REASONS,
  ROLES,
  SEGMENTS,
} from './roles.js';

/**
 * Server JAVOB sxemalari (frontend so'rovi №1; F.3.2, F.4.6).
 * Frontend javobni shu sxemalar bilan parse qiladi; backend testlari ham javobni shular bilan tekshiradi.
 */

const dateTime = z.string();
const uuid = z.uuid();

// ---------- Auth ----------

/** `POST /auth/login` va `GET /auth/me` dagi foydalanuvchi — ikkalasida bir xil shakl. */
export const authUserSchema = z.object({
  id: uuid,
  login: z.string(),
  name: z.string(),
  role: z.enum(ROLES),
  segment: z.enum(SEGMENTS).nullable(),
  permissions: z.array(z.string()),
  locale: z.enum(LOCALES),
  extension: z.string().nullable(),
  phone: z.string().nullable(),
});
export type AuthUser = z.infer<typeof authUserSchema>;
export const meResponse = authUserSchema;
export type MeResponse = AuthUser;

/** `POST /auth/refresh`, `POST /auth/change-password`. */
export const tokenResponse = z.object({
  accessToken: z.string(),
  /** Soniyalarda. */
  expiresIn: z.number().int(),
});
export type TokenResponse = z.infer<typeof tokenResponse>;

export const loginResponse = tokenResponse.extend({ user: authUserSchema });
export type LoginResponse = z.infer<typeof loginResponse>;

export const sessionItemSchema = z.object({
  id: uuid,
  deviceType: z.enum(DEVICE_TYPES),
  userAgent: z.string().nullable(),
  ip: z.string().nullable(),
  createdAt: dateTime,
  lastUsedAt: dateTime,
  expiresAt: dateTime,
  current: z.boolean(),
});
export type SessionItem = z.infer<typeof sessionItemSchema>;
export const sessionsResponse = z.object({ items: z.array(sessionItemSchema) });
export type SessionsResponse = z.infer<typeof sessionsResponse>;

export const revokeReasonSchema = z.enum(REVOKE_REASONS);

// ---------- Voronka ----------

export const pipelineStageSchema = z.object({
  id: uuid,
  segment: z.enum(SEGMENTS),
  position: z.number().int(),
  nameUz: z.string(),
  nameRu: z.string().nullable(),
  color: z.string(),
  role: z.enum(STAGE_ROLES).nullable(),
});
export type PipelineStage = z.infer<typeof pipelineStageSchema>;
export const pipelineStagesResponse = z.object({ items: z.array(pipelineStageSchema) });
export type PipelineStagesResponse = z.infer<typeof pipelineStagesResponse>;

// ---------- Maxsus maydonlar ----------

export const customFieldSchema = z.object({
  id: uuid,
  segment: z.enum(SEGMENTS).nullable(),
  name: z.string(),
  type: z.enum(CUSTOM_FIELD_TYPES),
  options: z.array(z.string()),
  position: z.number().int(),
});
export type CustomField = z.infer<typeof customFieldSchema>;
export const customFieldsResponse = z.object({ items: z.array(customFieldSchema) });
export type CustomFieldsResponse = z.infer<typeof customFieldsResponse>;

// ---------- Sozlamalar ----------

/** `GET /settings/public`: `{ [kalit]: qiymat }` (faqat `public` kalitlar; qiymat turi kalitga bog'liq, settings.ts). */
export const publicSettingsResponse = z.record(z.string(), z.unknown());
export type PublicSettingsResponse = z.infer<typeof publicSettingsResponse>;

// ---------- Xodimlar ----------

/** `users.read` siz qisqa shakl (`GET /users`). */
export const userBasicSchema = z.object({
  id: uuid,
  name: z.string(),
  role: z.enum(ROLES),
  isActive: z.boolean(),
});
export type UserBasic = z.infer<typeof userBasicSchema>;

export const userFullSchema = userBasicSchema.extend({
  login: z.string(),
  phone: z.string().nullable(),
  extension: z.string().nullable(),
  locale: z.enum(LOCALES),
  lastLoginAt: dateTime.nullable(),
  createdAt: dateTime,
  updatedAt: dateTime,
  version: z.number().int(),
});
export type UserFull = z.infer<typeof userFullSchema>;

/** `GET /users`: `users.read` bo'lsa to'liq, aks holda qisqa shakl. */
export const usersResponse = z.object({
  items: z.array(z.union([userFullSchema, userBasicSchema])),
  nextCursor: uuid.nullable(),
});
export type UsersResponse = z.infer<typeof usersResponse>;

// ---------- Audit ----------

export const auditItemSchema = z.object({
  id: uuid,
  actorId: uuid.nullable(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string().nullable(),
  before: z.unknown().nullable(),
  after: z.unknown().nullable(),
  ip: z.string().nullable(),
  requestId: z.string().nullable(),
  createdAt: dateTime,
});
export type AuditItem = z.infer<typeof auditItemSchema>;
export const auditResponse = z.object({
  items: z.array(auditItemSchema),
  nextCursor: uuid.nullable(),
});
export type AuditResponse = z.infer<typeof auditResponse>;
