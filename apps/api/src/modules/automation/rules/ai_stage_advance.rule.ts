import { containsPrice, type SettingValue, type StageRole } from '@azauto/shared';
import { prisma } from '../../../lib/prisma.js';
import { getConversationContext } from '../../conversations/state.service.js';
import { changeDealStage } from '../../deals/deals.service.js';
import { getSetting } from '../../settings/settings.service.js';
import { stageByRole } from '../engine/common.js';
import { scheduleRuleJob } from '../engine/queues.js';
import { listen, type RuleContext, type RuleDefinition } from '../engine/registry.js';
import { clock } from '../engine/state.js';
import { exclusionOf, loadDeal, loadSubject } from '../engine/subject.js';

/**
 * 6.6.1 `ai_stage_advance`: bosqichni AI o'zi oldinga o'tkazadi (`StageRole` bo'yicha).
 * EVENT: xodim xabari, mashina, murojaat hodisalari → `ai_stage_advance.{dealId}` (birlashadi);
 * 3 kunlik jimlik — SWEEP 10 daq.
 */

type P = SettingValue<'automation.aiStage'>;
const KEY = 'ai_stage_advance';
const DAY = 86_400_000;

/** Hodisadan: kechikishsiz job, bir vaqtda kelgan hodisalar bitta job'ga birlashadi. */
export async function queueStageCheck(dealId: string | null | undefined): Promise<void> {
  if (!dealId) return;
  await scheduleRuleJob(KEY, dealId, clock.now(), { dealId }, { coalesce: true });
}

interface Pick {
  role: StageRole;
  reasonCode: string;
  params?: Record<string, unknown>;
}

async function staffWrotePrice(clientId: string, since: Date, p: P): Promise<boolean> {
  const msgs = await getConversationContext(clientId, { limit: 50 });
  return msgs.some(
    (m) =>
      m.direction === 'OUT' &&
      (m.authorType === 'USER' || m.authorType === 'EXTERNAL') &&
      m.at >= since &&
      !!m.text &&
      containsPrice(m.text, p.currencyWords),
  );
}

/** Murojaatni baholash va (mos bo'lsa) bosqichni o'tkazish. */
export async function evaluateDeal(dealId: string, ctx: RuleContext<P>): Promise<void> {
  const deal = await loadDeal(dealId);
  if (!deal || deal.status !== 'OPEN' || !deal.stageId) return;
  const dealRow = await prisma.deal.findUnique({
    where: { id: dealId },
    select: { clientId: true, segment: true },
  });
  if (!dealRow || dealRow.segment !== 'RETAIL') return;
  const s = await loadSubject(dealRow.clientId);
  if (!s || exclusionOf(s)) return;
  if (deal.stageRole === 'FOLLOW_UP') return;
  const now = ctx.now;
  const p = ctx.params;
  if (
    deal.stageChangedManuallyAt &&
    deal.stageChangedManuallyAt.getTime() > now.getTime() - p.manualCooldownDays * DAY
  ) {
    return;
  }
  const st = s.state;
  const picks: Pick[] = [];
  // 1. Oxirgi xabar bizniki, `silentDays` kundan eski, undan keyin mijoz yozmagan.
  if (
    st?.lastMessageDirection === 'OUT' &&
    !st.lastMessageFailed &&
    st.lastMessageAt &&
    st.lastMessageAt.getTime() < now.getTime() - p.silentDays * DAY &&
    st.lastMessageAt >= deal.createdAt &&
    (!st.lastInboundAt || st.lastInboundAt < st.lastMessageAt)
  ) {
    picks.push({ role: 'FOLLOW_UP', reasonCode: 'ai.no_reply_3d' });
  }
  // 2. Xodim narx yozgan.
  if (await staffWrotePrice(s.client.id, deal.createdAt, p)) {
    picks.push({ role: 'PRICE_GIVEN', reasonCode: 'ai.price_given' });
  }
  // 3. Kartada mashina bor.
  if (s.vehicles.length) {
    picks.push({
      role: 'INTERESTED',
      reasonCode: 'ai.vehicle_detected',
      params: { model: s.vehicles[0]!.model },
    });
  }
  for (const pick of picks) {
    const target = await stageByRole('RETAIL', pick.role);
    if (!target) continue; // STAGE_ROLE_MISSING — panelda ogohlantirish (6.7)
    if (deal.stagePosition === null || target.position <= deal.stagePosition) continue; // faqat oldinga
    const anchor = (deal.stageChangedAt ?? deal.createdAt).toISOString();
    await ctx.fire(
      {
        dedupeKey: `${dealId}.${target.id}.${anchor}`,
        action: 'STAGE',
        clientId: s.client.id,
        dealId,
        data: { from: deal.stageId, to: target.id, reasonCode: pick.reasonCode, ...pick.params },
        detail: pick.reasonCode,
      },
      async (tx) => {
        const r = await changeDealStage(
          dealId,
          { stageId: target.id, expectedFromStageId: deal.stageId },
          { type: 'AI', ruleKey: KEY, reasonCode: pick.reasonCode },
          { tx },
        );
        return r.result === 'STATE_CHANGED' ? { status: 'SKIPPED', reason: 'STATE_CHANGED' } : {};
      },
    );
    return;
  }
}

export const rule: RuleDefinition<P> = {
  key: KEY,
  group: 'AI',
  segments: ['RETAIL'],
  mechanism: 'EVENT',
  defaultEnabled: true,
  stageRoles: [
    { segment: 'RETAIL', role: 'FOLLOW_UP' },
    { segment: 'RETAIL', role: 'PRICE_GIVEN' },
    { segment: 'RETAIL', role: 'INTERESTED' },
  ],
  loadParams: () => getSetting('automation.aiStage'),
  listens: [
    listen<'message.sent', P>('message.sent', async (e) => {
      if (e.authorType === 'USER' || e.authorType === 'EXTERNAL') await queueStageCheck(e.dealId);
    }),
    listen<'client.vehicle_added', P>('client.vehicle_added', async (e) => {
      const d = await prisma.deal.findFirst({
        where: { clientId: e.clientId, status: 'OPEN' },
        select: { id: true },
      });
      await queueStageCheck(d?.id);
    }),
    listen<'deal.created', P>('deal.created', (e) => queueStageCheck(e.dealId)),
    listen<'deal.accepted', P>('deal.accepted', (e) => queueStageCheck(e.dealId)),
    listen<'deal.stage_changed', P>('deal.stage_changed', (e) => queueStageCheck(e.dealId)),
    listen<'deal.reopened', P>('deal.reopened', (e) => queueStageCheck(e.dealId)),
  ],
  schedule: { every: 10 * 60_000 },
  async onJob(job, ctx) {
    await evaluateDeal(String(job.data.dealId), ctx);
  },
  /** SWEEP: 3 kunlik jimlik nomzodlari (indeks `(segment, lastMessageDirection, lastMessageAt)`). */
  async run(ctx) {
    if (!(await stageByRole('RETAIL', 'FOLLOW_UP'))) return;
    const before = new Date(ctx.now.getTime() - ctx.params.silentDays * DAY);
    const cooldown = new Date(ctx.now.getTime() - ctx.params.manualCooldownDays * DAY);
    // Pastki chegara: chegarani yaqinda kesib o'tganlar (+ qo'lda o'zgartirish sovushi va 1 kun
    // zaxira — worker to'xtab qolgan bo'lsa). Undan eskilari oldingi o'tishlarda ko'rilgan;
    // chegarasiz har 10 daqiqada butun jadval o'qilardi (6.15 «Tezlik»).
    let cursor: Date = new Date(before.getTime() - (ctx.params.manualCooldownDays + 1) * DAY);
    for (;;) {
      const rows: Array<{ dealId: string; at: Date }> = await prisma.$queryRaw`
        SELECT d.id AS "dealId", s."lastMessageAt" AS at
        FROM "AutomationClientState" s
        JOIN "Deal" d ON d."clientId" = s."clientId" AND d.status = 'OPEN'
        JOIN "PipelineStage" ps ON ps.id = d."stageId"
        WHERE s.segment = 'RETAIL' AND s."lastMessageDirection" = 'OUT'
          AND s."lastMessageAt" < ${before} AND NOT s."lastMessageFailed"
          AND s."lastMessageAt" > ${cursor}
          AND (ps.role IS NULL OR ps.role <> 'FOLLOW_UP')
          AND (d."stageChangedManuallyAt" IS NULL OR d."stageChangedManuallyAt" < ${cooldown})
          AND d."createdAt" <= s."lastMessageAt"
        ORDER BY s."lastMessageAt" LIMIT 500`;
      ctx.count('scanned', rows.length);
      for (const r of rows) {
        try {
          await evaluateDeal(r.dealId, ctx);
        } catch {
          ctx.count('failed');
        }
      }
      if (rows.length < 500) break;
      cursor = rows[rows.length - 1]!.at;
    }
  },
};
