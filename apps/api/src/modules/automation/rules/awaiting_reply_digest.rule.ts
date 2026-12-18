import type { Segment, SettingValue } from '@azauto/shared';
import { Prisma, prisma } from '../../../lib/prisma.js';
import { notifyUserExternal } from '../../notifications/external.js';
import { getSetting } from '../../settings/settings.service.js';
import { isWorkTime } from '../engine/common.js';
import type { RuleDefinition } from '../engine/registry.js';
import { minutesSince, recipientsFor, stillAwaiting } from './_awaiting.js';
import { base } from './_base.js';

/**
 * 6.6.7 `awaiting_reply_digest`: 30 daqiqadan beri javob kutayotgan mijozlar jamlanmasi.
 * SWEEP har 2 daq, faqat ish vaqtida, ikkala segment. Har kutish (`awaitingMessageId`) uchun
 * bir marta (`{clientId}.{awaitingMessageId}`), har qabul qiluvchiga bitta xabar.
 */

type P = SettingValue<'automation.awaitingReply'>;
const KEY = 'awaiting_reply_digest';
const PAGE = 500;

interface Candidate {
  clientId: string;
  messageId: string;
  since: Date;
  name: string;
  segment: Segment;
  ownerId: string | null;
  channel: string | null;
  dealId: string;
}

export const rule: RuleDefinition<P> = {
  ...base(KEY),
  loadParams: () => getSetting('automation.awaitingReply'),
  schedule: { every: 2 * 60_000 },
  async run(ctx) {
    const now = ctx.now;
    if (!(await isWorkTime(now, ctx.tz))) return;
    const p = ctx.params;
    const from = new Date(now.getTime() - p.digestMaxAgeHours * 3600_000);
    const to = new Date(now.getTime() - p.digestAfterMinutes * 60_000);
    const cands: Candidate[] = [];
    let cursor: Date | null = null;
    for (;;) {
      // Indeks `(segment, awaitingSince)`; faol (OPEN/UNSORTED) murojaat, istisnolar 6.5.1.
      const rows: Candidate[] = await prisma.$queryRaw`
        SELECT s."clientId", s."awaitingMessageId" AS "messageId", s."awaitingSince" AS since,
          c.name, c.segment::text AS segment, u.id AS "ownerId",
          s."lastInboundChannel"::text AS channel, d.id AS "dealId"
        FROM "AutomationClientState" s
        JOIN "Client" c ON c.id = s."clientId"
        JOIN "Deal" d ON d."clientId" = s."clientId" AND d.status IN ('OPEN', 'UNSORTED')
        LEFT JOIN "User" u ON u.id = c."ownerId" AND u."isActive" AND u."deletedAt" IS NULL
        WHERE s.segment IN ('RETAIL', 'WHOLESALE')
          AND s."awaitingSince" >= ${from} AND s."awaitingSince" <= ${to}
          AND s."awaitingMessageId" IS NOT NULL
          ${cursor ? Prisma.sql`AND s."awaitingSince" > ${cursor}` : Prisma.empty}
          AND c."deletedAt" IS NULL AND NOT c."isBlocked" AND NOT c."isHiddenNumberBucket"
          AND NOT EXISTS (SELECT 1 FROM "RuleFiring" f WHERE f."ruleKey" = ${KEY}
            AND f."dedupeKey" = s."clientId"::text || '.' || s."awaitingMessageId"::text)
        ORDER BY s."awaitingSince" LIMIT ${PAGE}`;
      cands.push(...rows);
      if (rows.length < PAGE) break;
      cursor = rows[rows.length - 1]!.since;
    }
    ctx.count('scanned', cands.length);
    const byUser = new Map<
      string,
      Array<{ clientId: string; name: string; waitingMinutes: number; channel: string | null }>
    >();
    for (const c of cands) {
      const recipients = await recipientsFor(
        { ownerId: c.ownerId, segment: c.segment },
        now,
        p.digestMaxRecipients,
      );
      if (!recipients.length) {
        ctx.countSkip('NO_RECIPIENTS');
        continue;
      }
      const out = await ctx.fire(
        {
          dedupeKey: `${c.clientId}.${c.messageId}`,
          action: 'NOTIFY',
          clientId: c.clientId,
          dealId: c.dealId,
          recipientIds: recipients,
          data: { awaitingSince: c.since.toISOString() },
        },
        () => Promise.resolve({ recipientIds: recipients }),
        async (tx) =>
          (await stillAwaiting(c.clientId, c.messageId, tx)) ? null : { skip: 'REPLIED' },
      );
      if (out.status !== 'DONE') continue;
      for (const u of recipients) {
        const list = byUser.get(u) ?? [];
        list.push({
          clientId: c.clientId,
          name: c.name,
          waitingMinutes: minutesSince(c.since, now),
          channel: c.channel,
        });
        byUser.set(u, list);
      }
    }
    // Har qabul qiluvchiga bitta xabar: eng uzoq kutganlar birinchi, `digestMaxItems` qator.
    for (const [userId, items] of byUser) {
      await notifyUserExternal(
        userId,
        {
          code: 'automation.awaiting_reply_digest',
          params: {
            items: items.slice(0, p.digestMaxItems),
            more: Math.max(0, items.length - p.digestMaxItems),
          },
        },
        { dedupeKey: `${KEY}.${ctx.runId ?? now.getTime()}.${userId}` },
      ).catch(() => undefined);
    }
  },
};
