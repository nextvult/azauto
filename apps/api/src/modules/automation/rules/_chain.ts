import type { FollowUpChainStatus, Segment, SettingValue } from '@azauto/shared';
import { domainEvents } from '../../../lib/domainEvents.js';
import { logger } from '../../../lib/logger.js';
import { afterCommit, prisma, transaction, type Tx } from '../../../lib/prisma.js';
import { emitTo, rooms } from '../../../lib/socket.js';
import { nextLocalTime } from '../../../lib/time.js';
import { closeAutoTask } from '../../tasks/auto.service.js';
import '../automation.events.js';
import { lockAutomationClient } from '../engine/context.js';
import { clock } from '../engine/state.js';

/**
 * «Qayta aloqa» zanjiri holati (6.3.5, 6.6.3) uchun umumiy amallar: `follow_up_chain` qoidasi va
 * `silence_15min` (yangi tartibda 3-jimlik zanjirni qayta boshlaydi) ishlatadi. Zanjirning har
 * o'zgarishi mijozning avtomatika qulfi (`pg_advisory_xact_lock`, 6.4.4) ostida — shuning uchun
 * ikki worker bir zanjirni bir vaqtda o'zgartirmaydi.
 */

export type ChainParams = SettingValue<'automation.followUpChain'>;
export type ChainRow = NonNullable<Awaited<ReturnType<typeof prisma.followUpChain.findFirst>>>;

export const CHAIN_KEY = 'follow_up_chain';
export const ACTIVE: FollowUpChainStatus[] = ['ACTIVE', 'WAITING'];

/** `birinchiQadam(t)`: `t` mahalliy `stepTime` dan oldin bo'lsa o'sha kuni, aks holda ertasi. */
export function firstStepAt(t: Date, p: ChainParams, tz: string): Date {
  return nextLocalTime(p.stepTime, t, tz);
}

/** `follow_up_chain.changed` (6.9.1): domen hodisasi va segment xonasiga socket. */
export async function chainChanged(tx: Tx, c: ChainRow, segment: Segment): Promise<void> {
  const payload = {
    dealId: c.dealId,
    clientId: c.clientId,
    status: c.status,
    step: c.step,
    nextStepAt: c.status === 'ACTIVE' || c.status === 'WAITING' ? c.nextStepAt.toISOString() : null,
  };
  afterCommit(tx, () => emitTo(rooms.segment(segment), 'follow_up_chain.changed', payload));
  await domainEvents.emit('follow_up_chain.changed', payload, { tx });
}

async function segmentOf(tx: Tx, clientId: string): Promise<Segment> {
  const c = await tx.client.findUnique({ where: { id: clientId }, select: { segment: true } });
  return c?.segment ?? 'RETAIL';
}

/**
 * Faol zanjirni to'xtatish (tranzaksiya ichida, mijoz qulfi olingan bo'lishi kerak). Ochiq qadam
 * vazifasi yopiladi: murojaat yopilgan bo'lsa `DEAL_CLOSED`, aks holda `CHAIN_STOPPED`.
 */
export async function stopChainTx(
  tx: Tx,
  c: ChainRow,
  reason: string,
  taskReason: 'CHAIN_STOPPED' | 'DEAL_CLOSED' = 'CHAIN_STOPPED',
): Promise<void> {
  const updated = await tx.followUpChain.update({
    where: { id: c.id },
    data: { status: 'STOPPED', stopReason: reason, updatedAt: clock.now() },
  });
  if (c.currentTaskId) await closeAutoTask({ taskId: c.currentTaskId }, taskReason, { tx });
  await chainChanged(tx, updated, await segmentOf(tx, c.clientId));
}

/**
 * Filtrga mos faol zanjirlarni to'xtatish: har biri o'z tranzaksiyasida, mijoz qulfi ostida
 * (holat qulf ichida qayta o'qiladi). Qaytaradi: to'xtatilganlar soni.
 */
export async function stopChains(
  where: { dealId?: string; clientId?: string; clientIds?: string[]; all?: true },
  reason: string,
  taskReason: 'CHAIN_STOPPED' | 'DEAL_CLOSED' = 'CHAIN_STOPPED',
): Promise<number> {
  const rows = await prisma.followUpChain.findMany({
    where: {
      status: { in: ACTIVE },
      ...(where.dealId ? { dealId: where.dealId } : {}),
      ...(where.clientId ? { clientId: where.clientId } : {}),
      ...(where.clientIds ? { clientId: { in: where.clientIds } } : {}),
    },
    select: { id: true, clientId: true },
  });
  let n = 0;
  for (const r of rows) {
    try {
      await transaction(async (tx) => {
        await lockAutomationClient(tx, r.clientId);
        const c = await tx.followUpChain.findUnique({ where: { id: r.id } });
        if (!c || !ACTIVE.includes(c.status)) return;
        await stopChainTx(tx, c, reason, taskReason);
        n += 1;
      });
    } catch (err) {
      logger.error({ err, chainId: r.id }, "automation: zanjir to'xtatilmadi");
      throw err;
    }
  }
  return n;
}

/**
 * Yangi zanjir (6.6.3 «Boshlanishi»): oldingi faol zanjir `STOPPED (REENTERED)`. Bir xil
 * `enteredAt` bilan faol zanjir bo'lsa hech narsa qilinmaydi (hodisa qayta kelsa — idempotent).
 */
export async function startChainTx(
  tx: Tx,
  input: { dealId: string; clientId: string; enteredAt: Date },
  p: ChainParams,
  tz: string,
): Promise<ChainRow | null> {
  const cur = await tx.followUpChain.findFirst({
    where: { dealId: input.dealId, status: { in: ACTIVE } },
  });
  if (cur && cur.enteredAt.getTime() === input.enteredAt.getTime()) return null;
  if (cur) await stopChainTx(tx, cur, 'REENTERED');
  const created = await tx.followUpChain.create({
    data: {
      dealId: input.dealId,
      clientId: input.clientId,
      status: 'ACTIVE',
      enteredAt: input.enteredAt,
      anchorAt: input.enteredAt,
      step: 0,
      nextStepAt: firstStepAt(input.enteredAt, p, tz),
    },
  });
  await chainChanged(tx, created, await segmentOf(tx, input.clientId));
  return created;
}
