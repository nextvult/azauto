import {
  isContactTaskType,
  PRIMARY_TASK_TYPES,
  ROLE_PERMISSIONS,
  ROLE_SEGMENT,
  type ActorType,
  type Segment,
  type TaskCloseReason,
  type TaskOrigin,
  type TaskType,
} from '@azauto/shared';
import { actorRefOf, isUserActor, type ServiceActor } from '../../lib/actor.js';
import { prisma, type Db, type Prisma, type Tx } from '../../lib/prisma.js';
import { recordClientEvent, setClientPause } from '../clients/clients.service.js';
import { getDealById, setDealPrimaryTask } from '../deals/deals.service.js';
import { getAutoTaskKind } from './registry.js';
import { emitDomain, emitTaskSocket } from './tasks.events.js';

/**
 * 3-modul yadrosi: qulflar (3.2.7, 2.24 33-qaror), asosiy vazifa (3.11), «bitta murojaatga bitta
 * aloqa vazifasi» (3.7.3), yozish va hodisa yordamchilari.
 *
 * Qulf tartibi hamma joyda: `Client` (`FOR NO KEY UPDATE`) → `Deal` → `Task`. Bir mijoz vazifalarini
 * o'zgartiradigan har tranzaksiya avval mijoz qatorini qulflaydi, shuning uchun bir mijoz bo'yicha
 * amallar ketma-ket bajariladi va 2-modul (xabar) hamda 1-modul (murojaat) bilan deadlock bo'lmaydi.
 */

export type Opts = { tx?: Tx };
export type TaskRow = Prisma.TaskGetPayload<object>;

export const OPEN_DEAL_STATUSES = ['UNSORTED', 'OPEN'] as const;

export interface AutoLine {
  kind: string;
  code: string;
  params: Record<string, unknown>;
  at: string;
}

export interface LockedClient {
  id: string;
  number: number;
  name: string;
  segment: Segment;
  ownerId: string | null;
  deletedAt: Date | null;
  isBlocked: boolean;
  isHiddenNumberBucket: boolean;
}

/** Mijoz qatori qulfi (`FOR NO KEY UPDATE`) va kerakli maydonlar. Topilmasa `null`. */
export async function lockTaskClient(tx: Tx, clientId: string): Promise<LockedClient | null> {
  const rows = await tx.$queryRaw<LockedClient[]>`
    SELECT id, number, name, segment::text AS segment, "ownerId", "deletedAt", "isBlocked",
      "isHiddenNumberBucket"
    FROM "Client" WHERE id = ${clientId}::uuid FOR NO KEY UPDATE`;
  return rows[0] ?? null;
}

/** Bir nechta mijoz qulfi: doim `id` tartibida (deadlock bo'lmasligi uchun). */
export async function lockTaskClients(tx: Tx, clientIds: string[]): Promise<LockedClient[]> {
  const ids = [...new Set(clientIds)].sort();
  if (!ids.length) return [];
  return tx.$queryRaw<LockedClient[]>`
    SELECT id, number, name, segment::text AS segment, "ownerId", "deletedAt", "isBlocked",
      "isHiddenNumberBucket"
    FROM "Client" WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR NO KEY UPDATE`;
}

/** Murojaat qatorlari qulfi (mijoz qulfidan keyin, `id` tartibida). */
export async function lockDeals(tx: Tx, dealIds: Array<string | null | undefined>): Promise<void> {
  const ids = [...new Set(dealIds.filter((d): d is string => !!d))].sort();
  if (!ids.length) return;
  await tx.$queryRaw`SELECT id FROM "Deal" WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR NO KEY UPDATE`;
}

/** Mijozning ochiq murojaati (3.2.5: `UNSORTED` yoki `OPEN`). */
export async function openDealOf(db: Db, clientId: string): Promise<{ id: string } | null> {
  return db.deal.findFirst({
    where: { clientId, status: { in: [...OPEN_DEAL_STATUSES] } },
    select: { id: true },
  });
}

export async function isDealOpen(db: Db, dealId: string | null): Promise<boolean> {
  if (!dealId) return false;
  const d = await db.deal.findUnique({ where: { id: dealId }, select: { status: true } });
  return !!d && (OPEN_DEAL_STATUSES as readonly string[]).includes(d.status);
}

/** 3.5.2: faol, CRM roli; admin bo'lmasa roli mijoz segmentiga mos. */
export async function isValidTaskOwner(db: Db, userId: string, segment: Segment): Promise<boolean> {
  const u = await db.user.findFirst({
    where: { id: userId, isActive: true, deletedAt: null },
    select: { role: true },
  });
  if (!u) return false;
  return ROLE_SEGMENT[u.role] === segment || ROLE_PERMISSIONS[u.role].has('tasks.readAll');
}

// --- Asosiy vazifa (3.11.2) ---

/**
 * Murojaatning asosiy vazifasini topadi va qiymat o'zgargan bo'lsagina 1-modul
 * `setDealPrimaryTask` ni chaqiradi. Hammasi chaqiruvchi tranzaksiyasida.
 */
export async function refreshPrimaryTask(dealId: string, opts: Opts = {}): Promise<void> {
  const db = opts.tx ?? prisma;
  const [top] = await db.$queryRaw<Array<{ id: string; dueAt: Date }>>`
    SELECT id, "dueAt" FROM "Task"
    WHERE "dealId" = ${dealId}::uuid AND status = 'OPEN'
      AND type = ANY(${[...PRIMARY_TASK_TYPES]}::"TaskType"[])
    ORDER BY "dueAt", id LIMIT 1`;
  const deal = await getDealById(dealId, opts);
  if (!deal) return;
  const same =
    (deal.primaryTaskId ?? null) === (top?.id ?? null) &&
    (deal.primaryTaskDueAt?.getTime() ?? null) === (top?.dueAt.getTime() ?? null);
  if (same) return;
  await setDealPrimaryTask(dealId, top ? { taskId: top.id, dueAt: top.dueAt } : null, opts);
}

export async function refreshPrimaryTasks(
  tx: Tx,
  dealIds: Array<string | null | undefined>,
): Promise<void> {
  for (const id of [...new Set(dealIds.filter((d): d is string => !!d))].sort()) {
    await refreshPrimaryTask(id, { tx });
  }
}

// --- Ko'rinish (3.6.7) ---

export interface TaskViewCtx {
  client?: { id: string; number: number; name: string } | null;
  owner?: { id: string; name: string } | null;
  now?: Date;
  detail?: boolean;
}

export function taskView(t: TaskRow, ctx: TaskViewCtx = {}) {
  const now = ctx.now ?? new Date();
  return {
    id: t.id,
    type: t.type,
    text: t.text,
    autoLines: t.autoLines as unknown as AutoLine[],
    hasPreparedMessage: !!t.preparedMessage,
    ...(ctx.detail ? { preparedMessage: t.preparedMessage, segment: t.segment } : {}),
    dueAt: t.dueAt,
    isOverdue: t.status === 'OPEN' && t.dueAt.getTime() < now.getTime(),
    status: t.status,
    origin: t.origin,
    autoKind: t.autoKind,
    actions: getAutoTaskKind(t.autoKind)?.actions ?? [],
    closeOnlyByCall: t.closeOnlyByCall,
    isRecontact: t.isRecontact,
    client: ctx.client ?? { id: t.clientId },
    dealId: t.dealId,
    ...(ctx.owner !== undefined ? { owner: ctx.owner } : {}),
    result: t.result,
    resultComment: t.resultComment,
    completedAt: t.completedAt,
    cancelledAt: t.cancelledAt,
    closeReason: t.closeReason,
    createdAt: t.createdAt,
    version: t.version,
  };
}

export type TaskView = ReturnType<typeof taskView>;

// --- Yozish yordamchilari ---

export interface NewTask {
  segment: Segment;
  clientId: string;
  dealId: string | null;
  ownerId: string;
  type: TaskType;
  text?: string | null;
  dueAt: Date;
  origin: TaskOrigin;
  autoKind?: string | null;
  createdByType: ActorType;
  createdById?: string | null;
  isAutoSlot?: boolean;
  closeOnlyByCall?: boolean;
  isRecontact?: boolean;
  penaltyEligible: boolean;
  sourceMessageId?: string | null;
  autoLines?: AutoLine[];
  preparedMessage?: string | null;
  meta?: Record<string, unknown>;
}

export async function insertTask(tx: Tx, t: NewTask): Promise<TaskRow> {
  const row = await tx.task.create({
    data: {
      segment: t.segment,
      clientId: t.clientId,
      dealId: t.dealId,
      ownerId: t.ownerId,
      type: t.type,
      text: t.text ?? null,
      dueAt: t.dueAt,
      origin: t.origin,
      autoKind: t.autoKind ?? null,
      createdByType: t.createdByType,
      createdById: t.createdById ?? null,
      isAutoSlot: t.isAutoSlot ?? false,
      closeOnlyByCall: t.closeOnlyByCall ?? false,
      isRecontact: t.isRecontact ?? false,
      penaltyEligible: t.penaltyEligible,
      sourceMessageId: t.sourceMessageId ?? null,
      autoLines: (t.autoLines ?? []) as unknown as Prisma.InputJsonValue,
      preparedMessage: t.preparedMessage ?? null,
      meta: (t.meta ?? {}) as Prisma.InputJsonValue,
    },
  });
  await emitDomain(tx, 'task.created', {
    taskId: row.id,
    clientId: row.clientId,
    dealId: row.dealId,
    ownerId: row.ownerId,
    type: row.type,
    origin: row.origin,
    autoKind: row.autoKind,
    dueAt: row.dueAt.toISOString(),
  });
  emitTaskSocket(tx, 'task.created', row);
  return row;
}

/** O'zgarishlar (hodisa uchun) va socket. `prev` — yangilanishdan oldingi qator. */
export async function afterTaskUpdate(
  tx: Tx,
  prev: TaskRow,
  next: TaskRow,
  byUser: boolean,
): Promise<void> {
  const changes: {
    dueAt?: string;
    ownerId?: string;
    type?: TaskType;
    origin?: TaskOrigin;
  } = {};
  if (prev.dueAt.getTime() !== next.dueAt.getTime()) changes.dueAt = next.dueAt.toISOString();
  if (prev.ownerId !== next.ownerId) changes.ownerId = next.ownerId;
  if (prev.type !== next.type) changes.type = next.type;
  if (prev.origin !== next.origin) changes.origin = next.origin;
  await emitDomain(tx, 'task.updated', {
    taskId: next.id,
    clientId: next.clientId,
    changes,
    byUser,
  });
  emitTaskSocket(tx, 'task.updated', next, prev);
}

/**
 * Tizim bekor qilishi (3.3.1). Faqat hozir `OPEN` bo'lganlari bekor qilinadi; bekor qilinganlar
 * qaytariladi. Asosiy vazifani chaqiruvchi qayta hisoblaydi.
 */
export async function cancelTasks(
  tx: Tx,
  ids: string[],
  reason: TaskCloseReason,
  closedById: string | null = null,
): Promise<TaskRow[]> {
  if (!ids.length) return [];
  const before = await tx.task.findMany({
    where: { id: { in: ids }, status: 'OPEN' },
    orderBy: { id: 'asc' },
  });
  if (!before.length) return [];
  const now = new Date();
  await tx.task.updateMany({
    where: { id: { in: before.map((t) => t.id) }, status: 'OPEN' },
    data: {
      status: 'CANCELLED',
      cancelledAt: now,
      closedByType: 'SYSTEM',
      closedById,
      closeReason: reason,
      version: { increment: 1 },
    },
  });
  for (const t of before) {
    await emitDomain(tx, 'task.cancelled', {
      taskId: t.id,
      clientId: t.clientId,
      dealId: t.dealId,
      closeReason: reason,
    });
    emitTaskSocket(tx, 'task.cancelled', { ...t, status: 'CANCELLED' }, t);
  }
  return before.map((t) => ({
    ...t,
    status: 'CANCELLED' as const,
    cancelledAt: now,
    closeReason: reason,
  }));
}

/**
 * Yopiq murojaatda `setContactTask` ishlamaydi (pauza qo'yilmaydi), lekin bazadagi noyob indeks
 * murojaat holatiga qaramaydi: bitta murojaatda bitta ochiq aloqa vazifasi. Shuning uchun
 * yozishdan oldin eskisi «takror — olib tashlandi» deb yopiladi (aks holda `P2002` → 500).
 * Chaqiruvchi mijoz va murojaat qulfini olgan.
 */
export async function clearContactSlot(
  tx: Tx,
  type: string,
  dealId: string | null,
  exceptTaskId: string | null,
  closedById: string | null,
): Promise<void> {
  if (!dealId || !isContactTaskType(type)) return;
  const others = await tx.task.findMany({
    where: {
      dealId,
      status: 'OPEN',
      type: { in: ['FOLLOW_UP', 'REPLY'] },
      ...(exceptTaskId ? { id: { not: exceptTaskId } } : {}),
    },
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  await cancelTasks(
    tx,
    others.map((t) => t.id),
    'DUPLICATE',
    closedById,
  );
}

/** 3.7.1/3.7.2: tarix `task.due_set { taskId, type, from, to }`. */
export async function recordDueSet(
  tx: Tx,
  t: { id: string; clientId: string; dealId: string | null; type: TaskType },
  from: Date | null,
  to: Date,
  actor: ServiceActor,
): Promise<void> {
  await recordClientEvent(
    {
      clientId: t.clientId,
      dealId: t.dealId,
      actor: actorRefOf(actor),
      type: 'task.due_set',
      data: { taskId: t.id, type: t.type, from: from?.toISOString() ?? null, to: to.toISOString() },
    },
    { tx },
  );
}

export function actorTypeOf(a: ServiceActor): ActorType {
  return isUserActor(a) ? 'USER' : a.type;
}

export function actorUserId(a: ServiceActor): string | null {
  return isUserActor(a) ? a.userId : (a.userId ?? null);
}

// --- 3.7.3 «Bitta murojaatga bitta aloqa vazifasi» ---

export interface ContactTaskInput {
  clientId: string;
  segment: Segment;
  dealId: string;
  type: 'FOLLOW_UP' | 'REPLY';
  dueAt: Date;
  ownerId: string;
  /** `true` bo'lsa mavjud vazifaning mas'uli saqlanadi (`ownerId` faqat yangi vazifa uchun). */
  preserveOwner?: boolean;
  /** `undefined` — mavjud matn o'zgarmaydi. */
  text?: string | null;
  origin: TaskOrigin;
  actor: ServiceActor;
  editingTaskId?: string;
  sourceMessageId?: string | null;
  /** `origin = AUTO` bo'lsa: avtomatik vazifa maydonlari (3.12.1, 6-qadam). */
  auto?: {
    kind: string;
    line: AutoLine;
    createdByType: ActorType;
    closeOnlyByCall: boolean;
    penaltyEligible: boolean;
    isRecontact: boolean;
    preparedMessage?: string;
    meta?: Record<string, unknown>;
  };
}

export interface ContactTaskResult {
  task: TaskRow | null;
  action: 'CREATED' | 'UPDATED' | 'SKIPPED';
  prev: TaskRow | null;
}

const MANUAL_EDIT = { origin: 'MANUAL' as const, penaltyEligible: true, isAutoSlot: false };

export function appendLine(lines: unknown, line: AutoLine): AutoLine[] {
  const list = Array.isArray(lines) ? (lines as AutoLine[]) : [];
  const key = (l: AutoLine) => `${l.code}|${JSON.stringify(l.params ?? {})}`;
  if (list.some((l) => key(l) === key(line))) return list;
  return [...list, line];
}

/**
 * `setContactTask` (3.7.3). Chaqiruvchi tur aloqa turi va murojaat ochiq ekanini tekshirgan.
 * Mijoz qulfi shu yerda ham olinadi (tranzaksiyada takroriy qulf zararsiz).
 */
export async function setContactTask(
  input: ContactTaskInput,
  opts: { tx: Tx },
): Promise<ContactTaskResult> {
  const { tx } = opts;
  await lockTaskClient(tx, input.clientId);
  await lockDeals(tx, [input.dealId]);
  const existing = await tx.task.findMany({
    where: {
      dealId: input.dealId,
      status: 'OPEN',
      type: { in: ['FOLLOW_UP', 'REPLY'] },
      ...(input.editingTaskId ? { id: { not: input.editingTaskId } } : {}),
    },
    orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
  });
  // Bir nechta bo'lsa (bazada bo'lmaydi, lekin) avval qo'lda qo'yilgani qoladi.
  existing.sort((a, b) => Number(b.origin === 'MANUAL') - Number(a.origin === 'MANUAL'));
  const editing = input.editingTaskId
    ? await tx.task.findUnique({ where: { id: input.editingTaskId } })
    : null;
  const keep = editing ?? existing[0] ?? null;

  // 4. Avtomatika qo'lda qo'yilgan sanani o'zgartirmaydi.
  if (input.origin === 'AUTO' && keep && keep.origin === 'MANUAL') {
    return { task: keep, action: 'SKIPPED', prev: keep };
  }

  // 3. Ortiqchalari — «takror — olib tashlandi».
  const extras = existing.filter((t) => t.id !== keep?.id);
  await cancelTasks(
    tx,
    extras.map((t) => t.id),
    'DUPLICATE',
    actorUserId(input.actor),
  );

  let task: TaskRow;
  let action: ContactTaskResult['action'];
  const now = new Date();
  if (keep) {
    const dueChanged = keep.dueAt.getTime() !== input.dueAt.getTime();
    const data: Prisma.TaskUncheckedUpdateInput = {
      type: input.type,
      dueAt: input.dueAt,
      ...(input.preserveOwner ? {} : { ownerId: input.ownerId }),
      ...(input.text !== undefined ? { text: input.text } : {}),
      ...(dueChanged ? { duePushSentAt: null } : {}),
      ...(input.sourceMessageId ? { sourceMessageId: input.sourceMessageId } : {}),
      version: { increment: 1 },
    };
    if (input.origin === 'MANUAL') {
      Object.assign(data, MANUAL_EDIT, dueChanged ? { dueChangedByUserAt: now } : {});
    } else if (input.auto) {
      Object.assign(data, {
        origin: 'AUTO',
        autoKind: input.auto.kind,
        closeOnlyByCall: keep.closeOnlyByCall || input.auto.closeOnlyByCall,
        penaltyEligible: keep.penaltyEligible || input.auto.penaltyEligible,
        isRecontact: keep.isRecontact || input.auto.isRecontact,
        autoLines: appendLine(keep.autoLines, input.auto.line) as unknown as Prisma.InputJsonValue,
        ...(input.auto.preparedMessage ? { preparedMessage: input.auto.preparedMessage } : {}),
        ...(input.auto.meta
          ? { meta: { ...(keep.meta as object), ...input.auto.meta } as Prisma.InputJsonValue }
          : {}),
      });
    }
    task = await tx.task.update({ where: { id: keep.id }, data });
    action = 'UPDATED';
    await afterTaskUpdate(tx, keep, task, input.origin === 'MANUAL' && isUserActor(input.actor));
  } else {
    task = await insertTask(tx, {
      segment: input.segment,
      clientId: input.clientId,
      dealId: input.dealId,
      ownerId: input.ownerId,
      type: input.type,
      text: input.text ?? null,
      dueAt: input.dueAt,
      origin: input.origin,
      createdByType: input.auto?.createdByType ?? actorTypeOf(input.actor),
      createdById: input.origin === 'MANUAL' ? actorUserId(input.actor) : null,
      sourceMessageId: input.sourceMessageId ?? null,
      ...(input.auto
        ? {
            autoKind: input.auto.kind,
            closeOnlyByCall: input.auto.closeOnlyByCall,
            penaltyEligible: input.auto.penaltyEligible,
            isRecontact: input.auto.isRecontact,
            autoLines: [input.auto.line],
            preparedMessage: input.auto.preparedMessage ?? null,
            meta: input.auto.meta ?? {},
          }
        : { penaltyEligible: true }),
    });
    action = 'CREATED';
  }

  // 6. Qo'lda qo'yilgan aloqa sanasi — mijoz pauzasi («Kelishilgan aloqa sanasi»).
  if (input.origin === 'MANUAL') {
    await setClientPause(input.clientId, input.dueAt, 'AGREED_CONTACT', { tx });
  }
  // 7. Asosiy vazifa.
  await refreshPrimaryTasks(tx, [input.dealId, editing?.dealId]);
  return { task, action, prev: keep };
}
