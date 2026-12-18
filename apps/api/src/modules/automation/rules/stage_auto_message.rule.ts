import type { FiringReason } from '@azauto/shared';
import type { AutoMessageRule, Channel, DealStatus } from '../../../generated/prisma/client.js';
import { Prisma, prisma, type Tx } from '../../../lib/prisma.js';
import { isWithin, nextOpenAt } from '../../../lib/time.js';
import { sendSystemMessage } from '../../conversations/send.service.js';
import { getFile } from '../../files/files.service.js';
import { pickLocale } from '../engine/common.js';
import { getState } from '../engine/projection.js';
import { listen, type RuleContext, type RuleDefinition } from '../engine/registry.js';
import { exclusionOf, loadSubject, pauseUntil } from '../engine/subject.js';
import { base } from './_base.js';

/**
 * 6.6.14 `stage_auto_message`: bosqich (va `WON`/`LOST`) avtoxabarlari. Taymer boshi
 * `anchorAt = max(lastOutboundAt, bosqichga kirgan payt | closedAt)`, job
 * `stage_auto_message.{dealId}.{ruleId}.{anchorAt}` vaqti `anchorAt + delayHours`.
 * Rejalash: `message.sent`, `deal.stage_changed`, `deal.closed`; zaxira RECONCILE 30 daq.
 */

const KEY = 'stage_auto_message';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const PAGE = 500;
/** 6.6.14-9: avtoxabar ketadigan suhbat kanallari. */
export const AUTO_MESSAGE_CHANNELS: Channel[] = [
  'TELEGRAM',
  'TELEGRAM_BUSINESS',
  'INSTAGRAM',
  'MESSENGER',
  'WHATSAPP',
];
const META: ReadonlySet<string> = new Set(['INSTAGRAM', 'MESSENGER', 'WHATSAPP']);
/** Meta 24 soat oynasi: xavfsizlik zaxirasi bilan 23 soat. */
const META_WINDOW_MS = 23 * HOUR;

interface DealRow {
  id: string;
  clientId: string;
  segment: AutoMessageRule['segment'];
  status: DealStatus;
  stageId: string | null;
  stageChangedAt: Date | null;
  closedAt: Date | null;
  createdAt: Date;
}

const dealSelect = {
  id: true,
  clientId: true,
  segment: true,
  status: true,
  stageId: true,
  stageChangedAt: true,
  closedAt: true,
  createdAt: true,
} as const;

/** Bosqichga (yoki yopiq holatga) kirgan payt. */
const enteredAt = (d: DealRow): Date =>
  d.status === 'OPEN' ? (d.stageChangedAt ?? d.createdAt) : (d.closedAt ?? d.createdAt);

export const autoMessageDedupeKey = (dealId: string, ruleId: string, anchorAt: Date) =>
  `${dealId}.${ruleId}.${anchorAt.toISOString()}`;

/** Murojaatga mos qoida (`OPEN` → bosqich, `WON`/`LOST` → holat); boshqa holatlarda `null`. */
async function ruleFor(d: DealRow, db: Tx | typeof prisma = prisma) {
  if (d.status === 'OPEN' && d.stageId) {
    return db.autoMessageRule.findFirst({ where: { segment: d.segment, stageId: d.stageId } });
  }
  if (d.status === 'WON' || d.status === 'LOST') {
    return db.autoMessageRule.findFirst({ where: { segment: d.segment, dealStatus: d.status } });
  }
  return null;
}

/** Yopiq murojaat: mijozning eng oxirgi murojaati va faol murojaat yo'q (6.6.14-1). */
async function isLatestClosed(d: DealRow, db: Tx | typeof prisma = prisma): Promise<boolean> {
  const latest = await db.deal.findFirst({
    where: { clientId: d.clientId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true },
  });
  if (latest?.id !== d.id) return false;
  const active = await db.deal.findFirst({
    where: { clientId: d.clientId, status: { in: ['UNSORTED', 'OPEN'] } },
    select: { id: true },
  });
  return !active;
}

async function anchorOf(d: DealRow, db: Tx | typeof prisma = prisma): Promise<Date> {
  const st = await getState(d.clientId, db);
  const entered = enteredAt(d);
  const out = st?.lastOutboundAt;
  return out && out > entered ? out : entered;
}

/** Murojaat uchun taymer qo'yish (hodisa va RECONCILE). */
export async function planDeal(dealId: string, ctx: RuleContext): Promise<void> {
  const d = await prisma.deal.findUnique({ where: { id: dealId }, select: dealSelect });
  if (!d) return;
  const r = await ruleFor(d);
  if (!r || !r.enabled) return;
  if (d.status !== 'OPEN' && !(await isLatestClosed(d))) return;
  const anchorAt = await anchorOf(d);
  const dueAt = new Date(anchorAt.getTime() + r.delayHours * HOUR);
  if (ctx.now.getTime() - dueAt.getTime() > DAY) return; // eskirgan taymer — job qo'yilmaydi
  await ctx.schedule(autoMessageDedupeKey(d.id, r.id, anchorAt), dueAt, {
    dealId: d.id,
    clientId: d.clientId,
    ruleId: r.id,
    anchorAt: anchorAt.toISOString(),
    dueAt: dueAt.toISOString(),
  });
}

/** Mijozning avtoxabarga tegishli murojaati: faol (`OPEN`) yoki eng oxirgi yopig'i. */
async function dealOfClient(clientId: string): Promise<string | null> {
  const d = await prisma.deal.findFirst({
    where: { clientId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true },
  });
  return d?.id ?? null;
}

/** 6.6.14-8: shu murojaatga shu bosqichda `DONE` harakatlar soni. */
async function sentInStage(
  d: DealRow,
  db: Tx | typeof prisma,
  exceptKey?: string,
): Promise<number> {
  return db.ruleFiring.count({
    where: {
      ruleKey: KEY,
      dealId: d.id,
      status: 'DONE',
      firedAt: { gt: enteredAt(d) },
      // Qulf ichida o'z yozuvi (hali `DONE` deb yozilgan) sanalmaydi.
      ...(exceptKey ? { dedupeKey: { notIn: [exceptKey, `dry.${exceptKey}`] } } : {}),
    },
  });
}

export const rule: RuleDefinition = {
  ...base(KEY),
  listens: [
    listen('message.sent', async (e, ctx) => {
      const dealId = e.dealId ?? (await dealOfClient(e.clientId));
      if (dealId) await planDeal(dealId, ctx);
    }),
    listen('deal.stage_changed', async (e, ctx) => {
      await planDeal(e.dealId, ctx);
    }),
    listen('deal.closed', async (e, ctx) => {
      if (e.status === 'WON' || e.status === 'LOST') await planDeal(e.dealId, ctx);
    }),
  ],
  async onJob(job, ctx) {
    const dealId = String(job.data.dealId);
    const ruleId = String(job.data.ruleId);
    const anchorAt = new Date(String(job.data.anchorAt));
    const dueAt = new Date(String(job.data.dueAt));
    const now = ctx.now;
    const d = await prisma.deal.findUnique({ where: { id: dealId }, select: dealSelect });
    if (!d) return;
    const spec = {
      dedupeKey: job.dedupeKey,
      action: 'MESSAGE' as const,
      clientId: d.clientId,
      dealId,
      data: { ruleId, anchorAt: anchorAt.toISOString() },
    };
    const skip = (reason: FiringReason) => ctx.skip(spec, reason);

    // 1. Murojaat holati.
    if (d.status === 'UNSORTED') return void (await skip('DEAL_UNSORTED'));
    if (d.status === 'SPAM') return void (await skip('DEAL_NOT_OPEN'));
    const r = await ruleFor(d);
    if (!r || r.id !== ruleId) return void (await skip('SUPERSEDED'));
    if (d.status !== 'OPEN' && !(await isLatestClosed(d))) return void (await skip('SUPERSEDED'));
    // 2. Qoida o'chirilgan — yozilmaydi (qayta yoqilsa RECONCILE topadi).
    if (!r.enabled) return void ctx.countSkip('NOT_APPLICABLE');
    // 3. Taymer hali shu.
    if ((await anchorOf(d)).getTime() !== anchorAt.getTime())
      return void (await skip('SUPERSEDED'));
    // 4. 24 soatdan eski.
    if (now.getTime() - dueAt.getTime() > DAY) return void (await skip('EXPIRED'));
    // 5. Yuborish oynasi.
    const win = { start: r.sendFrom, end: r.sendTo };
    if (!isWithin(win, now, ctx.tz)) {
      const next = nextOpenAt(win, now, ctx.tz);
      if (next.getTime() - dueAt.getTime() > DAY) return void (await skip('EXPIRED'));
      return { rescheduleAt: next };
    }
    // 6. Oxirgi xabar bizniki va xatosiz.
    const s = await loadSubject(d.clientId);
    const st = s?.state ?? null;
    if (st?.lastMessageDirection !== 'OUT') return void (await skip('REPLIED'));
    if (st.lastMessageFailed) return void (await skip('PROVIDER_REJECTED'));
    // 7. Istisnolar va pauza.
    const ex = exclusionOf(s);
    if (ex) return void (await skip(ex));
    if (await pauseUntil(s!, now)) return void (await skip('PAUSED'));
    // 8. Limit.
    if ((await sentInStage(d, prisma)) >= r.maxPerDeal) return void (await skip('LIMIT_REACHED'));
    // 9. Kanal va Meta oynasi.
    const ch = st.lastInboundChannel;
    if (!ch || !AUTO_MESSAGE_CHANNELS.includes(ch) || st.lastInboundKind === 'COMMENT') {
      return void (await skip('CHANNEL_NOT_ALLOWED'));
    }
    if (META.has(ch)) {
      const at = (st.metaInboundAt as Record<string, string> | null)?.[ch];
      if (!at || new Date(at).getTime() < now.getTime() - META_WINDOW_MS) {
        return void (await skip('META_WINDOW'));
      }
    }
    // Matn va fayl.
    const text = pickLocale(s!.client.locale, r.textUz, r.textRu).trim();
    const file = r.attachmentFileId ? await getFile(r.attachmentFileId) : null;
    if (!text && !file) return void (await skip('NO_TEMPLATE'));

    await ctx.fire(
      spec,
      async (tx, firingId) => {
        const out = await sendSystemMessage(
          {
            clientId: d.clientId,
            authorType: 'AUTO',
            purpose: 'STAGE_AUTO_MESSAGE',
            target: 'DEFAULT',
            allowedChannels: AUTO_MESSAGE_CHANNELS,
            windowSafetyHours: 23,
            ...(text ? { text } : {}),
            ...(file ? { fileId: file.id } : {}),
            idempotencyKey: firingId,
          },
          { tx },
        );
        if (out.status === 'SKIPPED') return { status: 'SKIPPED', reason: out.reason };
        return { messageId: out.message.id };
      },
      // Qulf ichida (6.4.6-3): mijoz shu orada yozmagan/bloklanmagan, limit (ikki taymer bir
      // vaqtda) va taymer hali shu.
      async (tx) => {
        const cur = await loadSubject(d.clientId, tx);
        const why = exclusionOf(cur);
        if (why) return { skip: why };
        if (cur!.state?.lastMessageDirection !== 'OUT') return { skip: 'REPLIED' };
        if (cur!.state.lastMessageFailed) return { skip: 'PROVIDER_REJECTED' };
        if ((await sentInStage(d, tx, job.dedupeKey)) >= r.maxPerDeal) {
          return { skip: 'LIMIT_REACHED' };
        }
        if ((await anchorOf(d, tx)).getTime() !== anchorAt.getTime()) return { skip: 'SUPERSEDED' };
        return null;
      },
    );
  },
  schedule: { every: 30 * 60_000, trigger: 'RECONCILE' },
  /** RECONCILE: yoqilgan qoidalar bo'yicha `dueAt` oxirgi 24 soatda, firing'i yo'q murojaatlar. */
  async run(ctx) {
    const rules = await prisma.autoMessageRule.findMany({ where: { enabled: true } });
    for (const r of rules) {
      const from = new Date(ctx.now.getTime() - DAY - r.delayHours * HOUR);
      const to = new Date(ctx.now.getTime() - r.delayHours * HOUR);
      const target = r.stageId
        ? Prisma.sql`d.status = 'OPEN' AND d."stageId" = ${r.stageId}::uuid`
        : Prisma.sql`d.status = ${r.dealStatus}::"DealStatus"`;
      let after = '00000000-0000-0000-0000-000000000000';
      for (;;) {
        const rows = await prisma.$queryRaw<Array<{ id: string; anchorAt: Date }>>`
          SELECT id, "anchorAt" FROM (
            SELECT d.id, GREATEST(s."lastOutboundAt",
              CASE WHEN d.status = 'OPEN' THEN COALESCE(d."stageChangedAt", d."createdAt")
                   ELSE COALESCE(d."closedAt", d."createdAt") END) AS "anchorAt"
            FROM "Deal" d JOIN "AutomationClientState" s ON s."clientId" = d."clientId"
            WHERE d.segment = ${r.segment}::"Segment" AND ${target}
              AND s."lastMessageDirection" = 'OUT' AND d.id > ${after}::uuid
          ) x
          WHERE "anchorAt" >= ${from} AND "anchorAt" <= ${to}
          ORDER BY id LIMIT ${PAGE}`;
        if (!rows.length) break;
        after = rows[rows.length - 1]!.id;
        ctx.count('scanned', rows.length);
        const keys = rows.map((x) => autoMessageDedupeKey(x.id, r.id, x.anchorAt));
        const done = new Set(
          (
            await prisma.ruleFiring.findMany({
              where: { ruleKey: KEY, dedupeKey: { in: keys } },
              select: { dedupeKey: true },
            })
          ).map((f) => f.dedupeKey),
        );
        for (const x of rows) {
          if (!done.has(autoMessageDedupeKey(x.id, r.id, x.anchorAt))) await planDeal(x.id, ctx);
        }
        if (rows.length < PAGE) break;
      }
    }
  },
};
