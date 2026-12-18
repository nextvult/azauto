import { Router } from 'express';

/**
 * AI provayder (Claude, 9.12) va `registerMessageAssistant`, `registerOrderListParser`,
 * chek o'qish (9.12.7). Fork C to'ldiradi.
 * - `aiAdminRouter` → `/api/v1/integrations` (`/ai`, `/ai/status`, `/ai/test`).
 */
export const aiAdminRouter = Router();

export function registerAi(): void {}
