import { Router } from 'express';

/**
 * SMS (Eskiz, 9.9). Fork B to'ldiradi.
 * - `smsHooksRouter` → `/api/hooks/eskiz` (`/:id/:secret`);
 * - `smsAdminRouter` → `/api/v1/integrations` (`/sms`, `/sms/status`, `/sms/stats`, `/sms/test`).
 */
export const smsHooksRouter = Router();
export const smsAdminRouter = Router();

/** SMS kanal adapteri, `registerSmsService`, holat tekshiruvi. */
export function registerSms(): void {}
