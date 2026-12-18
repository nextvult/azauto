import { SEGMENTS, type Segment, type SettingValue } from '@azauto/shared';
import { getSetting } from '../../settings/settings.service.js';
import { upsertAutoTask } from '../../tasks/auto.service.js';
import { tg } from '../engine/common.js';
import { getState } from '../engine/projection.js';
import { listen, type RuleDefinition } from '../engine/registry.js';
import { exclusionOf, loadSubject } from '../engine/subject.js';
import { recipientsFor, taskSkipReason } from './_awaiting.js';
import { base } from './_base.js';

/**
 * 6.6.11 `missed_call`: javobsiz kiruvchi qo'ng'iroq → mijozga `CALL_MISSED` vazifasi (3-modul
 * birlashtiradi) va har qo'ng'iroq uchun alohida Telegram. EVENT `call.missed` (9-modul):
 * hodisa tinglovchisi BullMQ'da qayta uriniladi, dedupe `{callId}` — takror ishlov bermaydi.
 */

type P = SettingValue<'automation.missedCall'>;
const KEY = 'missed_call';

/**
 * `line` ning segmenti. 9-modul `Call.line`ni `PBX` sozlamasidagi `lines[].segment` bilan
 * bog'laydi; bu yerda faqat aniq segment qiymati tushunarli, qolgani — noma'lum (rad yo'q).
 */
function lineSegment(line: string | null): Segment | null {
  return line && (SEGMENTS as readonly string[]).includes(line) ? (line as Segment) : null;
}

export const rule: RuleDefinition<P> = {
  ...base(KEY),
  loadParams: () => getSetting('automation.missedCall'),
  listens: [
    listen<'call.missed', P>('call.missed', async (e, ctx) => {
      const at = new Date(e.at);
      const spec = { dedupeKey: e.callId, action: 'TASK' as const, clientId: e.clientId };
      const s = await loadSubject(e.clientId);
      const ex = exclusionOf(s);
      if (ex || !s) {
        await ctx.skip(spec, ex ?? 'CLIENT_DELETED');
        return;
      }
      const ls = lineSegment(e.line);
      if (ls && ls !== s.client.segment) {
        await ctx.skip(spec, 'OTHER_SEGMENT_LINE');
        return;
      }
      const talked = (st: { lastCallTalkAt: Date | null } | null) =>
        !!st?.lastCallTalkAt && st.lastCallTalkAt.getTime() >= at.getTime();
      if (talked(s.state)) {
        await ctx.skip(spec, 'CALLED_BACK');
        return;
      }
      const recipients = await recipientsFor(s.client, ctx.now, ctx.params.maxRecipients, {
        onShiftFirst: false,
      });
      await ctx.fire(
        {
          ...spec,
          dealId: s.deal?.id ?? null,
          recipientIds: recipients,
          data: { phone: e.phone, at: e.at, line: e.line },
          detail: 'task.auto.missed_call',
        },
        async (tx, firingId) => {
          const r = await upsertAutoTask(
            {
              clientId: e.clientId,
              kind: 'CALL_MISSED',
              dueAt: ctx.now,
              line: { code: 'task.auto.missed_call', params: { phone: e.phone, at: e.at } },
              actorType: 'SYSTEM',
              dedupeKey: e.callId,
              source: { ruleKey: KEY, firingId },
            },
            { tx },
          );
          if (!r.task || r.action === 'SKIPPED') {
            if (r.skipReason !== 'DEDUP')
              return { status: 'SKIPPED', reason: taskSkipReason(r.skipReason) };
          }
          if (recipients.length) {
            await tg(
              recipients,
              {
                code: 'automation.missed_call',
                params: {
                  clientId: e.clientId,
                  clientName: s.client.name,
                  phone: e.phone,
                  at: e.at,
                },
              },
              { tx, dedupeKey: `${KEY}.${e.callId}` },
            );
          }
          return { taskId: r.task?.id ?? null, recipientIds: recipients };
        },
        async (tx) => (talked(await getState(e.clientId, tx)) ? { skip: 'CALLED_BACK' } : null),
      );
    }),
  ],
};
