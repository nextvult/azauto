import { Router } from 'express';

/**
 * Telefoniya (9.10): `processCompletedCall`, PBX agent, Android SIM ilova, CRM'dan qo'ng'iroq,
 * jurnal; STT (9.11). Fork C to'ldiradi.
 * - `pbxHooksRouter` → `/api/hooks/pbx` (`/:id/*`; `PUT …/recordings/*` xom tanasiz — oqim);
 * - `deviceRouter` → `/api/device/v1` (JSON parser yo'q: o'zi qo'yadi);
 * - `telephonyRouter` → `/api/v1/telephony`; `callsRouter` → `/api/v1/calls`;
 * - `clientTelephonyRouter` → `/api/v1/clients` (`/:id/call-result`);
 * - `telephonyAdminRouter` → `/api/v1/integrations` (`/pbx`, `/stt/balance`, `/apps/:app/apk`).
 */
export const pbxHooksRouter = Router();
export const deviceRouter = Router();
export const telephonyRouter = Router();
export const callsRouter = Router();
export const clientTelephonyRouter = Router();
export const telephonyAdminRouter = Router();

export function registerTelephony(): void {}
