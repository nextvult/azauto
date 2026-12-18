import {
  isContactTaskType,
  type TaskBulkBody,
  type TaskCompleteBody,
  type TaskPatchBody,
  type TaskType,
} from '@azauto/shared';
import { isUserActor, metaOf, actorRefOf, type Actor, type ServiceActor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { prisma, transaction, withTx, type Tx } from '../../lib/prisma.js';
import { writeAudit } from '../audit/audit.service.js';
import { recordClientEvent } from '../clients/clients.service.js';
import { resolvePendingProductRequests } from '../clients/requests.service.js';
import { getBasicUsers } from '../users/users.service.js';
import {
  actorTypeOf,
  actorUserId,
  afterTaskUpdate,
  insertTask,
  clearContactSlot,
  isDealOpen,
  isValidTaskOwner,
  lockDeals,
  lockTaskClient,
  lockTaskClients,
  openDealOf,
  recordDueSet,
  refreshPrimaryTasks,
  setContactTask,
  taskView,
  type LockedClient,
  type Opts,
  type TaskRow,
} from './core.js';
import { emitDomain, emitTaskSocket } from './tasks.events.js';

/** Vazifa qo'yish, tahrirlash, bajarish va ommaviy vazifa (3.7–3.9), bitta vazifa va karta (3.11.3). */

const readsAll = (a: ServiceActor) => !isUserActor(a) || a.permissions.has('tasks.readAll');

// --- Yaratish (3.7.1) ---

export interface CreateTaskInput {
  clientId: string;
  dealId?: string | undefined;
  type: TaskType;
  text?: string | null | undefined;
  dueAt: Date;
  ownerId?: string | undefined;
  sourceMessageId?: string | undefined;
}

/** `createTask(input, actor, opts)` (3.7.1, S.3.4): API va 9-modul. */
export async function createTask(
  input: CreateTaskInput,
  actor: ServiceActor,
  opts: Opts = {},
): Promise<{ task: TaskRow; action: 'CREATED' | 'UPDATED' }> {
  return withTx(opts.tx, async (tx) => {
    const client = await lockTaskClient(tx, input.clientId);
    if (!client || client.deletedAt) throw new AppError('CLIENT_NOT_FOUND');
    if (isUserActor(actor)) {
      if (client.segment !== actor.segment) throw new AppError('CLIENT_NOT_FOUND');
      if (!readsAll(actor) && client.ownerId && client.ownerId !== actor.userId) {
        throw new AppError('TASK_CLIENT_FORBIDDEN');
      }
    }
    const ownerId = input.ownerId ?? client.ownerId ?? actorUserId(actor);
    if (!ownerId || !(await isValidTaskOwner(tx, ownerId, client.segment))) {
      throw new AppError('TASK_OWNER_INVALID', { details: { ownerId } });
    }
    let dealId: string | null;
    if (input.dealId) {
      const d = await tx.deal.findUnique({
        where: { id: input.dealId },
        select: { clientId: true },
      });
      if (!d || d.clientId !== client.id) throw new AppError('TASK_DEAL_INVALID');
      dealId = input.dealId;
    } else {
      dealId = (await openDealOf(tx, client.id))?.id ?? null;
    }

    if (isContactTaskType(input.type) && dealId && (await isDealOpen(tx, dealId))) {
      const r = await setContactTask(
        {
          clientId: client.id,
          segment: client.segment,
          dealId,
          type: input.type as 'FOLLOW_UP' | 'REPLY',
          dueAt: input.dueAt,
          ownerId,
          preserveOwner: input.ownerId === undefined,
          text: input.text,
          origin: 'MANUAL',
          actor,
          sourceMessageId: input.sourceMessageId ?? null,
        },
        { tx },
      );
      const task = r.task!;
      await recordDueSet(
        tx,
        task,
        r.action === 'UPDATED' ? r.prev!.dueAt : null,
        task.dueAt,
        actor,
      );
      return { task, action: r.action === 'UPDATED' ? 'UPDATED' : 'CREATED' };
    }

    await lockDeals(tx, [dealId]);
    await clearContactSlot(tx, input.type, dealId, null, actorUserId(actor));
    const task = await insertTask(tx, {
      segment: client.segment,
      clientId: client.id,
      dealId,
      ownerId,
      type: input.type,
      text: input.text ?? null,
      dueAt: input.dueAt,
      origin: 'MANUAL',
      createdByType: actorTypeOf(actor),
      createdById: actorUserId(actor),
      penaltyEligible: true,
      sourceMessageId: input.sourceMessageId ?? null,
    });
    await refreshPrimaryTasks(tx, [dealId]);
    await recordDueSet(tx, task, null, task.dueAt, actor);
    return { task, action: 'CREATED' };
  });
}

// --- Bitta vazifani qulflab o'qish ---

/**
 * Vazifani o'qib, mijozini qulflaydi va qayta o'qiydi. Qulf kutilayotganda vazifa boshqa kartaga
 * ko'chgan bo'lsa (birlashtirish) — yangi mijoz bilan qaytadan.
 */
async function loadLocked(
  tx: Tx,
  taskId: string,
): Promise<{ task: TaskRow; client: LockedClient } | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const head = await tx.task.findUnique({ where: { id: taskId }, select: { clientId: true } });
    if (!head) return null;
    const client = await lockTaskClient(tx, head.clientId);
    const task = await tx.task.findUnique({ where: { id: taskId } });
    if (!task) return null;
    if (task.clientId === head.clientId && client) return { task, client };
  }
  return null;
}

/** Amal uchun: ko'rinish (segment, o'chirilmagan) va egasi yoki `tasks.readAll` (3.5). */
async function loadForAction(tx: Tx, taskId: string, actor: ServiceActor) {
  const r = await loadLocked(tx, taskId);
  if (!r || r.client.deletedAt) throw new AppError('TASK_NOT_FOUND');
  if (isUserActor(actor)) {
    if (r.task.segment !== actor.segment) throw new AppError('TASK_NOT_FOUND');
    if (!readsAll(actor) && r.task.ownerId !== actor.userId) throw new AppError('FORBIDDEN');
  }
  return r;
}

// --- Tahrirlash (3.7.2) ---

export async function patchTask(actor: ServiceActor, taskId: string, body: TaskPatchBody) {
  return transaction(async (tx) => {
    const { task, client } = await loadForAction(tx, taskId, actor);
    if (task.status !== 'OPEN') throw new AppError('TASK_NOT_OPEN');
    if (body.version !== task.version) {
      throw new AppError('CONFLICT', { details: { version: task.version } });
    }
    if (body.ownerId && body.ownerId !== task.ownerId) {
      if (!(await isValidTaskOwner(tx, body.ownerId, task.segment))) {
        throw new AppError('TASK_OWNER_INVALID', { details: { ownerId: body.ownerId } });
      }
    }
    const type = body.type ?? task.type;
    const dueAt = body.dueAt ?? task.dueAt;
    const ownerId = body.ownerId ?? task.ownerId;
    const dueChanged = dueAt.getTime() !== task.dueAt.getTime();
    let next: TaskRow;
    if (isContactTaskType(type) && task.dealId && (await isDealOpen(tx, task.dealId))) {
      const r = await setContactTask(
        {
          clientId: client.id,
          segment: client.segment,
          dealId: task.dealId,
          type: type as 'FOLLOW_UP' | 'REPLY',
          dueAt,
          ownerId,
          ...(body.text !== undefined ? { text: body.text } : {}),
          origin: 'MANUAL',
          actor,
          editingTaskId: task.id,
        },
        { tx },
      );
      next = r.task!;
    } else {
      await lockDeals(tx, [task.dealId]);
      await clearContactSlot(tx, type, task.dealId, task.id, actorUserId(actor));
      const now = new Date();
      next = await tx.task.update({
        where: { id: task.id },
        data: {
          type,
          dueAt,
          ownerId,
          ...(body.text !== undefined ? { text: body.text } : {}),
          origin: 'MANUAL',
          penaltyEligible: true,
          isAutoSlot: false,
          ...(dueChanged ? { dueChangedByUserAt: now, duePushSentAt: null } : {}),
          version: { increment: 1 },
        },
      });
      await afterTaskUpdate(tx, task, next, isUserActor(actor));
      await refreshPrimaryTasks(tx, [task.dealId]);
    }
    if (dueChanged) await recordDueSet(tx, next, task.dueAt, next.dueAt, actor);
    return next;
  });
}

// --- Bajarish (3.8.1) ---

export async function completeTask(actor: ServiceActor, taskId: string, body: TaskCompleteBody) {
  return transaction(async (tx) => {
    const { task, client } = await loadForAction(tx, taskId, actor);
    if (task.status !== 'OPEN') throw new AppError('TASK_NOT_OPEN');
    if (body.version !== task.version) {
      throw new AppError('CONFLICT', { details: { version: task.version } });
    }
    const me = actorUserId(actor);
    // 1. Shartli UPDATE: qulf ostida bo'lsa ham, holat va versiya bazada ham tekshiriladi.
    const { count } = await tx.task.updateMany({
      where: { id: task.id, version: body.version, status: 'OPEN' },
      data: {
        status: 'DONE',
        result: body.result,
        resultComment: body.comment ?? null,
        completedAt: new Date(),
        closedByType: actorTypeOf(actor),
        closedById: me,
        closeReason: null,
        version: { increment: 1 },
      },
    });
    if (count === 0) throw new AppError('CONFLICT');
    const done = (await tx.task.findUnique({ where: { id: task.id } }))!;

    // 2. «Mahsulot topish» → so'rovlar topildi.
    if (task.type === 'FIND_PRODUCT') {
      await resolvePendingProductRequests(task.clientId, { resolution: 'FOUND', actor }, { tx });
    }

    // 3. Keyingi sana.
    let nextTask: TaskRow | null = null;
    if (body.nextDueAt) {
      if (isContactTaskType(task.type) && task.dealId && (await isDealOpen(tx, task.dealId))) {
        const r = await setContactTask(
          {
            clientId: client.id,
            segment: client.segment,
            dealId: task.dealId,
            type: 'FOLLOW_UP',
            dueAt: body.nextDueAt,
            ownerId: task.ownerId,
            text: task.text,
            origin: 'MANUAL',
            actor,
          },
          { tx },
        );
        nextTask = r.task;
      } else {
        await lockDeals(tx, [task.dealId]);
        await clearContactSlot(tx, task.type, task.dealId, task.id, me);
        nextTask = await insertTask(tx, {
          segment: client.segment,
          clientId: client.id,
          dealId: task.dealId,
          ownerId: task.ownerId,
          type: task.type,
          text: task.text,
          dueAt: body.nextDueAt,
          origin: 'MANUAL',
          createdByType: actorTypeOf(actor),
          createdById: me,
          penaltyEligible: true,
        });
      }
      if (nextTask) await recordDueSet(tx, nextTask, null, nextTask.dueAt, actor);
    }

    // 4. Tarix.
    await recordClientEvent(
      {
        clientId: task.clientId,
        dealId: task.dealId,
        actor: actorRefOf(actor),
        type: 'task.completed',
        data: {
          taskId: task.id,
          type: task.type,
          result: body.result,
          comment: body.comment ?? null,
        },
      },
      { tx },
    );
    // 5. Asosiy vazifa.
    await refreshPrimaryTasks(tx, [task.dealId]);
    // 6. Hodisa.
    await emitDomain(tx, 'task.completed', {
      taskId: done.id,
      clientId: done.clientId,
      dealId: done.dealId,
      type: done.type,
      result: done.result,
      comment: done.resultComment,
      closedByType: done.closedByType!,
      closedById: done.closedById,
      closeReason: null,
    });
    emitTaskSocket(tx, 'task.completed', done, task);
    return { task: done, nextTask };
  });
}

// --- Ommaviy vazifa (3.9) ---

type BulkSkip = {
  clientId: string;
  reason: 'NO_OPEN_DEAL' | 'NOT_FOUND' | 'OTHER_SEGMENT' | 'ERROR';
};

const BULK_CHUNK = 100;

async function bulkOne(
  tx: Tx,
  actor: Actor,
  c: LockedClient | undefined,
  clientId: string,
  body: TaskBulkBody,
): Promise<'CREATED' | 'UPDATED' | BulkSkip> {
  if (!c || c.deletedAt) return { clientId, reason: 'NOT_FOUND' };
  if (c.segment !== actor.segment) return { clientId, reason: 'OTHER_SEGMENT' };
  const deal = await openDealOf(tx, c.id);
  if (!deal) return { clientId, reason: 'NO_OPEN_DEAL' };
  const r = await setContactTask(
    {
      clientId: c.id,
      segment: c.segment,
      dealId: deal.id,
      type: 'FOLLOW_UP',
      dueAt: body.dueAt,
      ownerId: c.ownerId ?? actor.userId,
      preserveOwner: true,
      text: body.text,
      origin: 'MANUAL',
      actor,
    },
    { tx },
  );
  const task = r.task!;
  await recordDueSet(tx, task, r.action === 'UPDATED' ? r.prev!.dueAt : null, task.dueAt, actor);
  return r.action === 'UPDATED' ? 'UPDATED' : 'CREATED';
}

export async function bulkTasks(actor: Actor, body: TaskBulkBody) {
  const ids = [...new Set(body.clientIds)].sort();
  let created = 0;
  let updated = 0;
  const skipped: BulkSkip[] = [];
  const tally = (r: Awaited<ReturnType<typeof bulkOne>>) => {
    if (r === 'CREATED') created++;
    else if (r === 'UPDATED') updated++;
    else skipped.push(r);
  };
  for (let i = 0; i < ids.length; i += BULK_CHUNK) {
    const chunk = ids.slice(i, i + BULK_CHUNK);
    try {
      const results = await transaction(
        async (tx) => {
          const locked = new Map((await lockTaskClients(tx, chunk)).map((c) => [c.id, c]));
          const out: Array<Awaited<ReturnType<typeof bulkOne>>> = [];
          for (const id of chunk) out.push(await bulkOne(tx, actor, locked.get(id), id, body));
          return out;
        },
        { timeout: 60_000 },
      );
      results.forEach(tally);
    } catch (err) {
      // Bo'lak xato berdi — har mijoz alohida: bittasining xatosi boshqalarini to'xtatmaydi.
      logger.warn({ err }, "tasks.bulk: bo'lak xato berdi, mijozlar alohida qayta ishlanadi");
      for (const id of chunk) {
        try {
          tally(
            await transaction(async (tx) => {
              const c = await lockTaskClient(tx, id);
              return bulkOne(tx, actor, c ?? undefined, id, body);
            }),
          );
        } catch (e) {
          logger.error({ err: e, clientId: id }, "tasks.bulk: mijozga vazifa qo'yilmadi");
          skipped.push({ clientId: id, reason: 'ERROR' });
        }
      }
    }
  }
  await writeAudit(prisma, metaOf(actor), {
    action: 'task.bulk_create',
    entityType: 'Task',
    after: { count: created + updated, dueAt: body.dueAt.toISOString() },
  });
  return { created, updated, skipped };
}

// --- O'qish ---

async function viewCtx(tasks: TaskRow[], withOwner: boolean) {
  const clients = new Map(
    (
      await prisma.client.findMany({
        where: { id: { in: [...new Set(tasks.map((t) => t.clientId))] } },
        select: { id: true, number: true, name: true },
      })
    ).map((c) => [c.id, c]),
  );
  const owners = withOwner
    ? new Map(
        (await getBasicUsers([...new Set(tasks.map((t) => t.ownerId))])).map((u) => [
          u.id,
          { id: u.id, name: u.name },
        ]),
      )
    : null;
  return (t: TaskRow, detail = false) =>
    taskView(t, {
      client: clients.get(t.clientId) ?? null,
      ...(owners ? { owner: owners.get(t.ownerId) ?? null } : {}),
      detail,
    });
}

export async function viewTasks(actor: ServiceActor, tasks: TaskRow[], detail = false) {
  const v = await viewCtx(tasks, readsAll(actor));
  return tasks.map((t) => v(t, detail));
}

export async function viewTask(actor: ServiceActor, task: TaskRow) {
  return (await viewTasks(actor, [task], true))[0]!;
}

/** `GET /api/v1/tasks/:id`: egasi yoki `tasks.readAll`, aks holda `404`. */
export async function getTaskForActor(actor: Actor, taskId: string) {
  const t = await prisma.task.findFirst({
    where: { id: taskId, segment: actor.segment, client: { deletedAt: null } },
  });
  if (!t || (!readsAll(actor) && t.ownerId !== actor.userId)) {
    throw new AppError('TASK_NOT_FOUND');
  }
  return viewTask(actor, t);
}

/** `GET /api/v1/clients/:id/tasks` (3.11.3). */
export async function getClientTasks(actor: Actor, clientId: string) {
  const c = await prisma.client.findFirst({
    where: { id: clientId, segment: actor.segment, deletedAt: null },
    select: { id: true },
  });
  if (!c) throw new AppError('CLIENT_NOT_FOUND');
  const [open, recentDone, deal] = await Promise.all([
    prisma.task.findMany({
      where: { clientId, status: 'OPEN' },
      orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
    }),
    prisma.task.findMany({
      where: { clientId, status: 'DONE' },
      orderBy: [{ completedAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
      take: 10,
    }),
    prisma.deal.findFirst({
      where: { clientId, status: { in: ['UNSORTED', 'OPEN'] } },
      select: { primaryTaskId: true },
    }),
  ]);
  const v = await viewCtx([...open, ...recentDone], readsAll(actor));
  const primary = deal?.primaryTaskId ? open.find((t) => t.id === deal.primaryTaskId) : undefined;
  return {
    primaryTask: primary ? v(primary) : null,
    open: open.map((t) => v(t)),
    recentDone: recentDone.map((t) => v(t)),
  };
}
