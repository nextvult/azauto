import { registerRealtimeHandlers } from '@/realtime/registry';
import { settingsPageKeys } from './keys';

/**
 * F.6.2 `settings.updated { keys }`: core qoidasi ommaviy kalitda faqat `settings.public` ni bekor
 * qiladi, `GET /settings` (sozlamalar sahifalari) keshi esa har qanday kalitda eskiradi.
 * Tahrirlanayotgan forma qayta yozilmaydi (`keepDirtyValues`, F.6.2.6). Ulanishi —
 * `realtime/handlers` da (asosiy sessiya).
 */
export function registerSettingsRealtimeHandlers(): () => void {
  return registerRealtimeHandlers({
    'settings.updated': (_payload, ctx) => ctx.invalidate(settingsPageKeys.all),
  });
}
