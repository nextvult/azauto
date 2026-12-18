import type { FiringReason } from '@azauto/shared';
import { prisma } from '../../../lib/prisma.js';
import { sms } from '../../../lib/sms.js';
import { formatUzs } from '../../sales/money.js';
import { getSetting } from '../../settings/settings.service.js';
import { listen, type RuleDefinition } from '../engine/registry.js';
import { exclusionOf, loadSubject } from '../engine/subject.js';
import { base } from './_base.js';
import { fillVars, pickMobile, smsResult } from './_sms.js';

/**
 * 6.6.19 `order_delivered_sms`: «buyurtma berildi» avtomatik SMS. Qaror 6-modulda, transport va
 * pul himoyasi 9-modulda. Faqat `isTest = false`. Dedupe `order.{orderId}`.
 */

const KEY = 'order_delivered_sms';

export const rule: RuleDefinition = {
  ...base(KEY),
  listens: [
    listen('order.delivered', async (e, ctx) => {
      if (e.isTest) return;
      const spec = {
        dedupeKey: `order.${e.orderId}`,
        action: 'SMS' as const,
        clientId: e.clientId,
        data: { orderId: e.orderId },
      };
      const s = await loadSubject(e.clientId);
      const ex = exclusionOf(s);
      let reason: FiringReason | null = null;
      let phone: string | null = null;
      if (!ctx.rule.enabledAt || new Date(e.createdAt) < ctx.rule.enabledAt) {
        reason = 'BEFORE_ENABLED';
      } else if (ex) reason = ex;
      else {
        const m = pickMobile(s!.phones);
        if ('skip' in m) reason = m.skip;
        else phone = m.phone;
      }
      if (reason) {
        await ctx.skip(spec, reason);
        return;
      }
      const template = (await getSetting('sms.templates')).orderDelivered.trim();
      if (!template) {
        await ctx.skip(spec, 'NO_TEMPLATE');
        return;
      }
      const order = await prisma.order.findUnique({
        where: { id: e.orderId },
        select: { number: true },
      });
      const text = fillVars(template, {
        ism: s!.client.name,
        buyurtma: String(order?.number ?? ''),
        summa: formatUzs(e.totalUzs),
      });
      await ctx.fire(spec, async (tx) =>
        smsResult(
          await sms.sendAutomated(
            'ORDER_DELIVERED',
            {
              refId: e.orderId,
              clientId: e.clientId,
              phone: phone!,
              text,
              // 6.6.19 va `MESSAGE_PURPOSES` (shared) bo'yicha; S.10 16-banddagi `ORDER_SMS` ro'yxatda yo'q.
              purpose: 'ORDER_DELIVERED',
              authorType: 'AUTO',
            },
            { tx },
          ),
        ),
      );
    }),
  ],
};
