import { CONTACT_TASK_TYPES, isContactTaskType, type Segment } from '@azauto/shared';
import { logger } from '../../lib/logger.js';
import { Prisma, prisma, transaction, withTx, type Tx } from '../../lib/prisma.js';
import type { ClientMergeContext } from '../clients/merge.service.js';
import { getSetting } from '../settings/settings.service.js';
import {
  afterTaskUpdate,
  appendLine,
  cancelTasks,
  isValidTaskOwner,
  lockDeals,
  lockTaskClient,
  lockTaskClients,
  OPEN_DEAL_STATUSES,
  refreshPrimaryTasks,
  type AutoLine,
  type TaskRow,
} from './core.js';
import { resolveAutoTaskOwner } from './owner.js';
import { getAutoTaskKind, isCallTask, listAutoTaskKinds } from './registry.js';

/** 1-modul hodisalariga reaksiya (3.13.3, 3.14), merge hook (3.14.1). */

const closesOnDeal = (t: TaskRow) =>
  isContactTaskType(t.type) ||
  (t.origin === 'AUTO' && (getAutoTaskKind(t.autoKind)?.closeOn ?? 'NONE') !== 'NONE');

async function setOwner(tx: Tx, t: TaskRow, ownerId: string): Promise<void> {
  if (t.ownerId === ownerId) return;
  const next = await tx.task.update({
    where: { id: t.id },
    data: { ownerId, version: { increment: 1 } },
  });
  await afterTaskUpdate(tx, t, next, false);
}

// --- client.assigned (sync, 3.13.3) ---

export async function onClientAssigned(
  p: { clientIds: string[]; from: string | null; to: string | null },
  tx?: Tx,
): Promise<void> {
  await withTx(tx, async (tx) => {
    const clients = await lockTaskClients(tx, p.clientIds);
    for (const c of clients) {
      const open = await tx.task.findMany({
        where: { clientId: c.id, status: 'OPEN' },
        orderBy: { id: 'asc' },
      });
      for (const t of open) {
        if (p.to) {
          // Eski mas'ulniki va avtomatik vazifalar (xavfsizlik to'ri qoidasi) yangi mas'ulga.
          if ((p.from && t.ownerId === p.from) || t.origin === 'AUTO') await setOwner(tx, t, p.to);
        } else if (t.origin === 'AUTO') {
          const owner = await resolveAutoTaskOwner({ id: c.id, segment: c.segment }, { tx });
          if (owner) await setOwner(tx, t, owner);
        }
      }
    }
  });
}

// --- client.segment_moved (sync) ---

export async function onSegmentMoved(
  p: { clientId: string; to: Segment; ownerId: string | null },
  tx?: Tx,
): Promise<void> {
  await withTx(tx, async (tx) => {
    const c = await lockTaskClient(tx, p.clientId);
    if (!c) return;
    await tx.task.updateMany({ where: { clientId: p.clientId }, data: { segment: p.to } });
    const open = await tx.task.findMany({
      where: { clientId: p.clientId, status: 'OPEN' },
      orderBy: { id: 'asc' },
    });
    for (const t of open) {
      if (p.ownerId) {
        await setOwner(tx, t, p.ownerId);
      } else if (!(await isValidTaskOwner(tx, t.ownerId, p.to))) {
        const owner = await resolveAutoTaskOwner({ id: p.clientId, segment: p.to }, { tx });
        if (owner) await setOwner(tx, t, owner);
      }
    }
  });
}

// --- client.trashed / client.restored ---

export async function onClientTrashed(clientId: string): Promise<number> {
  return transaction(async (tx) => {
    const c = await lockTaskClient(tx, clientId);
    // Tiklangan bo'lsa (hodisa kechikib keldi) — tegilmaydi.
    if (!c?.deletedAt) return 0;
    const open = await tx.task.findMany({
      where: { clientId, status: 'OPEN' },
      select: { id: true, dealId: true },
    });
    await lockDeals(
      tx,
      open.map((t) => t.dealId),
    );
    const closed = await cancelTasks(
      tx,
      open.map((t) => t.id),
      'CLIENT_TRASHED',
    );
    await refreshPrimaryTasks(
      tx,
      closed.map((t) => t.dealId),
    );
    return closed.length;
  });
}

/** 3.14: faqat `MANUAL` vazifalar qayta ochiladi; aloqa vazifasi bilan ziddiyat bo'lsa — yo'q. */
export async function onClientRestored(clientId: string): Promise<number> {
  return transaction(async (tx) => {
    const c = await lockTaskClient(tx, clientId);
    if (!c || c.deletedAt) return 0;
    const tasks = await tx.task.findMany({
      where: { clientId, status: 'CANCELLED', closeReason: 'CLIENT_TRASHED', origin: 'MANUAL' },
      orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
    });
    if (!tasks.length) return 0;
    await lockDeals(
      tx,
      tasks.map((t) => t.dealId),
    );
    const deals = new Map(
      (
        await tx.deal.findMany({
          where: { id: { in: tasks.map((t) => t.dealId).filter((d): d is string => !!d) } },
          select: { id: true, status: true },
        })
      ).map((d) => [d.id, d.status as string]),
    );
    const busy = new Set(
      (
        await tx.task.findMany({
          where: { clientId, status: 'OPEN', type: { in: [...CONTACT_TASK_TYPES] } },
          select: { dealId: true },
        })
      ).map((t) => t.dealId),
    );
    let n = 0;
    for (const t of tasks) {
      if (isContactTaskType(t.type)) {
        const st = t.dealId ? deals.get(t.dealId) : undefined;
        if (!t.dealId || !st || !(OPEN_DEAL_STATUSES as readonly string[]).includes(st)) continue;
        if (busy.has(t.dealId)) continue;
        busy.add(t.dealId);
      }
      const next = await tx.task.update({
        where: { id: t.id },
        data: {
          status: 'OPEN',
          cancelledAt: null,
          closeReason: null,
          closedByType: null,
          closedById: null,
          version: { increment: 1 },
        },
      });
      await afterTaskUpdate(tx, t, next, false);
      n++;
    }
    await refreshPrimaryTasks(
      tx,
      tasks.map((t) => t.dealId),
    );
    return n;
  });
}

// --- deal.closed ---

export async function onDealClosed(p: { dealId: string; clientId: string }): Promise<number> {
  return transaction(async (tx) => {
    const deal = await tx.deal.findUnique({
      where: { id: p.dealId },
      select: { clientId: true },
    });
    if (!deal) return 0;
    await lockTaskClient(tx, deal.clientId);
    await lockDeals(tx, [p.dealId]);
    const d = await tx.deal.findUnique({ where: { id: p.dealId }, select: { status: true } });
    // Qayta ochilgan bo'lsa (hodisa kechikib keldi) — tegilmaydi.
    if (!d || (OPEN_DEAL_STATUSES as readonly string[]).includes(d.status)) return 0;
    const open = await tx.task.findMany({ where: { dealId: p.dealId, status: 'OPEN' } });
    const closed = await cancelTasks(
      tx,
      open.filter(closesOnDeal).map((t) => t.id),
      'DEAL_CLOSED',
    );
    await refreshPrimaryTasks(tx, [p.dealId]);
    return closed.length;
  });
}

// --- Merge hook (3.14.1) ---

export async function mergeTasksHook(ctx: ClientMergeContext): Promise<void> {
  const { tx, primaryId, secondaryId, dealMoves } = ctx;
  // 1. Ikkala mijoz qulfi (ID tartibida).
  await lockTaskClients(tx, [primaryId, secondaryId]);
  const touched = new Set<string | null>();

  // 2. Slot.
  const [keep, other] = await Promise.all([
    tx.task.findFirst({ where: { clientId: primaryId, status: 'OPEN', isAutoSlot: true } }),
    tx.task.findFirst({ where: { clientId: secondaryId, status: 'OPEN', isAutoSlot: true } }),
  ]);
  if (keep && other) {
    await cancelTasks(tx, [other.id], 'DUPLICATE');
    const oldCall = isCallTask(keep.autoKind, keep.closeOnlyByCall);
    const newCall = isCallTask(other.autoKind, other.closeOnlyByCall);
    let autoKind = keep.autoKind;
    if (newCall && !oldCall) autoKind = other.autoKind;
    else if (newCall === oldCall && other.dueAt < keep.dueAt) autoKind = other.autoKind;
    let lines = keep.autoLines as unknown as AutoLine[];
    for (const l of (other.autoLines as unknown as AutoLine[]) ?? []) lines = appendLine(lines, l);
    const next = await tx.task.update({
      where: { id: keep.id },
      data: {
        autoKind,
        dueAt: other.dueAt < keep.dueAt ? other.dueAt : keep.dueAt,
        closeOnlyByCall: keep.closeOnlyByCall || other.closeOnlyByCall,
        penaltyEligible: keep.penaltyEligible || other.penaltyEligible,
        isRecontact: keep.isRecontact || other.isRecontact,
        autoLines: lines as unknown as Prisma.InputJsonValue,
        ...(other.preparedMessage ? { preparedMessage: other.preparedMessage } : {}),
        version: { increment: 1 },
      },
    });
    await afterTaskUpdate(tx, keep, next, false);
    touched.add(keep.dealId).add(other.dealId);
  }

  // 3. Aloqa vazifalari: bir murojaatga ikkitasi tushsa — avval MANUAL, keyin ertarog'i.
  for (const m of dealMoves) {
    const both = await tx.task.findMany({
      where: {
        dealId: { in: [m.fromDealId, m.toDealId] },
        status: 'OPEN',
        type: { in: [...CONTACT_TASK_TYPES] },
      },
    });
    if (both.length > 1) {
      both.sort(
        (a, b) =>
          Number(b.origin === 'MANUAL') - Number(a.origin === 'MANUAL') ||
          a.dueAt.getTime() - b.dueAt.getTime() ||
          a.id.localeCompare(b.id),
      );
      await cancelTasks(
        tx,
        both.slice(1).map((t) => t.id),
        'DUPLICATE',
      );
    }
    touched.add(m.fromDealId).add(m.toDealId);
  }

  // 4. Ko'chirish.
  const moved = await tx.task.findMany({
    where: { clientId: secondaryId, status: 'OPEN' },
    select: { dealId: true },
  });
  for (const t of moved) touched.add(t.dealId);
  await tx.task.updateMany({ where: { clientId: secondaryId }, data: { clientId: primaryId } });
  for (const m of dealMoves) {
    await tx.task.updateMany({ where: { dealId: m.fromDealId }, data: { dealId: m.toDealId } });
  }

  // 5. Takrorlanmaslik kalitlari va bildirishnomalar.
  await tx.$executeRaw`
    INSERT INTO "TaskDedupKey" ("clientId", kind, key, "taskId", "createdAt")
    SELECT ${primaryId}::uuid, kind, key, "taskId", "createdAt" FROM "TaskDedupKey"
    WHERE "clientId" = ${secondaryId}::uuid
    ON CONFLICT DO NOTHING`;
  await tx.taskDedupKey.deleteMany({ where: { clientId: secondaryId } });
  await tx.$executeRaw`
    UPDATE "Notification" p SET count = p.count + s.count, "lastAt" = GREATEST(p."lastAt", s."lastAt")
    FROM "Notification" s
    WHERE p."clientId" = ${primaryId}::uuid AND NOT p."isRead"
      AND s."clientId" = ${secondaryId}::uuid AND NOT s."isRead"
      AND s."userId" = p."userId" AND s.type = p.type`;
  await tx.$executeRaw`
    DELETE FROM "Notification" s WHERE s."clientId" = ${secondaryId}::uuid AND NOT s."isRead"
      AND EXISTS (SELECT 1 FROM "Notification" p WHERE p."clientId" = ${primaryId}::uuid
        AND NOT p."isRead" AND p."userId" = s."userId" AND p.type = s.type)`;
  await tx.notification.updateMany({
    where: { clientId: secondaryId },
    data: { clientId: primaryId },
  });

  // 6. Asosiy vazifa.
  await refreshPrimaryTasks(tx, [...touched]);
}

// --- Fon ishlari (3.17.6, 3.20) ---

export interface DueRow {
  id: string;
  ownerId: string;
  clientId: string;
  autoKind: string | null;
  dueAt: Date;
  createdAt: Date;
  meta: Record<string, unknown>;
  text: string | null;
}

/** `tasks.duePush` (3.17.6): bitta SQL, `SKIP LOCKED` — ikki worker bir vazifani olmaydi. */
export async function claimDueTasks(limit = 1000): Promise<DueRow[]> {
  return prisma.$queryRaw<DueRow[]>`
    UPDATE "Task" SET "duePushSentAt" = now()
    WHERE id IN (SELECT id FROM "Task"
      WHERE status = 'OPEN' AND "duePushSentAt" IS NULL
        AND "dueAt" <= now() AND "dueAt" > now() - interval '10 minutes'
      ORDER BY "dueAt" LIMIT ${limit} FOR UPDATE SKIP LOCKED)
    RETURNING id, "ownerId", "clientId", "autoKind", "dueAt", "createdAt", meta, text`;
}

const MAINT_BATCH = 1000;

/**
 * Bir partiya: nomzod vazifalar mijozlarini `id` tartibida `SKIP LOCKED` bilan qulflaydi
 * (qo'lda amal bilan to'qnashmaydi; qulflangan mijoz keyingi soatda), so'ng shartni qayta
 * tekshirib amal bajaradi.
 */
async function maintenanceStep(
  find: (db: Tx | typeof prisma, clientIds?: string[]) => Promise<TaskRow[]>,
  act: (tx: Tx, tasks: TaskRow[]) => Promise<number>,
): Promise<number> {
  let total = 0;
  const seen = new Set<string>();
  for (let i = 0; i < 100; i++) {
    const candidates = (await find(prisma)).filter((t) => !seen.has(t.id));
    if (!candidates.length) break;
    for (const t of candidates) seen.add(t.id);
    const clientIds = [...new Set(candidates.map((t) => t.clientId))].sort();
    total += await transaction(
      async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "Client" WHERE id = ANY(${clientIds}::uuid[])
          ORDER BY id FOR NO KEY UPDATE SKIP LOCKED`;
        if (!locked.length) return 0;
        const tasks = await find(
          tx,
          locked.map((c) => c.id),
        );
        if (!tasks.length) return 0;
        await lockDeals(
          tx,
          tasks.map((t) => t.dealId),
        );
        return act(tx, tasks);
      },
      { timeout: 60_000 },
    );
    if (candidates.length < MAINT_BATCH) break;
  }
  return total;
}

async function byIds(db: Tx | typeof prisma, sql: Prisma.Sql, clientIds?: string[]) {
  const scope = clientIds ? Prisma.sql`AND t."clientId" = ANY(${clientIds}::uuid[])` : Prisma.empty;
  const ids = await db.$queryRaw<Array<{ id: string }>>`
    SELECT t.id FROM "Task" t JOIN "Client" cl ON cl.id = t."clientId"
    WHERE ${sql} ${scope} ORDER BY t.id LIMIT ${MAINT_BATCH}`;
  if (!ids.length) return [];
  return db.task.findMany({ where: { id: { in: ids.map((r) => r.id) } }, orderBy: { id: 'asc' } });
}

async function cancelAndRefresh(
  tx: Tx,
  tasks: TaskRow[],
  reason: 'CLIENT_INACTIVE' | 'DEAL_CLOSED' | 'CLIENT_TRASHED',
): Promise<number> {
  const closed = await cancelTasks(
    tx,
    tasks.map((t) => t.id),
    reason,
  );
  await refreshPrimaryTasks(
    tx,
    closed.map((t) => t.dealId),
  );
  return closed.length;
}

/** `tasks.autoMaintenance` (3.20): 30 kunlik tozalash, egasini moslash, xavfsizlik to'ri. */
export async function runAutoMaintenance(now = new Date()): Promise<{
  inactive: number;
  reassigned: number;
  dealClosed: number;
  trashed: number;
}> {
  const days = await getSetting('tasks.autoInactiveDays');
  const before = new Date(now.getTime() - days * 86_400_000);
  const cleanupKinds = listAutoTaskKinds()
    .filter((k) => k.inactiveCleanup)
    .map((k) => k.code);

  // 1. 30 kunlik tozalash (3.13.2).
  const inactive = await maintenanceStep(
    (db, ids) =>
      byIds(
        db,
        Prisma.sql`t.status = 'OPEN' AND t.origin = 'AUTO'
          AND t."autoKind" = ANY(${cleanupKinds}::text[])
          AND (cl."lastMessageAt" < ${before}
            OR (cl."lastMessageAt" IS NULL AND t."createdAt" < ${before}))`,
        ids,
      ),
    (tx, tasks) => cancelAndRefresh(tx, tasks, 'CLIENT_INACTIVE'),
  );

  // 2. Avtomatik vazifa egasini mas'ulga moslash (3.13.3).
  const reassigned = await maintenanceStep(
    (db, ids) =>
      byIds(
        db,
        Prisma.sql`t.status = 'OPEN' AND t.origin = 'AUTO' AND cl."ownerId" IS NOT NULL
          AND t."ownerId" <> cl."ownerId" AND cl."deletedAt" IS NULL
          AND EXISTS (SELECT 1 FROM "User" u WHERE u.id = cl."ownerId" AND u."isActive"
            AND u."deletedAt" IS NULL)`,
        ids,
      ),
    async (tx, tasks) => {
      const owners = new Map(
        (
          await tx.client.findMany({
            where: { id: { in: tasks.map((t) => t.clientId) } },
            select: { id: true, ownerId: true },
          })
        ).map((c) => [c.id, c.ownerId]),
      );
      let n = 0;
      for (const t of tasks) {
        const o = owners.get(t.clientId);
        if (o && o !== t.ownerId) {
          await setOwner(tx, t, o);
          n++;
        }
      }
      return n;
    },
  );

  // 3. Xavfsizlik to'ri: yopilgan murojaat va o'chirilgan mijoz (hodisa yo'qolgan holat).
  const closedKinds = listAutoTaskKinds()
    .filter((k) => k.closeOn !== 'NONE')
    .map((k) => k.code);
  const dealClosed = await maintenanceStep(
    (db, ids) =>
      byIds(
        db,
        Prisma.sql`t.status = 'OPEN' AND t."dealId" IS NOT NULL
          AND (t.type = ANY(${[...CONTACT_TASK_TYPES]}::"TaskType"[])
            OR (t.origin = 'AUTO' AND t."autoKind" = ANY(${closedKinds}::text[])))
          AND EXISTS (SELECT 1 FROM "Deal" d WHERE d.id = t."dealId"
            AND d.status NOT IN ('UNSORTED', 'OPEN'))`,
        ids,
      ),
    (tx, tasks) => cancelAndRefresh(tx, tasks, 'DEAL_CLOSED'),
  );
  const trashed = await maintenanceStep(
    (db, ids) => byIds(db, Prisma.sql`t.status = 'OPEN' AND cl."deletedAt" IS NOT NULL`, ids),
    (tx, tasks) => cancelAndRefresh(tx, tasks, 'CLIENT_TRASHED'),
  );
  if (inactive || reassigned || dealClosed || trashed) {
    logger.info({ inactive, reassigned, dealClosed, trashed }, 'tasks.autoMaintenance');
  }
  return { inactive, reassigned, dealClosed, trashed };
}
