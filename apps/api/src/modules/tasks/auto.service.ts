import {
  isContactTaskType,
  type AutoTaskCloseReason,
  type Segment,
  type TaskOrigin,
  type TaskStatus,
  type TaskType,
} from '@azauto/shared';
import { logger } from '../../lib/logger.js';
import { Prisma, prisma, withTx, type Tx } from '../../lib/prisma.js';
import {
  appendLine,
  cancelTasks,
  clearContactSlot,
  isDealOpen,
  lockDeals,
  lockTaskClient,
  afterTaskUpdate,
  insertTask,
  openDealOf,
  refreshPrimaryTasks,
  setContactTask,
  type AutoLine,
  type Opts,
  type TaskRow,
} from './core.js';
import { dayBounds } from './board.service.js';
import { resolveAutoTaskOwner } from './owner.js';
import { getAutoTaskKind, isCallTask, requireAutoTaskKind } from './registry.js';
import { emitDomain, emitTaskSocket } from './tasks.events.js';

/** Avtomatik vazifalar servisi (3.12, 3.13.1) va boshqa modullar uchun o'qish servislari (3.12.5). */

export interface UpsertAutoTaskInput {
  clientId: string;
  kind: string;
  dueAt: Date;
  line: { code: string; params?: Record<string, unknown> };
  text?: string;
  dealId?: string;
  ownerId?: string;
  actorType: 'AI' | 'SYSTEM';
  dedupeKey?: string;
  closeOnlyByCall?: boolean;
  preparedMessage?: string;
  meta?: Record<string, unknown>;
  source?: { ruleKey: string; firingId: string };
  onlyIf?: { noOpenTask?: boolean; noFutureManualTask?: boolean };
}

export type UpsertSkipReason =
  | 'CLIENT_DELETED'
  | 'CLIENT_BLOCKED'
  | 'HIDDEN_BUCKET'
  | 'DEDUP'
  | 'HAS_OPEN_TASK'
  | 'HAS_FUTURE_MANUAL_TASK'
  | 'MANUAL_WINS'
  | 'NO_OWNER';

export interface UpsertAutoTaskResult {
  task: TaskRow | null;
  action: 'CREATED' | 'MERGED' | 'UPDATED' | 'SKIPPED';
  skipReason?: UpsertSkipReason;
}

const skip = (skipReason: UpsertSkipReason, task: TaskRow | null = null): UpsertAutoTaskResult => ({
  task,
  action: 'SKIPPED',
  skipReason,
});

/** `upsertAutoTask` (3.12.1, S.3.4). Hammasi mijoz qulfi ostida. */
export async function upsertAutoTask(
  input: UpsertAutoTaskInput,
  opts: Opts = {},
): Promise<UpsertAutoTaskResult> {
  const def = requireAutoTaskKind(input.kind);
  return withTx(opts.tx, async (tx) => {
    // 1. Mijoz tekshiruvi.
    const client = await lockTaskClient(tx, input.clientId);
    if (!client || client.deletedAt) return skip('CLIENT_DELETED');
    if (client.isBlocked) return skip('CLIENT_BLOCKED');
    if (client.isHiddenNumberBucket) return skip('HIDDEN_BUCKET');

    // 2. Takrorlanmaslik.
    if (input.dedupeKey) {
      const k = await tx.taskDedupKey.findUnique({
        where: {
          clientId_kind_key: { clientId: client.id, kind: input.kind, key: input.dedupeKey },
        },
        select: { taskId: true },
      });
      if (k) return skip('DEDUP');
    }

    // 3. Shartlar.
    const now = new Date();
    if (input.onlyIf?.noOpenTask) {
      const open = await tx.task.findFirst({
        where: { clientId: client.id, status: 'OPEN' },
        select: { id: true },
      });
      if (open) return skip('HAS_OPEN_TASK');
    }
    if (input.onlyIf?.noFutureManualTask) {
      const manual = await tx.task.findFirst({
        where: { clientId: client.id, status: 'OPEN', origin: 'MANUAL', dueAt: { gt: now } },
        select: { id: true },
      });
      if (manual) return skip('HAS_FUTURE_MANUAL_TASK');
    }

    // 4. Egasi.
    const ownerId = input.ownerId ?? (await resolveAutoTaskOwner(client, { tx }));
    if (!ownerId) {
      logger.warn({ clientId: client.id, kind: input.kind }, 'upsertAutoTask: egasi topilmadi');
      return skip('NO_OWNER');
    }

    const line: AutoLine = {
      kind: input.kind,
      code: input.line.code,
      params: input.line.params ?? {},
      at: now.toISOString(),
    };
    const closeOnlyByCall = input.closeOnlyByCall ?? def.closeOn === 'CALL_ONLY';
    const meta = { ...(input.meta ?? {}), ...(input.source ? { source: input.source } : {}) };
    const dealId = input.dealId ?? (await openDealOf(tx, client.id))?.id ?? null;

    let result: UpsertAutoTaskResult;
    // 5. Tur bo'yicha yo'l.
    if (isContactTaskType(def.type) && dealId && (await isDealOpen(tx, dealId))) {
      const r = await setContactTask(
        {
          clientId: client.id,
          segment: client.segment,
          dealId,
          type: def.type as 'FOLLOW_UP' | 'REPLY',
          dueAt: input.dueAt,
          ownerId,
          ...(input.text !== undefined ? { text: input.text } : {}),
          origin: 'AUTO',
          actor: { type: input.actorType },
          auto: {
            kind: input.kind,
            line,
            createdByType: input.actorType,
            closeOnlyByCall,
            penaltyEligible: def.penaltyEligible,
            isRecontact: def.recontact,
            ...(input.preparedMessage ? { preparedMessage: input.preparedMessage } : {}),
            meta,
          },
        },
        { tx },
      );
      result =
        r.action === 'SKIPPED'
          ? skip('MANUAL_WINS', r.task)
          : { task: r.task, action: r.action === 'CREATED' ? 'CREATED' : 'UPDATED' };
    } else {
      await lockDeals(tx, [dealId]);
      const slot = def.slot
        ? await tx.task.findFirst({
            where: { clientId: client.id, status: 'OPEN', isAutoSlot: true },
          })
        : null;
      if (slot) {
        result = {
          task: await mergeIntoSlot(tx, slot, input, line, closeOnlyByCall, meta, dealId),
          action: 'MERGED',
        };
      } else {
        await clearContactSlot(tx, def.type, dealId, null, null);
        const task = await insertTask(tx, {
          segment: client.segment,
          clientId: client.id,
          dealId,
          ownerId,
          type: def.type,
          text: input.text ?? null,
          dueAt: input.dueAt,
          origin: 'AUTO',
          autoKind: input.kind,
          createdByType: input.actorType,
          isAutoSlot: def.slot,
          closeOnlyByCall,
          isRecontact: def.recontact,
          penaltyEligible: def.penaltyEligible,
          autoLines: [line],
          preparedMessage: input.preparedMessage ?? null,
          meta,
        });
        await refreshPrimaryTasks(tx, [dealId]);
        result = { task, action: 'CREATED' };
      }
    }

    // 2 (davomi). Kalit shu tranzaksiyada yoziladi.
    if (input.dedupeKey && result.task && result.action !== 'SKIPPED') {
      await tx.taskDedupKey.createMany({
        data: [
          { clientId: client.id, kind: input.kind, key: input.dedupeKey, taskId: result.task.id },
        ],
        skipDuplicates: true,
      });
    }
    return result;
  });
}

/** 3.12.2: mavjud slot vazifaga qo'shish (ID o'zgarmaydi). */
async function mergeIntoSlot(
  tx: Tx,
  slot: TaskRow,
  input: UpsertAutoTaskInput,
  line: AutoLine,
  closeOnlyByCall: boolean,
  meta: Record<string, unknown>,
  dealId: string | null,
): Promise<TaskRow> {
  const def = requireAutoTaskKind(input.kind);
  const oldCall = isCallTask(slot.autoKind, slot.closeOnlyByCall);
  const newCall = closeOnlyByCall || def.closeOn === 'CALL_ONLY';
  let autoKind: string | null;
  if (newCall && !oldCall) autoKind = input.kind;
  else if (oldCall && !newCall) autoKind = slot.autoKind;
  else autoKind = input.dueAt.getTime() < slot.dueAt.getTime() ? input.kind : slot.autoKind;
  const dueAt = input.dueAt.getTime() < slot.dueAt.getTime() ? input.dueAt : slot.dueAt;
  const dueChanged = dueAt.getTime() !== slot.dueAt.getTime();
  const next = await tx.task.update({
    where: { id: slot.id },
    data: {
      autoKind,
      dueAt,
      closeOnlyByCall: slot.closeOnlyByCall || closeOnlyByCall,
      penaltyEligible: slot.penaltyEligible || def.penaltyEligible,
      isRecontact: slot.isRecontact || def.recontact,
      autoLines: appendLine(slot.autoLines, line) as unknown as Prisma.InputJsonValue,
      ...(input.preparedMessage ? { preparedMessage: input.preparedMessage } : {}),
      ...(input.text !== undefined ? { text: input.text } : {}),
      ...(slot.dealId ? {} : dealId ? { dealId } : {}),
      ...(Object.keys(meta).length
        ? { meta: { ...(slot.meta as object), ...meta } as Prisma.InputJsonValue }
        : {}),
      ...(dueChanged ? { duePushSentAt: null } : {}),
      version: { increment: 1 },
    },
  });
  await afterTaskUpdate(tx, slot, next, false);
  await refreshPrimaryTasks(tx, [slot.dealId, next.dealId]);
  return next;
}

/** `closeAutoTask` (3.12.5): zanjirning oldingi qadamini yopish (`CANCELLED`). */
export async function closeAutoTask(
  target: { taskId: string } | { clientId: string; kind: string },
  reason: AutoTaskCloseReason,
  opts: Opts = {},
): Promise<{ closed: number }> {
  return withTx(opts.tx, async (tx) => {
    let clientId: string;
    if ('taskId' in target) {
      const t = await tx.task.findUnique({
        where: { id: target.taskId },
        select: { clientId: true },
      });
      if (!t) return { closed: 0 };
      clientId = t.clientId;
    } else {
      clientId = target.clientId;
    }
    await lockTaskClient(tx, clientId);
    const where: Prisma.TaskWhereInput =
      'taskId' in target
        ? { id: target.taskId, clientId, status: 'OPEN', origin: 'AUTO' }
        : { clientId, autoKind: target.kind, status: 'OPEN', origin: 'AUTO' };
    const ids = await tx.task.findMany({ where, select: { id: true, dealId: true } });
    await lockDeals(
      tx,
      ids.map((t) => t.dealId),
    );
    const closed = await cancelTasks(
      tx,
      ids.map((t) => t.id),
      reason,
    );
    await refreshPrimaryTasks(
      tx,
      closed.map((t) => t.dealId),
    );
    return { closed: closed.length };
  });
}

/**
 * `closeAutoTasksOnContact` (3.13.1): xodim yozdi (`MESSAGE`) yoki gaplashdi (`CALL`).
 * Faqat `at` dan oldin yaratilgan avtomatik vazifalar; `MESSAGE` qo'ng'iroq vazifasini yopmaydi.
 */
export async function closeAutoTasksOnContact(
  input: { clientId: string; via: 'MESSAGE' | 'CALL'; at: Date; userId: string | null },
  opts: Opts = {},
): Promise<{ closed: number }> {
  return withTx(opts.tx, async (tx) => {
    const client = await lockTaskClient(tx, input.clientId);
    if (!client) return { closed: 0 };
    const open = await tx.task.findMany({
      where: {
        clientId: input.clientId,
        status: 'OPEN',
        origin: 'AUTO',
        createdAt: { lt: input.at },
      },
      orderBy: { id: 'asc' },
    });
    const targets = open.filter((t) => {
      const def = getAutoTaskKind(t.autoKind);
      if (!def || def.closeOn === 'NONE') return false;
      if (input.via === 'MESSAGE' && isCallTask(t.autoKind, t.closeOnlyByCall)) return false;
      return true;
    });
    if (!targets.length) return { closed: 0 };
    await lockDeals(
      tx,
      targets.map((t) => t.dealId),
    );
    const reason = input.via === 'CALL' ? 'CALL_TALKED' : 'STAFF_CONTACTED';
    const { count } = await tx.task.updateMany({
      where: { id: { in: targets.map((t) => t.id) }, status: 'OPEN' },
      data: {
        status: 'DONE',
        completedAt: input.at,
        closedByType: 'SYSTEM',
        closedById: input.userId,
        closeReason: reason,
        version: { increment: 1 },
      },
    });
    for (const t of targets) {
      await emitDomain(tx, 'task.completed', {
        taskId: t.id,
        clientId: t.clientId,
        dealId: t.dealId,
        type: t.type,
        result: null,
        comment: null,
        closedByType: 'SYSTEM',
        closedById: input.userId,
        closeReason: reason,
      });
      emitTaskSocket(tx, 'task.completed', { ...t, status: 'DONE' }, t);
    }
    await refreshPrimaryTasks(
      tx,
      targets.map((t) => t.dealId),
    );
    return { closed: count };
  });
}

// --- O'qish servislari (3.12.5) ---

export async function getTask(taskId: string): Promise<TaskRow | null> {
  return prisma.task.findUnique({ where: { id: taskId } });
}

/** `getClientTaskState` (3.12.5): bitta so'rov (mijozning ochiq vazifalari kichik to'plam). */
export async function getClientTaskState(clientId: string, opts: Opts = {}) {
  const open = await (opts.tx ?? prisma).task.findMany({
    where: { clientId, status: 'OPEN' },
    orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
  });
  const now = Date.now();
  return {
    hasOpenTask: open.length > 0,
    hasFutureManualTask: open.some((t) => t.origin === 'MANUAL' && t.dueAt.getTime() > now),
    autoSlotTask: open.find((t) => t.isAutoSlot) ?? null,
    contactTask: open.find((t) => isContactTaskType(t.type)) ?? null,
    recontactTaskChangedByUser: open.some((t) => t.isRecontact && !!t.dueChangedByUserAt),
  };
}

/** `updateTaskMeta` (3.12.5): `meta || patch` (JSONB), bitta so'rov. */
export async function updateTaskMeta(
  taskId: string,
  patch: Record<string, unknown>,
  opts: Opts = {},
): Promise<void> {
  await (opts.tx ?? prisma).$executeRaw`
    UPDATE "Task" SET meta = meta || ${JSON.stringify(patch)}::jsonb, "updatedAt" = now()
    WHERE id = ${taskId}::uuid`;
}

/** `markEscalated` (3.12.5): `escalatedAt = now` bir marta. Qatorlar `id` tartibida qulflanadi. */
export async function markEscalated(taskIds: string[]): Promise<{ marked: number }> {
  if (!taskIds.length) return { marked: 0 };
  const marked = await prisma.$executeRaw`
    UPDATE "Task" SET "escalatedAt" = now(), "updatedAt" = now()
    WHERE id IN (SELECT id FROM "Task" WHERE id = ANY(${taskIds}::uuid[])
      AND "escalatedAt" IS NULL ORDER BY id FOR UPDATE)`;
  return { marked };
}

export interface TaskBrief {
  id: string;
  clientId: string;
  clientName: string;
  clientNumber: number;
  dealId: string | null;
  ownerId: string;
  type: TaskType;
  text: string | null;
  autoLines: AutoLine[];
  autoKind: string | null;
  origin: TaskOrigin;
  status: TaskStatus;
  dueAt: Date;
  createdAt: Date;
  meta: Record<string, unknown>;
}

const BRIEF = Prisma.sql`t.id, t."clientId", cl.name AS "clientName", cl.number AS "clientNumber",
  t."dealId", t."ownerId", t.type::text AS type, t.text, t."autoLines", t."autoKind",
  t.origin::text AS origin, t.status::text AS status, t."dueAt", t."createdAt", t.meta`;

/** `listTasksForDigest` (3.12.5): ertalabki ro'yxat (6, 9-modul). */
export async function listTasksForDigest(
  userId: string,
  limits: { today: number; overdue: number } = { today: 8, overdue: 5 },
  now = new Date(),
): Promise<{ today: TaskBrief[]; overdue: TaskBrief[] }> {
  const { tomorrowStart } = await dayBounds(now);
  const base = Prisma.sql`t."ownerId" = ${userId}::uuid AND t.status = 'OPEN'
    AND cl."deletedAt" IS NULL`;
  const [overdue, today] = await Promise.all([
    prisma.$queryRaw<
      TaskBrief[]
    >`SELECT ${BRIEF} FROM "Task" t JOIN "Client" cl ON cl.id = t."clientId"
      WHERE ${base} AND t."dueAt" < ${now} ORDER BY t."dueAt", t.id LIMIT ${limits.overdue}`,
    prisma.$queryRaw<
      TaskBrief[]
    >`SELECT ${BRIEF} FROM "Task" t JOIN "Client" cl ON cl.id = t."clientId"
      WHERE ${base} AND t."dueAt" >= ${now} AND t."dueAt" < ${tomorrowStart}
      ORDER BY t."dueAt", t.id LIMIT ${limits.today}`,
  ]);
  return { today, overdue };
}

/** `listOpenTasksSummary` (3.12.5, 9-modul): xodimlar bo'yicha ochiq va muddati o'tgan. */
export async function listOpenTasksSummary(
  o: { segment?: Segment } = {},
): Promise<{ byOwner: Array<{ userId: string; open: number; overdue: number }> }> {
  const seg = o.segment ? Prisma.sql`AND t.segment = ${o.segment}::"Segment"` : Prisma.empty;
  const byOwner = await prisma.$queryRaw<Array<{ userId: string; open: number; overdue: number }>>`
    SELECT t."ownerId" AS "userId", count(*)::int AS open,
      (count(*) FILTER (WHERE t."dueAt" < now()))::int AS overdue
    FROM "Task" t JOIN "Client" cl ON cl.id = t."clientId"
    WHERE t.status = 'OPEN' AND cl."deletedAt" IS NULL ${seg}
    GROUP BY t."ownerId" ORDER BY t."ownerId"`;
  return { byOwner };
}

/** `listDueAutoTasks` (3.12.5): eslatma SMS zaxirasi (6-modul). */
export async function listDueAutoTasks(input: {
  kind: string;
  dueFrom: Date;
  dueTo: Date;
  limit: number;
}): Promise<TaskBrief[]> {
  return prisma.$queryRaw<TaskBrief[]>`
    SELECT ${BRIEF} FROM "Task" t JOIN "Client" cl ON cl.id = t."clientId"
    WHERE t.status = 'OPEN' AND t.origin = 'AUTO' AND t."autoKind" = ${input.kind}
      AND t."dueAt" >= ${input.dueFrom} AND t."dueAt" < ${input.dueTo} AND cl."deletedAt" IS NULL
    ORDER BY t."dueAt", t.id LIMIT ${input.limit}`;
}

/** `getPenaltyTaskCandidates` (3.15.2, 5-modul). */
export async function getPenaltyTaskCandidates(input: {
  ownerIds: string[];
  dueFrom: Date;
  dueTo: Date;
}) {
  if (!input.ownerIds.length) return [];
  return prisma.$queryRaw<
    Array<{
      id: string;
      clientId: string;
      clientName: string;
      ownerId: string;
      dueAt: Date;
      status: 'OPEN' | 'DONE';
      completedAt: Date | null;
      autoKind: string | null;
      origin: TaskOrigin;
    }>
  >`
    SELECT t.id, t."clientId", cl.name AS "clientName", t."ownerId", t."dueAt",
      t.status::text AS status, t."completedAt", t."autoKind", t.origin::text AS origin
    FROM "Task" t JOIN "Client" cl ON cl.id = t."clientId"
    WHERE t."ownerId" = ANY(${input.ownerIds}::uuid[]) AND t."penaltyEligible"
      AND t."dueAt" >= ${input.dueFrom} AND t."dueAt" < ${input.dueTo}
      AND (t.status = 'OPEN' OR (t.status = 'DONE' AND t."completedAt" IS NOT NULL))
    ORDER BY t."ownerId", t."dueAt", t.id`;
}
