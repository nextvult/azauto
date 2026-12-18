import { Router } from 'express';

/**
 * 1C (9.18, o'chiq holatda yetkaziladi). Fork C to'ldiradi.
 * - `onecAdminRouter` → `/api/v1/integrations` (`/onec/status`, `/onec/sync`).
 */
export const onecAdminRouter = Router();

export function registerOnec(): void {}
