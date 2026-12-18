import type { FiringReason, SettingValue } from '@azauto/shared';
import { prisma, type Tx } from '../../../lib/prisma.js';
import { isWithin } from '../../../lib/time.js';
import { sendSystemMessage } from '../../conversations/send.service.js';
import { loseDeal } from '../../deals/deals.service.js';
import { getSetting } from '../../settings/settings.service.js';
import type { RuleContext, RuleDefinition } from '../engine/registry.js';
import { lockClientDeal } from '../engine/context.js';
import { clock } from '../engine/state.js';
import { exclusionOf, loadSubject, pauseUntil } from '../engine/subject.js';
import { base } from './_base.js';

/**
 * 6.6.4 `stale_lead_close` — eski lidlar (7 + 2 kun). CRON har soat, faqat `window` ichida.
 * A: 7 kun javobsiz murojaatga bitta yakuniy xabar (muallif `AI`, ko'pi bilan `batchSize`).
 * B: yakuniy xabardan keyin 2 kun jimlik → `loseDeal(NO_ANSWER, auto_9d)` (limitsiz).
 */

type P = SettingValue<'automation.staleLead'>;
const KEY = 'stale_lead_close';
const DAY = 86_400_000;
const PAGE = 500;

/** Qulf ichida qayta tekshiriladigan shartlar (A va B uchun umumiy). */
async function common(
  tx: Tx,
  clientId: string,
  dealId: string,
  now: Date,
): Promise<FiringReason | null> {
  const s = await loadSubject(clientId, tx);
  const excl = exclusionOf(s);
  if (excl) return excl;
  if (s!.client.segment !== 'RETAIL') return 'WHOLESALE';
  if (!s!.deal || s!.deal.id !== dealId || s!.deal.status !== 'OPEN') return 'DEAL_NOT_OPEN';
  if (await pauseUntil(s!, now, tx)) return 'PAUSED';
  return null;
}

/** A. Yakuniy xabar. */
async function sendFinals(ctx: RuleContext<P>): Promise<void> {
  const p = ctx.params;
  const now = ctx.now;
  const cutoff = new Date(now.getTime() - p.silentDays * DAY);
  const rows = await prisma.$queryRaw<
    Array<{ clientId: string; dealId: string; inboundId: string | null; cyrillic: boolean | null }>
  >`
    SELECT s."clientId", d.id AS "dealId", s."lastInboundMessageId" AS "inboundId",
      s."lastInboundCyrillic" AS cyrillic
    FROM "AutomationClientState" s
    JOIN "Deal" d ON d."clientId" = s."clientId" AND d.status = 'OPEN'
    JOIN "Client" c ON c.id = s."clientId"
    WHERE s.segment = 'RETAIL' AND s."lastMessageDirection" = 'OUT'
      AND s."lastMessageAt" < ${cutoff}
      AND s."lastInboundChannel"::text = ANY(${p.channels}::text[])
      AND (s."lastInboundKind" IS NULL OR s."lastInboundKind"::text <> 'COMMENT')
      AND c."deletedAt" IS NULL AND NOT c."isBlocked" AND NOT c."isHiddenNumberBucket"
      AND (c."pausedUntil" IS NULL OR c."pausedUntil" <= ${now})
      AND NOT EXISTS (SELECT 1 FROM "Task" t WHERE t."clientId" = s."clientId"
        AND t.status = 'OPEN' AND t.origin = 'MANUAL' AND t."dueAt" > ${now})
      AND NOT EXISTS (SELECT 1 FROM "RuleFiring" f WHERE f."ruleKey" = ${KEY}
        AND f."dedupeKey" IN (
          'final.' || d.id::text || '.' || COALESCE(s."lastInboundMessageId"::text, 'none'),
          'dry.final.' || d.id::text || '.' || COALESCE(s."lastInboundMessageId"::text, 'none')))
    ORDER BY s."lastMessageAt", s."clientId" LIMIT ${p.batchSize}`;
  ctx.count('scanned', rows.length);
  for (const r of rows) {
    const text = r.cyrillic ? p.finalMessage.ru : p.finalMessage.uz;
    await ctx.fire(
      {
        dedupeKey: `final.${r.dealId}.${r.inboundId ?? 'none'}`,
        action: 'MESSAGE',
        clientId: r.clientId,
        dealId: r.dealId,
        step: 1,
        data: { lang: r.cyrillic ? 'ru' : 'uz' },
        detail: 'final',
      },
      async (tx, firingId) => {
        const res = await sendSystemMessage(
          {
            clientId: r.clientId,
            authorType: 'AI',
            purpose: 'STALE_LEAD_FINAL',
            target: 'DEFAULT',
            allowedChannels: p.channels,
            windowSafetyHours: 23,
            text,
            idempotencyKey: firingId,
          },
          { tx },
        );
        if (res.status === 'QUEUED') return { messageId: res.message.id };
        // Meta oynasi yopiq: firing baribir `DONE` — B-qadam ishlaydi (6.6.4).
        if (res.reason === 'WINDOW_CLOSED') return { data: { notice: 'WINDOW_CLOSED' } };
        return { status: 'SKIPPED', reason: res.reason };
      },
      async (tx) => {
        const why = await common(tx, r.clientId, r.dealId, clock.now());
        if (why) return { skip: why };
        const st = await tx.automationClientState.findUnique({ where: { clientId: r.clientId } });
        if (
          !st ||
          st.lastMessageDirection !== 'OUT' ||
          !st.lastMessageAt ||
          st.lastMessageAt >= cutoff ||
          (st.lastInboundMessageId ?? null) !== r.inboundId
        ) {
          return { skip: 'STATE_CHANGED' };
        }
        return null;
      },
    );
  }
}

/** B. Yopish: yakuniy xabardan `closeAfterDays` o'tdi, mijoz yozmadi va gaplashilmadi. */
async function closeStale(ctx: RuleContext<P>): Promise<void> {
  const before = new Date(ctx.now.getTime() - ctx.params.closeAfterDays * DAY);
  let cursor = '';
  for (;;) {
    const rows = await prisma.$queryRaw<
      Array<{ id: string; clientId: string; dealId: string; firedAt: Date }>
    >`
      SELECT f.id, f."clientId", f."dealId", f."firedAt"
      FROM "RuleFiring" f
      JOIN "Deal" d ON d.id = f."dealId" AND d.status = 'OPEN'
      WHERE f."ruleKey" = ${KEY} AND f."dedupeKey" LIKE 'final.%'
        AND f.status IN ('DONE', 'FAILED') AND f."firedAt" < ${before}
        AND f.id::text > ${cursor}
        AND NOT EXISTS (SELECT 1 FROM "RuleFiring" x WHERE x."ruleKey" = ${KEY}
          AND x."dedupeKey" = 'close.' || f."dealId"::text || '.' || f.id::text)
      ORDER BY f.id LIMIT ${PAGE}`;
    ctx.count('scanned', rows.length);
    for (const r of rows) {
      await ctx.fire(
        {
          dedupeKey: `close.${r.dealId}.${r.id}`,
          action: 'CLOSE',
          clientId: r.clientId,
          dealId: r.dealId,
          step: 2,
          data: { finalFiringId: r.id },
          detail: 'close',
        },
        async (tx) => {
          await loseDeal(
            r.dealId,
            { reasonCode: 'NO_ANSWER', commentCode: 'auto_9d' },
            { type: 'SYSTEM', ruleKey: KEY, reasonCode: 'stale.close' },
            { tx },
          );
          return { dealId: r.dealId };
        },
        async (tx) => {
          // Yopishdan oldin qator qulfi: xodim shu orada murojaatni o'zgartirsa guard ko'radi.
          await lockClientDeal(tx, r.clientId, r.dealId);
          const why = await common(tx, r.clientId, r.dealId, clock.now());
          if (why === 'PAUSED') return { retryAt: clock.now() };
          if (why) return { skip: why };
          const st = await tx.automationClientState.findUnique({
            where: { clientId: r.clientId },
            select: { lastInboundAt: true, lastCallTalkAt: true },
          });
          if (
            (st?.lastInboundAt && st.lastInboundAt >= r.firedAt) ||
            (st?.lastCallTalkAt && st.lastCallTalkAt >= r.firedAt)
          ) {
            return { skip: 'REPLIED' };
          }
          return null;
        },
      );
    }
    if (rows.length < PAGE) break;
    cursor = rows[rows.length - 1]!.id;
  }
}

export const rule: RuleDefinition<P> = {
  ...base('stale_lead_close'),
  loadParams: () => getSetting('automation.staleLead'),
  schedule: { cron: '0 * * * *' },
  async run(ctx) {
    if (!isWithin(ctx.params.window, ctx.now, ctx.tz)) return;
    await sendFinals(ctx);
    await closeStale(ctx);
  },
};
