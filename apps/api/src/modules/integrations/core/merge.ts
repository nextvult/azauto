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
    // `SmsDispatch_kind_client_day_key` (TG_NOT_FOUND_LINK, kuniga 1): ikkala kartada shu kuni
    // SMS bo'lsa, ikkinchisiniki ko'chirilmaydi (tarix o'zgarmaydi, birlashtirish P2002 bilan
    // yiqilmaydi).
    await tx.$executeRaw`
      UPDATE "SmsDispatch" s SET "clientId" = ${primaryId}::uuid
      WHERE s."clientId" = ${secondaryId}::uuid
        AND NOT (s.kind = 'TG_NOT_FOUND_LINK' AND s.status <> 'SKIPPED' AND EXISTS (
          SELECT 1 FROM "SmsDispatch" p
          WHERE p."clientId" = ${primaryId}::uuid AND p.kind = s.kind
            AND p."dayKey" = s."dayKey" AND p.status <> 'SKIPPED'))`;
    await tx.telegramHandoff.updateMany({ where, data });
    await tx.callEvaluation.updateMany({ where, data });
  });
}
