import type { Segment } from '@azauto/shared';
import { type Prisma, prisma } from '../src/lib/prisma.js';
import { rollupFlush, rollupScan } from '../src/modules/analytics/rollup.js';
import { registerCrm } from '../src/modules/clients/crm.listeners.js';
import { registerModule7 } from '../src/modules/module7.js';
import { getCompanyTimezone } from '../src/modules/settings/settings.service.js';
import { localDate, zonedTimeToUtc } from '../src/lib/time.js';
import { lead } from './crm.js';
import { startSalesTestWorkers } from './sales.js';

/** 7-modul testlari uchun yordamchilar. */

/** `beforeAll`: 1–4-modul tinglovchilari va worker'lari + 7-modul bog'lanishlari. */
export function startM7TestWorkers() {
  registerCrm();
  registerModule7();
  return startSalesTestWorkers();
}

/** `rollup:scan` + belgilar tugaguncha `rollup:flush`. */
export async function rollupNow(): Promise<void> {
  await rollupScan();
  for (let i = 0; i < 50; i += 1) {
    await rollupFlush({ untilEmpty: true });
    if (!(await prisma.anDirty.count())) return;
  }
  throw new Error('rollup tugamadi');
}

export async function today(): Promise<string> {
  return localDate(new Date(), await getCompanyTimezone());
}

/** Mahalliy sana va vaqt → UTC (`2026-12-10`, `10:00`). */
export async function at(day: string, time = '12:00'): Promise<Date> {
  return zonedTimeToUtc(day, time, await getCompanyTimezone());
}

/** Murojaatli mijoz; ixtiyoriy yaratilish vaqti, mas'ul va manba. */
export async function dealAt(
  o: {
    createdAt?: Date;
    segment?: Segment;
    ownerId?: string | null;
    sourceCode?: string | null;
    leadSourceId?: string | null;
    open?: boolean;
  } = {},
) {
  const r = await lead({
    segment: o.segment ?? 'RETAIL',
    ...(o.open === false ? {} : { targetStage: 'FIRST' }),
    ...(o.leadSourceId ? { leadSourceId: o.leadSourceId } : {}),
  });
  const deal = await prisma.deal.findFirstOrThrow({ where: { clientId: r.client.id } });
  if (o.createdAt) {
    await prisma.deal.update({ where: { id: deal.id }, data: { createdAt: o.createdAt } });
  }
  const data: Prisma.ClientUncheckedUpdateInput = {};
  if (o.ownerId !== undefined) data.ownerId = o.ownerId;
  if (o.sourceCode !== undefined) data.sourceCode = o.sourceCode;
  if (Object.keys(data).length) await prisma.client.update({ where: { id: r.client.id }, data });
  return { clientId: r.client.id, dealId: deal.id };
}

/** Holatni to'g'ridan-to'g'ri o'rnatish (tarixiy ma'lumot taqlidi; keyin `rollupRebuild`). */
export async function setDeal(
  dealId: string,
  data: { status: 'WON' | 'LOST' | 'SPAM' | 'OPEN' | 'UNSORTED'; lostReasonCode?: string | null },
) {
  await prisma.deal.update({
    where: { id: dealId },
    data: {
      status: data.status,
      lostReasonCode: data.lostReasonCode ?? null,
      closedAt: ['WON', 'LOST', 'SPAM'].includes(data.status) ? new Date() : null,
    },
  });
}

let lsSeq = 0;
export async function leadSource(o: {
  type: 'CHANNEL' | 'FORM' | 'LEAD_ADS' | 'MOBILE_APP';
  channel?: string | null;
  kind?: string | null;
  segment?: Segment;
}) {
  lsSeq += 1;
  return prisma.leadSource.create({
    data: {
      type: o.type,
      channel: (o.channel ?? null) as never,
      kind: o.kind ?? null,
      segment: o.segment ?? 'RETAIL',
      name: `Manba ${lsSeq}`,
      slug: `ls-${lsSeq}-${Date.now()}`,
    },
  });
}

/** `Message` qatorini to'g'ridan-to'g'ri (aniq vaqt bilan) yozish — birinchi javob hisoblari uchun. */
export async function msg(o: {
  clientId: string;
  at: Date;
  direction: 'IN' | 'OUT' | 'INTERNAL';
  authorType?: 'CLIENT' | 'USER' | 'AI' | 'AUTO' | 'SYSTEM';
  userId?: string | null;
  type?: 'TEXT' | 'CALL';
  durationSec?: number;
}) {
  const c = await prisma.client.findUniqueOrThrow({
    where: { id: o.clientId },
    select: { segment: true },
  });
  return prisma.message.create({
    data: {
      clientId: o.clientId,
      segment: c.segment,
      direction: o.direction,
      type: o.type ?? 'TEXT',
      authorType: o.authorType ?? (o.direction === 'IN' ? 'CLIENT' : 'USER'),
      userId: o.userId ?? null,
      text: o.type === 'CALL' ? null : 'x',
      payload:
        o.type === 'CALL'
          ? {
              callId: 'c',
              result: o.durationSec ? 'ANSWERED' : 'NO_ANSWER',
              durationSec: o.durationSec ?? 0,
            }
          : {},
      occurredAt: o.at,
      createdAt: o.at,
    },
  });
}
