/**
 * Test ma'lumot fabrikalari (F.15.0.2). Har natija backend sxemasidan o'tkaziladi (`contracts.ts`),
 * shunda backend shakli o'zgarsa test darhol yiqiladi. Keyingi bosqichlar `makeClient`/`makeDeal` qo'shadi.
 */
import {
  ERROR_CODES,
  ROLE_PERMISSIONS,
  ROLE_SEGMENT,
  SETTINGS_REGISTRY,
  settingDefault,
  type ErrorCode,
  type Permission,
  type SettingKey,
} from '@azauto/shared';
import { HttpResponse } from 'msw';
import { uuid } from '@/lib/uuid';
import {
  customField,
  meResponse,
  pipelineStage,
  publicSettingsResponse,
  sessionItem,
  type CustomField,
  type MeResponse,
  type PipelineStage,
  type PublicSettings,
  type SessionItem,
} from './contracts';

/** `/auth/me` shakli — `@/auth/authStore` dagi `AuthUser` bilan bir xil. */
export type AuthUser = MeResponse;

let seq = 0;
const next = () => ++seq;

export function makeUser(over: Partial<AuthUser> & { permissions?: Permission[] } = {}): AuthUser {
  const role = over.role ?? 'OPERATOR';
  const n = next();
  return meResponse.parse({
    id: uuid(),
    login: `user${n}`,
    name: `Xodim ${n}`,
    role,
    segment: ROLE_SEGMENT[role] ?? 'RETAIL',
    permissions: [...ROLE_PERMISSIONS[role]],
    locale: 'uz',
    extension: null,
    phone: null,
    ...over,
  });
}

/** Admin: hamma ruxsat (`segment.switch` ham). */
export function makeAdmin(over: Partial<AuthUser> = {}): AuthUser {
  return makeUser({ role: 'ADMIN', ...over });
}

function b64url(obj: unknown): string {
  return btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Soxta JWT: imzo tekshirilmaydi, frontend faqat `exp` ni o'qiydi (F.4.3.9). */
export function makeAccessToken(
  opts: { expInSec?: number; sub?: string; sid?: string; role?: string } = {},
): string {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub: opts.sub ?? uuid(),
    sid: opts.sid ?? uuid(),
    role: opts.role ?? 'OPERATOR',
    tv: 0,
    iat: now,
    exp: now + (opts.expInSec ?? 900),
  };
  return `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url(payload)}.soxta-imzo-${next()}`;
}

/** A.5.3 xato javobi (`X-Request-Id` bilan). `status` berilmasa — kodning standart statusi. */
export function apiError(
  status: number,
  code: string,
  details?: unknown,
  headers?: Record<string, string>,
): Response {
  const message = code in ERROR_CODES ? ERROR_CODES[code as ErrorCode].message : code;
  return HttpResponse.json(
    { error: { code, message, ...(details !== undefined ? { details } : {}) } },
    { status, headers: { 'X-Request-Id': `req-${next()}`, ...headers } },
  );
}

/** `apiError` ning qisqa varianti: status `ERROR_CODES` dan. */
export function apiErrorOf(code: ErrorCode, details?: unknown, headers?: Record<string, string>) {
  return apiError(ERROR_CODES[code].status, code, details, headers);
}

/** `/settings/public` javobi: registrdagi `public` kalitlar standart qiymatlari + o'zgartirishlar. */
export function makeCompanySettings(over: PublicSettings = {}): PublicSettings {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(SETTINGS_REGISTRY) as SettingKey[]) {
    if (SETTINGS_REGISTRY[key].public) out[key] = settingDefault(key);
  }
  out['company.name'] = 'Test kompaniya';
  Object.assign(out, over);
  publicSettingsResponse.parse(out);
  return out;
}

export function makeStage(over: Partial<PipelineStage> = {}): PipelineStage {
  const n = next();
  return pipelineStage.parse({
    id: uuid(),
    segment: 'RETAIL',
    position: n,
    nameUz: `Bosqich ${n}`,
    nameRu: `Этап ${n}`,
    color: '#888888',
    role: null,
    ...over,
  });
}

export function makeCustomField(over: Partial<CustomField> = {}): CustomField {
  const n = next();
  return customField.parse({
    id: uuid(),
    segment: null,
    name: `Maydon ${n}`,
    type: 'TEXT',
    options: [],
    position: n,
    ...over,
  });
}

export function makeSession(over: Partial<SessionItem> = {}): SessionItem {
  const now = new Date();
  return sessionItem.parse({
    id: uuid(),
    deviceType: 'WEB',
    userAgent: 'Mozilla/5.0 (test)',
    ip: '127.0.0.1',
    createdAt: now.toISOString(),
    lastUsedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + 14 * 86_400_000).toISOString(),
    current: false,
    ...over,
  });
}
