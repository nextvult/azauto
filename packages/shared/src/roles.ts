/** Rollar tizimda qotirilgan (0.2). Ruxsatlar `permissions.ts`da. */
export const ROLES = ['ADMIN', 'OPERATOR', 'WHOLESALE_MANAGER', 'MASTER', 'COURIER'] as const;
export type Role = (typeof ROLES)[number];

export const SEGMENTS = ['RETAIL', 'WHOLESALE'] as const;
export type Segment = (typeof SEGMENTS)[number];

export const DEVICE_TYPES = ['WEB', 'MOBILE'] as const;
export type DeviceType = (typeof DEVICE_TYPES)[number];

export const LOCALES = ['uz', 'ru'] as const;
export type Locale = (typeof LOCALES)[number];

export const SETTING_SCOPES = ['GLOBAL', 'RETAIL', 'WHOLESALE'] as const;
export type SettingScope = (typeof SETTING_SCOPES)[number];

export const REVOKE_REASONS = [
  'LOGOUT',
  'REPLACED',
  'PASSWORD_CHANGED',
  'ADMIN_ACTION',
  'USER_CHANGED',
  'REUSE_DETECTED',
  'EXPIRED',
] as const;
export type RevokeReason = (typeof REVOKE_REASONS)[number];

/**
 * Rolga qotirilgan segment (0.2.1). `null` — segment roldan kelmaydi:
 * `segment.switch` ruxsati bo'lsa `X-Segment` sarlavhasidan olinadi.
 */
export const ROLE_SEGMENT: Readonly<Record<Role, Segment | null>> = {
  ADMIN: null,
  OPERATOR: 'RETAIL',
  WHOLESALE_MANAGER: 'WHOLESALE',
  MASTER: null,
  COURIER: null,
};
