import { botPermissionsOf, type BotPermission, type Permission, type Role } from '@azauto/shared';
import { AppError } from './errors.js';
import type { Actor } from './actor.js';

/**
 * Bot orqali kelgan xodim (S.2.1, 8.2.3): kuryer va usta CRM'ga kirmaydi, sessiyasi yo'q. Actor'ni
 * 9-modul `resolveBotActor(chatId)` yasaydi (ichki); 8-modul faqat shu turni qabul qiladi.
 * Ruxsatlar `ROLE_PERMISSIONS[role] ∪ BOT_PERMISSIONS[role]` (S.5.3).
 */
export interface BotActor {
  type: 'USER';
  via: 'BOT';
  userId: string;
  role: Role;
  permissions: ReadonlySet<BotPermission>;
}

/** Bot servislari qabul qiladigan actor: bot yoki CRM xodimi (admin qo'lda yopishi, 8.4.6). */
export type StaffActor = Actor | BotActor;

export function botActorFor(user: { id: string; role: Role }): BotActor {
  return {
    type: 'USER',
    via: 'BOT',
    userId: user.id,
    role: user.role,
    permissions: botPermissionsOf(user.role),
  };
}

export function isBotActor(a: unknown): a is BotActor {
  return typeof a === 'object' && a !== null && (a as { via?: string }).via === 'BOT';
}

export function hasPermission(a: StaffActor, key: BotPermission): boolean {
  return (a.permissions as ReadonlySet<BotPermission>).has(key);
}

/** `assertPermission(actor, key)` (S.5.3): ruxsat bo'lmasa `403 FORBIDDEN`. */
export function assertPermission(a: StaffActor, key: BotPermission): void {
  if (!hasPermission(a, key)) {
    throw new AppError('FORBIDDEN', { details: { required: [key] } });
  }
}

/** CRM ruxsati (bot actor'ida ham `ROLE_PERMISSIONS` bo'ladi). */
export function hasCrmPermission(a: StaffActor, key: Permission): boolean {
  return hasPermission(a, key);
}
