import { Router } from 'express';
import { getSetting } from '../../settings/settings.service.js';
import { registerHealthCheck } from '../../../lib/registries.js';
import { isWithin } from '../../../lib/time.js';
import { getCompanyTimezone } from '../../settings/settings.service.js';
import { authenticate } from '../../../middleware/auth.js';
import { registerDeviceListeners, devicesAdminRouter, devicesHealth } from './devices.js';
import { callsRouter, clientTelephonyRouter, dialRouter } from './dial.js';
import { pbxAdminRouter, pbxAgentHealth, registerPbxJobs } from './pbx.js';
import { apkRouter, apkAdminRouter } from './apk.js';
import { registerStt, sttAdminRouter } from '../stt/index.js';

/**
 * Telefoniya (9.10): `processCompletedCall`, PBX agent, Android SIM ilova, CRM'dan qo'ng'iroq,
 * jurnal.
 * - `pbxHooksRouter` → `/api/hooks/pbx` (`/:id/*`; `PUT …/recordings/*` xom tanasiz — oqim);
 * - `deviceRouter` → `/api/device/v1` (JSON parser o'zida);
 * - `telephonyRouter` → `/api/v1/telephony`; `callsRouter` → `/api/v1/calls`;
 * - `clientTelephonyRouter` → `/api/v1/clients` (`/:id/call-result`);
 * - `telephonyAdminRouter` → `/api/v1/integrations` (`/pbx`, `/apps/:app/apk`).
 */
export { pbxHooksRouter } from './pbx.js';
export { deviceRouter } from './devices.js';
export { callsRouter, clientTelephonyRouter };
export { processCompletedCall } from './calls.service.js';

export const telephonyRouter = Router();
telephonyRouter.use(authenticate);
telephonyRouter.use(dialRouter);
telephonyRouter.use(devicesAdminRouter);
telephonyRouter.use(apkRouter);

export const telephonyAdminRouter = Router();
telephonyAdminRouter.use(pbxAdminRouter);
telephonyAdminRouter.use(apkAdminRouter);
telephonyAdminRouter.use(sttAdminRouter);

let registered = false;
export function registerTelephony(): void {
  if (registered) return;
  registered = true;
  registerPbxJobs();
  registerStt();
  registerDeviceListeners();
  registerHealthCheck({
    key: 'telephony.pbxAgent',
    group: 'phone',
    external: false,
    ignorable: true,
    run: ({ now }) => pbxAgentHealth(now),
  });
  registerHealthCheck({
    key: 'telephony.devices',
    group: 'phone',
    external: false,
    ignorable: true,
    async run({ now }) {
      const hours = await getSetting('telephony.deviceMonitorHours');
      if (!isWithin(hours, now, await getCompanyTimezone())) return [];
      return devicesHealth(now, await getSetting('telephony.deviceOfflineMinutes'));
    },
  });
}
