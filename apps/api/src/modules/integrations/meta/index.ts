import { Router } from 'express';

/**
 * Meta: Instagram, Messenger, WhatsApp, Lead Ads, ruxsatlar, reklama akkauntlari, CAPI
 * (9.6–9.8, 9.15, 9.16, 9.20). Fork C to'ldiradi.
 * - `metaHooksRouter` → `/api/hooks/meta` (`GET|POST /:id`);
 * - `metaAdminRouter` → `/api/v1/integrations` (`/meta/*`, `/whatsapp*`).
 */
export const metaHooksRouter = Router();
export const metaAdminRouter = Router();

export function registerMeta(): void {}
