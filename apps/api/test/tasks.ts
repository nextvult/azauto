import type { Role, Segment, TaskType } from '@azauto/shared';
import { startTaskWorkers } from '../src/jobs/tasks.js';
import { actorFor } from './actor.js';
import { prisma } from '../src/lib/prisma.js';
import { registerTasks } from '../src/modules/tasks/tasks.listeners.js';
import { createTask } from '../src/modules/tasks/tasks.service.js';
import { lead } from './crm.js';
import { startConvWorkers } from './conv.js';
import { createUser } from './helpers.js';

/** 3-modul testlari uchun yordamchilar. */

/** `beforeAll`: 2 va 3-modul tinglovchilari, domen hodisalari va push worker'lari. */
export function startTaskTestWorkers() {
  registerTasks();
  return [...startConvWorkers({ domainEvents: true }), ...startTaskWorkers({ maintenance: false })];
}

/** Mas'uli berilgan (yoki mas'ulsiz) mijoz va uning ochiq murojaati (`OPEN`). */
export async function clientWithDeal(
  o: { ownerId?: string | null; segment?: Segment; name?: string; open?: boolean } = {},
) {
  const r = await lead({
    segment: o.segment ?? 'RETAIL',
    name: o.name ?? 'Mijoz',
    ...(o.open === false ? {} : { targetStage: 'FIRST' }),
  });
  if (o.ownerId !== undefined) {
    await prisma.client.update({ where: { id: r.client.id }, data: { ownerId: o.ownerId } });
  }
  const deal = await prisma.deal.findFirstOrThrow({
    where: { clientId: r.client.id, status: { in: ['UNSORTED', 'OPEN'] } },
  });
  return { clientId: r.client.id, dealId: deal.id, number: r.client.number };
}

export async function staff(role: Role = 'OPERATOR', o: { name?: string } = {}) {
  const u = await createUser({ role, ...(o.name ? { name: o.name } : {}) });
  return { user: u, actor: actorFor(u) };
}

/** Servis orqali qo'lda vazifa (API'siz). */
export async function manualTask(
  actor: ReturnType<typeof actorFor>,
  clientId: string,
  type: TaskType,
  dueAt: Date,
  extra: { dealId?: string; ownerId?: string; text?: string } = {},
) {
  return (await createTask({ clientId, type, dueAt, ...extra }, actor)).task;
}

export const task = (id: string) => prisma.task.findUniqueOrThrow({ where: { id } });

export const inMinutes = (m: number) => new Date(Date.now() + m * 60_000);
