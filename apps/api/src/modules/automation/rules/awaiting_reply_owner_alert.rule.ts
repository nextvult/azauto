import type { SettingValue } from '@azauto/shared';
import { localDate } from '../../../lib/time.js';
import { getSetting } from '../../settings/settings.service.js';
import { isWorkTime, nextWorkOpen, tg } from '../engine/common.js';
import { listen, type RuleDefinition } from '../engine/registry.js';
import { exclusionOf, loadSubject } from '../engine/subject.js';
import { episodeStart, isActiveDeal, minutesSince, stillAwaiting } from './_awaiting.js';
import { base } from './_base.js';

/**
 * 6.6.6 `awaiting_reply_owner_alert`: kutish `ownerAlertAfterMinutes` (15) dan oshsa mas'ulga
 * Telegram. DELAYED; ish vaqti bo'lmasa ish boshlanishiga suriladi; `ownerAlertMaxAgeHours`
 * (24) dan eski kutishga yuborilmaydi. Dedupe `{clientId}.{mahalliySana}` — kuniga bir marta.
 *
 * «Javob berildi», «eskirgan» kabi rad sabablari firing sifatida yozilmaydi: dedupe kalit kun
 * bo'yicha, yozilsa shu kungi keyingi kutish uchun xabarni to'sib qo'yardi (6.4.5).
 */

type P = SettingValue<'automation.awaitingReply'>;
const KEY = 'awaiting_reply_owner_alert';

export const rule: RuleDefinition<P> = {
  ...base(KEY),
  loadParams: () => getSetting('automation.awaitingReply'),
  listens: [
    listen<'message.received', P>('message.received', async (e, ctx) => {
      if (e.segment !== 'RETAIL') return;
      const since = await episodeStart(e.clientId, e.messageId);
      if (!since) return;
      await ctx.schedule(
        `${e.clientId}.${e.messageId}`,
        new Date(since.getTime() + ctx.params.ownerAlertAfterMinutes * 60_000),
        { clientId: e.clientId, messageId: e.messageId },
      );
    }),
  ],
  async onJob(job, ctx) {
    const clientId = String(job.data.clientId);
    const messageId = String(job.data.messageId);
    const now = ctx.now;
    if (!(await isWorkTime(now, ctx.tz))) return { rescheduleAt: await nextWorkOpen(now, ctx.tz) };
    const s = await loadSubject(clientId);
    if (!s || exclusionOf(s) || s.client.segment !== 'RETAIL') return;
    const st = s.state;
    if (!st || st.awaitingMessageId !== messageId || !st.awaitingSince) {
      ctx.countSkip('REPLIED');
      return;
    }
    if (st.awaitingSince.getTime() < now.getTime() - ctx.params.ownerAlertMaxAgeHours * 3600_000) {
      ctx.countSkip('EXPIRED');
      return;
    }
    const ownerId = s.client.ownerId;
    if (!ownerId || !isActiveDeal(s.deal?.status)) return;
    await ctx.fire(
      {
        dedupeKey: `${clientId}.${localDate(now, ctx.tz)}`,
        action: 'NOTIFY',
        clientId,
        dealId: s.deal.id,
        recipientIds: [ownerId],
        data: { messageId, awaitingSince: st.awaitingSince.toISOString() },
      },
      async (tx, firingId) => {
        await tg(
          [ownerId],
          {
            code: 'automation.awaiting_reply_owner',
            params: {
              clientId,
              clientName: s.client.name,
              minutes: minutesSince(st.awaitingSince!, now),
              channel: st.lastInboundChannel,
              preview: st.lastInboundPreview,
            },
          },
          { tx, dedupeKey: `${KEY}.${firingId}` },
        );
        return { recipientIds: [ownerId] };
      },
      async (tx) => ((await stillAwaiting(clientId, messageId, tx)) ? null : { retryAt: now }),
    );
    return;
  },
};
