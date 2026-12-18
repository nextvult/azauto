import { integrationsMode } from '../../../config/env.js';
import { registerHealthCheck } from '../../../lib/registries.js';
import { registerChannelAdapter } from '../../conversations/channels.js';
import {
  registerDisconnector,
  registerInboxHandler,
  registerSimulator,
  registerVerifier,
} from '../core/registry.js';
import { telegramBusinessAdapter } from './business.js';
import { disconnectTelegramBot, telegramBotHealth, verifyTelegramBot } from './connect.js';
import { registerTgNotFoundListener } from './handoff.js';
import { handleTelegramInbox, simulateBusinessInbound, TG_INBOX_PROVIDER } from './inbox.js';
import { registerTelegramNotifier } from './notifier.js';

/**
 * Telegram (9.4 Business, 9.14 xodimlar boti, 9.4.5 handoff). MTProto (9.5) — yo'q (GramJS
 * o'rnatilmagan). Routerlar `app.ts` da ulangan:
 * - `telegramHooksRouter` → `/api/hooks/telegram` (xom tana, `req.rawBody`);
 * - `telegramAdminRouter` → `/api/v1/integrations` (`/telegram-bot`);
 * - `telegramStaffRouter` → `/api/v1/telegram` (`/link-tokens`, `/link`, `/links`);
 * - `clientTelegramRouter` → `/api/v1/clients` (`/:id/telegram-handoff`, `/:id/telegram-link-sms-draft`);
 * - `userTelegramRouter` → `/api/v1/users` (`/:id/telegram-link`).
 */
export {
  clientTelegramRouter,
  telegramAdminRouter,
  telegramHooksRouter,
  telegramStaffRouter,
  userTelegramRouter,
} from './routes.js';
export { registerBotAction, registerCoachBotProvider, resolveBotActor } from './staff.js';
export { createHandoff } from './handoff.js';

/** Adapter, tashqi bildirishnoma transporti, tinglovchilar, holat tekshiruvi, simulyator. */
export function registerTelegram(): void {
  registerInboxHandler(TG_INBOX_PROVIDER, handleTelegramInbox);
  registerVerifier('TELEGRAM_BOT', verifyTelegramBot);
  registerDisconnector('TELEGRAM_BOT', disconnectTelegramBot);
  registerSimulator('inbound-message:TELEGRAM_BUSINESS', (body) => simulateBusinessInbound(body));
  registerHealthCheck({
    key: 'channels.telegramBot',
    group: 'channels',
    external: true,
    ignorable: false,
    run: ({ now }) => telegramBotHealth(now),
  });
  registerTgNotFoundListener();
  // 9.2.7: `off`da adapter va transport ro'yxatdan o'tmaydi.
  if (integrationsMode() === 'off') return;
  registerChannelAdapter(telegramBusinessAdapter);
  registerTelegramNotifier();
}
