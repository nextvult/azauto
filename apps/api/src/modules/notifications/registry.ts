import { DEFAULT_NOTIFICATION_TYPES, type NotificationTypeDef } from '@azauto/shared';

/**
 * Bildirishnoma turlari registri (3.16.2, S.2.8, S.4.3). 3-modul turlari shu yerda; boshqa
 * modullar ishga tushishda `registerNotificationType` chaqiradi (migratsiyasiz).
 */
const types = new Map<string, NotificationTypeDef>();

export function registerNotificationType(def: NotificationTypeDef): void {
  if (!/^[A-Z][A-Z0-9_]{1,59}$/.test(def.code)) {
    throw new Error(`registerNotificationType: kod UPPER_SNAKE bo'lishi kerak (${def.code})`);
  }
  types.set(def.code, Object.freeze({ ...def }));
}

for (const def of DEFAULT_NOTIFICATION_TYPES) registerNotificationType(def);

export function getNotificationType(code: string): NotificationTypeDef | undefined {
  return types.get(code);
}

export function requireNotificationType(code: string): NotificationTypeDef {
  const def = types.get(code);
  if (!def) throw new Error(`Bildirishnoma turi ro'yxatda yo'q: ${code}`);
  return def;
}

/** `retention = SHORT` turlar kodlari (3.16.7). */
export function shortRetentionTypes(): string[] {
  return [...types.values()].filter((t) => t.retention === 'SHORT').map((t) => t.code);
}
