import { Router } from 'express';

/**
 * Payme va Click (9.17). Fork B to'ldiradi.
 * - `paymeHooksRouter` → `/api/hooks/payme` (`/:id`);
 * - `clickHooksRouter` → `/api/hooks/click` (`/:id/prepare`, `/:id/complete`);
 * - `paymentsAdminRouter` → `/api/v1/integrations` (`/payme`, `/click`, `/payments/recent`,
 *   `/click/payments/:clickTransId/reversal`).
 */
export const paymeHooksRouter = Router();
export const clickHooksRouter = Router();
export const paymentsAdminRouter = Router();

/** `registerPaymentProvider` (Payme, Click), davriy ishlar. */
export function registerPayments(): void {}
