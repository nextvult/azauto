import { Router } from 'express';

/**
 * Telegram (9.4 Business, 9.14 xodimlar boti, 9.4.5 handoff; 9.5 MTProto). Fork A to'ldiradi.
 * Routerlar `app.ts` da ulangan:
 * - `telegramHooksRouter` → `/api/hooks/telegram` (xom tana, `req.rawBody`);
 * - `telegramAdminRouter` → `/api/v1/integrations` (`/telegram-bot`, `/telegram-api-app`, …);
 * - `telegramStaffRouter` → `/api/v1/telegram` (`/link-tokens`, `/link`, `/links`);
 * - `clientTelegramRouter` → `/api/v1/clients` (`/:id/telegram-handoff`, `/:id/telegram-link-sms-draft`);
 * - `userTelegramRouter` → `/api/v1/users` (`/:id/telegram-link`).
 */
export const telegramHooksRouter = Router();
export const telegramAdminRouter = Router();
export const telegramStaffRouter = Router();
export const clientTelegramRouter = Router();
export const userTelegramRouter = Router();

/** Adapterlar, tashqi bildirishnoma transporti, tinglovchilar, holat tekshiruvlari. */
export function registerTelegram(): void {}
