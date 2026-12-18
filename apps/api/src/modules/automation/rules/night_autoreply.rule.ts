import type { FiringReason, SettingValue } from '@azauto/shared';
import { prisma, type Tx } from '../../../lib/prisma.js';
import { redis } from '../../../lib/redis.js';
import { addDays, isWithin, localDate, zonedTimeToUtc } from '../../../lib/time.js';
import { sendSystemMessage } from '../../conversations/send.service.js';
import { getSetting } from '../../settings/settings.service.js';
import { fillTemplate } from '../engine/common.js';
import { getState, lastStaffOutboundKey } from '../engine/projection.js';
import { listen, type RuleDefinition } from '../engine/registry.js';
import { exclusionOf, loadSubject } from '../engine/subject.js';
import { base } from './_base.js';

/**
 * 6.6.15 `night_autoreply`: kechki avtojavob. `message.received` (`kind = MESSAGE`, kanal
 * `channels` ichida, hozir `window` ichida) → job `night_autoreply.{clientId}.{inboundMessageId}`
 * 1/2/15 daqiqadan keyin. Shart: hali oyna ichida, bizdan javob ketmagan, `cooldownHours` ichida
 * avtojavob ketmagan. Matn bitta xabarda o'zbekcha va ruscha (manba 4.2), muallif «AI».
 */

type P = SettingValue<'automation.nightAutoReply'>;
const KEY = 'night_autoreply';
const MIN = 60_000;

/** Hozir oynaning birinchi `graceMinutes` daqiqasidami (oyna yarim tundan o'tishi mumkin). */
function inGrace(p: P, now: Date, tz: string): boolean {
  const today = localDate(now, tz);
  for (const d of [today, addDays(today, -1)]) {
    const start = zonedTimeToUtc(d, p.window.start, tz);
    const diff = now.getTime() - start.getTime();
    if (diff >= 0 && diff < p.graceMinutes * MIN) return true;
  }
  return false;
}

/** 6.6.15 kutish: oyna boshida xodim faol bo'lsa 15, bo'lmasa 2 daqiqa; keyin 1 daqiqa. */
export async function waitMinutes(p: P, now: Date, tz: string): Promise<number> {
  if (!inGrace(p, now, tz)) return p.waitMinMinutes;
  const last = Number(await redis.get(lastStaffOutboundKey('RETAIL'))) || 0;
  const active = last > 0 && now.getTime() - last <= p.staffActiveWindowMinutes * MIN;
  return active ? p.waitActiveMinutes : p.waitIdleMinutes;
}

async function cooledDown(
  clientId: string,
  dedupeKey: string,
  now: Date,
  hours: number,
  db: Tx | typeof prisma = prisma,
): Promise<boolean> {
  const f = await db.ruleFiring.findFirst({
    where: {
      ruleKey: KEY,
      clientId,
      status: 'DONE',
      dedupeKey: { notIn: [dedupeKey, `dry.${dedupeKey}`] },
      firedAt: { gt: new Date(now.getTime() - hours * 3_600_000) },
    },
    select: { id: true },
  });
  return !f;
}

async function repliedSince(clientId: string, inboundAt: Date, db?: Tx): Promise<boolean> {
  const st = await getState(clientId, db ?? prisma);
  return !!st?.lastOutboundAt && st.lastOutboundAt > inboundAt;
}

export const rule: RuleDefinition<P> = {
  ...base(KEY),
  loadParams: () => getSetting('automation.nightAutoReply'),
  listens: [
    listen<'message.received', P>('message.received', async (e, ctx) => {
      if (e.kind !== 'MESSAGE' || e.segment !== 'RETAIL') return;
      if (!e.channel || !(ctx.params.channels as string[]).includes(e.channel)) return;
      if (!isWithin(ctx.params.window, ctx.now, ctx.tz)) return;
      const wait = await waitMinutes(ctx.params, ctx.now, ctx.tz);
      await ctx.schedule(`${e.clientId}.${e.messageId}`, new Date(ctx.now.getTime() + wait * MIN), {
        clientId: e.clientId,
        messageId: e.messageId,
        occurredAt: e.occurredAt,
      });
    }),
  ],
  async onJob(job, ctx) {
    const clientId = String(job.data.clientId);
    const messageId = String(job.data.messageId);
    const inboundAt = new Date(String(job.data.occurredAt));
    const p = ctx.params;
    const dedupeKey = `${clientId}.${messageId}`;
    const spec = { dedupeKey, action: 'MESSAGE' as const, clientId, data: { messageId } };
    const s = await loadSubject(clientId);
    const ex = exclusionOf(s);
    let reason: FiringReason | null = null;
    if (ex) reason = ex;
    else if (s!.client.segment !== 'RETAIL') reason = 'WHOLESALE';
    // 6.5.1-3: spam murojaatli mijozga avtojavob yuborilmaydi.
    else if (s!.deal?.status === 'SPAM') reason = 'DEAL_NOT_OPEN';
    else if (!isWithin(p.window, ctx.now, ctx.tz)) reason = 'EXPIRED';
    else if (await repliedSince(clientId, inboundAt)) reason = 'REPLIED';
    else if (!(await cooledDown(clientId, dedupeKey, ctx.now, p.cooldownHours)))
      reason = 'COOLDOWN';
    if (reason) {
      await ctx.skip(spec, reason);
      return;
    }
    const tpl = s!.vehicles.length ? p.text.vehicleKnown : p.text.vehicleUnknown;
    const vars = {
      company: await getSetting('company.name'),
      morningTime: p.window.end,
      phone: p.phone,
    };
    const text = [tpl.uz, tpl.ru]
      .map((t) => fillTemplate(t, vars).trim())
      .filter(Boolean)
      .join('\n\n');
    await ctx.fire(
      spec,
      async (tx, firingId) => {
        const r = await sendSystemMessage(
          {
            clientId,
            authorType: 'AI',
            purpose: 'NIGHT_AUTOREPLY',
            target: 'DEFAULT',
            allowedChannels: p.channels,
            windowSafetyHours: 23,
            text,
            idempotencyKey: firingId,
          },
          { tx },
        );
        if (r.status === 'SKIPPED') return { status: 'SKIPPED', reason: r.reason };
        return { messageId: r.message.id };
      },
      // Qulf ichida qayta: kutish orasida xodim yozgan yoki boshqa xabarga avtojavob ketgan.
      async (tx) => {
        if (await repliedSince(clientId, inboundAt, tx)) return { skip: 'REPLIED' };
        if (!(await cooledDown(clientId, dedupeKey, ctx.now, p.cooldownHours, tx))) {
          return { skip: 'COOLDOWN' };
        }
        return null;
      },
    );
  },
};
