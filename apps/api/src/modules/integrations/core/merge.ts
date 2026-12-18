import { registerClientMergeHook } from '../../clients/merge.service.js';

/**
 * Birlashtirish (9.24.2, S.2.3): `Call`, `Transcript`, `MetaLead`, `SmsDispatch`,
 * `TelegramHandoff` ikkinchi kartadan asosiyga ko'chadi (birlashtirish tranzaksiyasida).
 */
export function registerIntegrationsMergeHook(): void {
  registerClientMergeHook('9.merge', async ({ tx, primaryId, secondaryId }) => {
    const where = { clientId: secondaryId };
    const data = { clientId: primaryId };
    await tx.call.updateMany({ where, data });
    await tx.transcript.updateMany({ where, data });
    await tx.metaLead.updateMany({ where, data });
    await tx.smsDispatch.updateMany({ where, data });
    await tx.telegramHandoff.updateMany({ where, data });
    await tx.callEvaluation.updateMany({ where, data });
  });
}
