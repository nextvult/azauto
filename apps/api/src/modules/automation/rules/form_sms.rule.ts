import type { FiringReason, SettingValue } from '@azauto/shared';
import { sms } from '../../../lib/sms.js';
import { isWithin } from '../../../lib/time.js';
import { saveSystemMessage } from '../../conversations/system.service.js';
import { getSetting } from '../../settings/settings.service.js';
import { listen, type RuleDefinition } from '../engine/registry.js';
import { exclusionOf, loadSubject } from '../engine/subject.js';
import { base } from './_base.js';
import { pickMobile, smsResult } from './_sms.js';

/**
 * 6.6.10 `form_sms`: forma arizasiga avtomatik SMS. «Qachon yuborish» shartlari shu yerda,
 * pul himoyasi limitlari (bir murojaatga bitta, telefonga 24 soat, kunlik) 9-modul
 * `sms.sendAutomated` ichida. Dedupe `deal.{dealId}`.
 */

type P = SettingValue<'automation.formSms'>;
const KEY = 'form_sms';

export const rule: RuleDefinition<P> = {
  ...base(KEY),
  loadParams: () => getSetting('automation.formSms'),
  listens: [
    listen<'form.submitted', P>('form.submitted', async (e, ctx) => {
      if (!e.dealId) return; // murojaatsiz ariza — «bir murojaatga bitta» qoidasi qo'llanmaydi
      const dealId = e.dealId;
      const submittedAt = new Date(e.submittedAt);
      const spec = {
        dedupeKey: `deal.${dealId}`,
        action: 'SMS' as const,
        clientId: e.clientId,
        dealId,
        data: { submissionId: e.submissionId, submittedAt: e.submittedAt },
      };
      const s = await loadSubject(e.clientId);
      const ex = exclusionOf(s);
      let reason: FiringReason | null = null;
      let phone: string | null = null;
      if (!ctx.rule.enabledAt || submittedAt < ctx.rule.enabledAt) reason = 'BEFORE_ENABLED';
      else if (ex) reason = ex;
      else if (s!.client.segment === 'WHOLESALE') reason = 'WHOLESALE';
      else if (e.leadSourceType === 'MOBILE_APP') reason = 'MOBILE_APP';
      else if (ctx.now.getTime() - submittedAt.getTime() > ctx.params.staleMinutes * 60_000) {
        reason = 'STALE_SUBMISSION';
      } else {
        const m = pickMobile(s!.phones);
        if ('skip' in m) reason = m.skip;
        else phone = m.phone;
      }
      if (reason) {
        await ctx.skip(spec, reason);
        return;
      }
      const night = isWithin(
        (await getSetting('automation.nightAutoReply')).window,
        submittedAt,
        ctx.tz,
      );
      const templates = await getSetting('sms.templates');
      const text = (night ? templates.formNight : templates.formDay).trim();
      if (!text) {
        await ctx.skip({ ...spec, data: { ...spec.data, night } }, 'NO_TEMPLATE');
        return;
      }
      await ctx.fire({ ...spec, data: { ...spec.data, night } }, async (tx, firingId) => {
        const r = await sms.sendAutomated(
          'FORM_LEAD',
          {
            refId: dealId,
            clientId: e.clientId,
            phone: phone!,
            text,
            purpose: 'FORM_SMS',
            authorType: 'AUTO',
          },
          { tx },
        );
        if (r.status === 'SKIPPED' && r.reason === 'DAILY_LIMIT') {
          // 6.6.10, S.10 10-qaror: limit tugaganda chatga ichki izohni 6-modul yozadi. `EVENT`
          // (ichki, `code` bo'yicha chiziladi): `NOTE` matnsiz bo'sh qolardi, matn esa kodga yozilmaydi.
          await saveSystemMessage(
            {
              clientId: e.clientId,
              dealId,
              type: 'EVENT',
              code: 'automation.form_sms_limit',
              authorType: 'SYSTEM',
              idempotencyKey: `form_sms_limit.${firingId}`,
            },
            { tx },
          );
        }
        return smsResult(r);
      });
    }),
  ],
};
