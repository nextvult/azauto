// 0-modul hodisalari: sessiya va sozlamalar (F.6.2 jadvalining birinchi ikki qatori).
import { forceLogout } from '@/auth/session';
import { settingsKeys } from '@/api/keys';
import { registerRealtimeHandlers } from '../registry';
import { registerSoundHandlers } from '../sounds';

/**
 * `session.revoked.reason` → `forceLogout` kodi (F.4.5):
 * `REPLACED` → `AUTH_SESSION_REPLACED`; `LOGOUT` (boshqa tabdan) → sababsiz; qolgani → `AUTH_SESSION_REVOKED`.
 */
export function revokeReasonToCode(reason: string): string | undefined {
  if (reason === 'REPLACED') return 'AUTH_SESSION_REPLACED';
  if (reason === 'LOGOUT') return undefined;
  return 'AUTH_SESSION_REVOKED';
}

/** `company.*`, `deals.lostReasons`, `clients.*`, `vehicles.types` — ommaviy sozlamalar. */
function isPublicSettingKey(key: string): boolean {
  return (
    key.startsWith('company.') ||
    key.startsWith('clients.') ||
    key === 'deals.lostReasons' ||
    key === 'vehicles.types'
  );
}

/**
 * Qaysi sozlama keshi bekor qilinadi (F.6.2): ommaviy kalit → `settings.public`; qolgani
 * (`leads.*` va ro'yxatda yo'qlar) → butun `settings`. `me` bekor qilinmaydi.
 */
export function settingsKeysToInvalidate(keys: readonly string[]): Array<readonly string[]> {
  if (keys.some((k) => !isPublicSettingKey(k))) return [settingsKeys.all];
  return keys.length > 0 ? [settingsKeys.public] : [];
}

/** Core handlerlar + F0 ovoz xaritasi. Qaytgan funksiya hammasini o'chiradi (`connectSocket` bir marta chaqiradi). */
export function registerCoreHandlers(): () => void {
  const off = registerRealtimeHandlers({
    'session.revoked': ({ reason }) => {
      const code = revokeReasonToCode(reason);
      if (code) forceLogout(code);
      else forceLogout();
    },
    'settings.updated': ({ keys }, ctx) => {
      for (const key of settingsKeysToInvalidate(keys)) ctx.invalidate(key);
    },
  });
  const offSounds = registerSoundHandlers();
  return () => {
    off();
    offSounds();
  };
}
