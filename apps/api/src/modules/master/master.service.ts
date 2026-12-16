import type { MasterServicesPutBody, MasterWorkCreateBody, MasterWorksQuery } from '@azauto/shared';
import type { Actor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import {
  isUniqueViolation,
  Prisma,
  prisma,
  transaction,
  type Db,
  type Tx,
} from '../../lib/prisma.js';
import { rooms } from '../../lib/socket.js';
import { staff } from '../../lib/staff.js';
import { writeAudit } from '../audit/audit.service.js';
import {
  dayRange,
  decodeCursor,
  encodeCursor,
  monthOf,
  monthRange,
  today,
} from '../delivery/common.js';
import { publish8 } from '../delivery/delivery.events.js';
import { D, money, ZERO, type Dec } from '../sales/money.js';

/** 8.7: usta xizmatlari va ish yozuvi; 8.7.5 oylik; 8.8.2 «Usta ishlari». */

type WorkRow = Prisma.MasterWorkGetPayload<object>;

export function workView(w: WorkRow) {
  return {
    id: w.id,
    masterId: w.masterId,
    kind: w.kind,
    serviceId: w.serviceId,
    title: w.title,
    amountUzs: money(w.amountUzs),
    workedAt: w.workedAt,
    status: w.status,
    createdById: w.createdById,
    createdVia: w.createdVia,
    approvedById: w.approvedById,
    approvedAt: w.approvedAt,
    createdAt: w.createdAt,
  };
}

// --- Xizmatlar (8.7.1) ---

export async function listMasterServices(db: Db = prisma) {
  const rows = await db.masterService.findMany({
    where: { isDeleted: false },
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
  });
  return rows.map((s) => ({ id: s.id, name: s.name, priceUzs: money(s.priceUzs) }));
}

/** `PUT /master-services`: butun ro'yxat bitta tranzaksiyada; nomsiz qator tashlanadi. */
export async function putMasterServices(actor: Actor, body: MasterServicesPutBody) {
  const items = body.services.filter((s) => s.name.trim());
  for (const [i, s] of items.entries()) {
    if (!D(s.priceUzs).greaterThan(0)) {
      throw new AppError('VALIDATION_ERROR', {
        details: { fields: { [`services.${i}.priceUzs`]: ['MUST_BE_POSITIVE'] } },
      });
    }
  }
  await transaction(async (tx) => {
    const before = await tx.masterService.findMany({ where: { isDeleted: false } });
    const keep = new Set<string>();
    for (const [position, s] of items.entries()) {
      const ex = s.id ? before.find((b) => b.id === s.id) : undefined;
      if (ex) {
        await tx.masterService.update({
          where: { id: ex.id },
          data: { name: s.name.trim(), priceUzs: D(s.priceUzs), position },
        });
        keep.add(ex.id);
      } else {
        const c = await tx.masterService.create({
          data: { name: s.name.trim(), priceUzs: D(s.priceUzs), position },
        });
        keep.add(c.id);
      }
    }
    const removed = before.filter((b) => !keep.has(b.id)).map((b) => b.id);
    if (removed.length)
      await tx.masterService.updateMany({
        where: { id: { in: removed } },
        data: { isDeleted: true },
      });
    await writeAudit(
      tx,
      { actorId: actor.userId, ip: actor.ip, requestId: actor.requestId },
      {
        action: 'master_services.update',
        entityType: 'MasterService',
        before: {
          services: before.map((b) => ({ id: b.id, name: b.name, priceUzs: money(b.priceUzs) })),
        },
        after: {
          services: items.map((s) => ({ name: s.name.trim(), priceUzs: money(s.priceUzs) })),
        },
      },
    );
  });
  return listMasterServices();
}

// --- Ish yozuvi (8.7.2, 8.7.3) ---

async function requireActiveMaster(id: string, db: Db = prisma) {
  const u = await db.user.findUnique({
    where: { id },
    select: { role: true, isActive: true, deletedAt: true },
  });
  if (!u || u.role !== 'MASTER' || !u.isActive || u.deletedAt) throw new AppError('MASTER_INVALID');
}

export interface AddWorkInput {
  masterId: string;
  kind: 'LISTED' | 'FREE';
  serviceId: string | null;
  title: string;
  amountUzs: Dec;
  workedAt: Date;
  status: 'APPROVED' | 'PENDING';
  createdById: string;
  createdVia: 'BOT' | 'CRM';
  sourceKey?: string | undefined;
}

/**
 * Yozish yadrosi. `sourceKey` bilan takror kelsa (Telegram qayta yuborishi) mavjud yozuv qaytadi,
 * ikkinchi ish ochilmaydi (`UNIQUE (masterId, sourceKey)`, P2002 → mavjud yozuv).
 */
export async function addWork(input: AddWorkInput): Promise<{ work: WorkRow; created: boolean }> {
  if (input.sourceKey) {
    const ex = await prisma.masterWork.findUnique({
      where: { masterId_sourceKey: { masterId: input.masterId, sourceKey: input.sourceKey } },
    });
    if (ex) return { work: ex, created: false };
  }
  try {
    const work = await transaction(async (tx) => {
      const w = await tx.masterWork.create({
        data: {
          masterId: input.masterId,
          kind: input.kind,
          serviceId: input.serviceId,
          title: input.title,
          amountUzs: input.amountUzs,
          workedAt: input.workedAt,
          status: input.status,
          createdById: input.createdById,
          createdVia: input.createdVia,
          sourceKey: input.sourceKey ?? null,
          ...(input.status === 'APPROVED'
            ? { approvedById: input.createdById, approvedAt: new Date() }
            : {}),
        },
      });
      await writeAudit(
        tx,
        { actorId: input.createdById },
        {
          action: 'master_work.create',
          entityType: 'MasterWork',
          entityId: w.id,
          after: {
            masterId: w.masterId,
            title: w.title,
            amountUzs: money(w.amountUzs),
            status: w.status,
          },
        },
      );
      await emitWork(tx, 'master_work.created', w);
      return w;
    });
    if (input.createdVia === 'BOT') {
      await staff
        .recordActivity({
          userId: input.masterId,
          at: work.createdAt,
          kind: 'EXTERNAL',
          source: 'masterBot',
          inZone: true,
        })
        .catch((err: unknown) => logger.warn({ err }, 'recordActivity xato'));
    }
    return { work, created: true };
  } catch (err) {
    if (input.sourceKey && isUniqueViolation(err)) {
      const ex = await prisma.masterWork.findUniqueOrThrow({
        where: { masterId_sourceKey: { masterId: input.masterId, sourceKey: input.sourceKey } },
      });
      return { work: ex, created: false };
    }
    throw err;
  }
}

async function emitWork(
  tx: Tx,
  event: 'master_work.created' | 'master_work.approved' | 'master_work.deleted',
  w: WorkRow,
) {
  await publish8(
    tx,
    event,
    { workId: w.id, masterId: w.masterId, status: w.status, amountUzs: money(w.amountUzs) },
    [rooms.admins],
  );
  await publish8(tx, 'payroll.work_changed', {
    userId: w.masterId,
    month: await monthOf(w.workedAt),
  });
}

/** `POST /master-works` (8.8.2): admin qo'shgan ish doim `APPROVED`. */
export async function createWorkCrm(actor: Actor, body: MasterWorkCreateBody) {
  await requireActiveMaster(body.masterId);
  if (body.workedAt.getTime() > Date.now() + 60_000) throw new AppError('MASTER_WORK_DATE_INVALID');
  let kind: 'LISTED' | 'FREE' = 'FREE';
  let title = body.title ?? '';
  let amount = body.amountUzs !== undefined ? D(body.amountUzs) : ZERO;
  let serviceId: string | null = null;
  if (body.serviceId) {
    const s = await prisma.masterService.findFirst({
      where: { id: body.serviceId, isDeleted: false },
    });
    if (!s) throw new AppError('MASTER_SERVICE_NOT_FOUND');
    kind = 'LISTED';
    serviceId = s.id;
    title = s.name;
    if (body.amountUzs === undefined) amount = D(s.priceUzs);
  }
  const { work } = await addWork({
    masterId: body.masterId,
    kind,
    serviceId,
    title,
    amountUzs: amount,
    workedAt: body.workedAt,
    status: 'APPROVED',
    createdById: actor.userId,
    createdVia: 'CRM',
  });
  return workView(work);
}

/** 8.7.3 (3): faqat `PENDING` → `APPROVED`. */
export async function approveWork(actor: Actor, id: string) {
  return transaction(async (tx) => {
    const n = await tx.masterWork.updateMany({
      where: { id, status: 'PENDING', deletedAt: null },
      data: { status: 'APPROVED', approvedById: actor.userId, approvedAt: new Date() },
    });
    const w = await tx.masterWork.findUnique({ where: { id } });
    if (!w || w.deletedAt) throw new AppError('MASTER_WORK_NOT_FOUND');
    if (!n.count)
      throw new AppError('MASTER_WORK_INVALID_STATE', { details: { status: w.status } });
    await writeAudit(
      tx,
      { actorId: actor.userId, ip: actor.ip, requestId: actor.requestId },
      {
        action: 'master_work.approve',
        entityType: 'MasterWork',
        entityId: id,
        after: { status: 'APPROVED' },
      },
    );
    await emitWork(tx, 'master_work.approved', w);
    return workView(w);
  });
}

/** 8.7.3 (4): yumshoq o'chirish. */
export async function deleteWork(actor: Actor, id: string) {
  return transaction(async (tx) => {
    const n = await tx.masterWork.updateMany({
      where: { id, deletedAt: null },
      data: { deletedAt: new Date(), deletedById: actor.userId },
    });
    if (!n.count) throw new AppError('MASTER_WORK_NOT_FOUND');
    const w = await tx.masterWork.findUniqueOrThrow({ where: { id } });
    await writeAudit(
      tx,
      { actorId: actor.userId, ip: actor.ip, requestId: actor.requestId },
      {
        action: 'master_work.delete',
        entityType: 'MasterWork',
        entityId: id,
        before: { title: w.title, amountUzs: money(w.amountUzs), status: w.status },
      },
    );
    await emitWork(tx, 'master_work.deleted', w);
  });
}

/** `GET /master-works` (8.8.2). */
export async function listWorks(q: MasterWorksQuery) {
  const where: Prisma.MasterWorkWhereInput = { deletedAt: null };
  if (q.masterId) where.masterId = q.masterId;
  if (q.status) where.status = q.status;
  if (q.date) {
    const r = await dayRange(q.date);
    where.workedAt = { gte: r.from, lt: r.to };
  } else if (q.month) {
    const r = await monthRange(q.month);
    where.workedAt = { gte: r.from, lt: r.to };
  }
  const cur = decodeCursor(q.cursor);
  if (cur)
    where.AND = [{ OR: [{ workedAt: { lt: cur.at } }, { workedAt: cur.at, id: { lt: cur.id } }] }];
  const rows = await prisma.masterWork.findMany({
    where,
    orderBy: [{ workedAt: 'desc' }, { id: 'desc' }],
    take: q.limit + 1,
  });
  const page = rows.slice(0, q.limit);
  const names = await userNames(page.flatMap((w) => [w.masterId, w.createdById]));
  const last = page.at(-1);
  return {
    items: page.map((w) => ({
      ...workView(w),
      master: { id: w.masterId, name: names.get(w.masterId) ?? null },
      createdBy: { id: w.createdById, name: names.get(w.createdById) ?? null },
    })),
    nextCursor: rows.length > q.limit && last ? encodeCursor(last.workedAt, last.id) : null,
  };
}

async function userNames(ids: string[]): Promise<Map<string, string>> {
  const u = await prisma.user.findMany({
    where: { id: { in: [...new Set(ids)] } },
    select: { id: true, name: true },
  });
  return new Map(u.map((x) => [x.id, x.name]));
}

// --- Oylik va jamlanmalar (8.7.5, 8.8.3) ---

type Agg = { masterId: string; status: string; n: bigint; s: Prisma.Decimal | null };

async function aggregate(
  masterIds: string[] | null,
  from: Date,
  to: Date,
  db: Db = prisma,
): Promise<Agg[]> {
  const who = masterIds ? Prisma.sql`AND "masterId" = ANY(${masterIds}::uuid[])` : Prisma.empty;
  return db.$queryRaw<Agg[]>`
    SELECT "masterId", status::text AS status, count(*) AS n, sum("amountUzs") AS s FROM "MasterWork"
    WHERE "deletedAt" IS NULL AND "workedAt" >= ${from} AND "workedAt" < ${to} ${who}
    GROUP BY "masterId", status`;
}

function pick(aggs: Agg[], masterId: string) {
  const a = aggs.find((x) => x.masterId === masterId && x.status === 'APPROVED');
  const p = aggs.find((x) => x.masterId === masterId && x.status === 'PENDING');
  return {
    approvedCount: Number(a?.n ?? 0),
    approvedSum: D(a?.s),
    pendingCount: Number(p?.n ?? 0),
    pendingSum: D(p?.s),
  };
}

/** `getMasterEarnings(userId, month)` (8.7.5). */
export async function getMasterEarnings(userId: string, month: string) {
  const r = await monthRange(month);
  const rows = await prisma.masterWork.findMany({
    where: { masterId: userId, deletedAt: null, workedAt: { gte: r.from, lt: r.to } },
    orderBy: [{ workedAt: 'asc' }, { id: 'asc' }],
  });
  const names = await userNames(rows.map((w) => w.createdById));
  let approvedSum = ZERO;
  let pendingSum = ZERO;
  let approvedCount = 0;
  let pendingCount = 0;
  for (const w of rows) {
    if (w.status === 'APPROVED') {
      approvedCount++;
      approvedSum = approvedSum.plus(w.amountUzs);
    } else {
      pendingCount++;
      pendingSum = pendingSum.plus(w.amountUzs);
    }
  }
  return {
    userId,
    month,
    approvedCount,
    approvedSumUzs: money(approvedSum),
    pendingCount,
    pendingSumUzs: money(pendingSum),
    totalUzs: money(approvedSum),
    items: rows.map((w) => ({
      id: w.id,
      workedAt: w.workedAt,
      title: w.title,
      amountUzs: money(w.amountUzs),
      status: w.status,
      createdBy: { id: w.createdById, name: names.get(w.createdById) ?? null },
      createdVia: w.createdVia,
    })),
  };
}

/** `getMasterDaySummary(userId, date)` (8.8.3). */
export async function getMasterDaySummary(userId: string, date: string) {
  const r = await dayRange(date);
  const p = pick(await aggregate([userId], r.from, r.to), userId);
  return {
    worksCount: p.approvedCount + p.pendingCount,
    approvedSumUzs: money(p.approvedSum),
    pendingCount: p.pendingCount,
    pendingSumUzs: money(p.pendingSum),
  };
}

/** Bot javobidagi `today` (8.7.4). */
export async function masterToday(userId: string) {
  const s = await getMasterDaySummary(userId, await today());
  return {
    count: s.worksCount,
    approvedSumUzs: s.approvedSumUzs,
    pendingCount: s.pendingCount,
    pendingSumUzs: s.pendingSumUzs,
  };
}

async function activeMasters(db: Db = prisma) {
  return db.user.findMany({
    where: { role: 'MASTER', isActive: true, deletedAt: null },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    select: { id: true, name: true },
  });
}

/** `GET /masters/overview?month=` va admin bot «🔧 Usta» (8.8.2): ikki agregat so'rov. */
export async function getMastersOverview(_actor: unknown, month?: string) {
  const masters = await activeMasters();
  if (!masters.length) return { month: month ?? (await today()).slice(0, 7), masters: [] };
  const m = month ?? (await today()).slice(0, 7);
  const ids = masters.map((x) => x.id);
  const [d, mr] = await Promise.all([dayRange(), monthRange(m)]);
  const [dayAgg, monAgg] = await Promise.all([
    aggregate(ids, d.from, d.to),
    aggregate(ids, mr.from, mr.to),
  ]);
  return {
    month: m,
    masters: masters.map((x) => {
      const t = pick(dayAgg, x.id);
      const mo = pick(monAgg, x.id);
      return {
        id: x.id,
        name: x.name,
        todayCount: t.approvedCount + t.pendingCount,
        todaySumUzs: money(t.approvedSum.plus(t.pendingSum)),
        monthApprovedCount: mo.approvedCount,
        monthApprovedSumUzs: money(mo.approvedSum),
        pendingCount: mo.pendingCount,
        pendingSumUzs: money(mo.pendingSum),
      };
    }),
  };
}

/** `getDailyDigest(date).masters` (8.8.3). */
export async function mastersDigest(date: string) {
  const masters = await activeMasters();
  if (!masters.length) return [];
  const r = await dayRange(date);
  const agg = await aggregate(
    masters.map((m) => m.id),
    r.from,
    r.to,
  );
  return masters.map((m) => {
    const p = pick(agg, m.id);
    return {
      userId: m.id,
      name: m.name,
      worksCount: p.approvedCount + p.pendingCount,
      approvedSumUzs: money(p.approvedSum),
      pendingCount: p.pendingCount,
    };
  });
}
