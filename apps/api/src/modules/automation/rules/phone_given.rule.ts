import type { SettingValue } from '@azauto/shared';
import { getSetting } from '../../settings/settings.service.js';
import { upsertAutoTask } from '../../tasks/auto.service.js';
import { isWorkTime, nextDayDue, tg } from '../engine/common.js';
import { getState } from '../engine/projection.js';
import { listen, type RuleDefinition } from '../engine/registry.js';
import { exclusionOf, loadSubject } from '../engine/subject.js';
import { hasOpenAutoKind, taskSkipReason } from './_awaiting.js';
import { base } from './_base.js';

/**
 * 6.6.12 `phone_given`: AI suhbatdan raqam ajratdi (`client.phone_added`, `AI_EXTRACT`) →
 * «Mijoz raqamini berdi — qo'ng'iroq qiling» vazifasi. Oxirgi `noTalkDays` (7) kunda
 * gaplashilgan bo'lsa yoki ochiq `PHONE_GIVEN` vazifasi bo'lsa qo'yilmaydi.
 * Dedupe `{clientId}.{e164}`.
 */

type P = SettingValue<'automation.phoneGiven'>;
const KEY = 'phone_given';

export const rule: RuleDefinition<P> = {
  ...base(KEY),
  loadParams: () => getSetting('automation.phoneGiven'),
  listens: [
    listen<'client.phone_added', P>('client.phone_added', async (e, ctx) => {
      if (e.source !== 'AI_EXTRACT') return;
      const now = ctx.now;
      const spec = {
        dedupeKey: `${e.clientId}.${e.e164}`,
        action: 'TASK' as const,
        clientId: e.clientId,
      };
      const s = await loadSubject(e.clientId);
      const ex = exclusionOf(s);
      if (ex || !s) {
        await ctx.skip(spec, ex ?? 'CLIENT_DELETED');
        return;
      }
      const since = now.getTime() - ctx.params.noTalkDays * 86_400_000;
      const talkedRecently = (t: Date | null | undefined) => !!t && t.getTime() >= since;
      if (talkedRecently(s.state?.lastCallTalkAt)) {
        await ctx.skip(spec, 'CALLED_BACK');
        return;
      }
      if (await hasOpenAutoKind(e.clientId, 'PHONE_GIVEN')) {
        await ctx.skip(spec, 'HAS_OPEN_TASK');
        return;
      }
      const work = await isWorkTime(now, ctx.tz);
      const dueAt = work
        ? new Date(now.getTime() + ctx.params.dueMinutes * 60_000)
        : await nextDayDue(now, ctx.tz);
      await ctx.fire(
        {
          ...spec,
          dealId: s.deal?.id ?? null,
          data: { e164: e.e164, dueAt: dueAt.toISOString() },
          detail: 'task.auto.phone_given',
        },
        async (tx, firingId) => {
          const r = await upsertAutoTask(
            {
              clientId: e.clientId,
              kind: 'PHONE_GIVEN',
              dueAt,
              line: { code: 'task.auto.phone_given', params: { phone: e.e164 } },
              actorType: 'AI',
              source: { ruleKey: KEY, firingId },
            },
            { tx },
          );
          if (!r.task || r.action === 'SKIPPED') {
            return { status: 'SKIPPED', reason: taskSkipReason(r.skipReason) };
          }
          // Ish vaqtida mas'ulga (mas'ulsiz bo'lsa vazifa egasiga) Telegram.
          const to = s.client.ownerId ?? r.task.ownerId;
          if (work) {
            await tg(
              [to],
              {
                code: 'automation.phone_given',
                params: { clientId: e.clientId, clientName: s.client.name, phone: e.e164 },
              },
              { tx, dedupeKey: `${KEY}.${firingId}` },
            );
          }
          return { taskId: r.task.id, recipientIds: work ? [to] : [] };
        },
        async (tx) => {
          if (talkedRecently((await getState(e.clientId, tx))?.lastCallTalkAt)) {
            return { skip: 'CALLED_BACK' };
          }
          if (await hasOpenAutoKind(e.clientId, 'PHONE_GIVEN', tx))
            return { skip: 'HAS_OPEN_TASK' };
          return null;
        },
      );
    }),
  ],
};
