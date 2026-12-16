import type { CashHandoverBody } from '@azauto/shared';
import type { Actor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { type Prisma, prisma, transaction, type Db } from '../../lib/prisma.js';
import { writeAudit } from '../audit/audit.service.js';
import { D, money, ZERO, type Dec } from '../sales/money.js';
import { decodeCursor, encodeCursor } from './common.js';
import { publish8 } from './delivery.events.js';
import { rooms } from '../../lib/socket.js';

/**
 * Naqd nazorati (8.5). Qoldiq har so'rovda agregat bilan hisoblanadi (balans ustuni yo'q):
 * `Σ cashCollected (DELIVERED) − Σ amount (o'chirilmagan topshirilgan)`. Manfiy bo'lishi mumkin.
 */

/** Ko'p kuryer uchun bitta so'rov (`GROUP BY courierId`). */
export async function cashOnHandMap(
  courierIds: string[],
  db: Db = prisma,
): Promise<Map<string, Dec>> {
  const ids = [...new Set(courierIds)];
  if (!ids.length) return new Map();
  const rows = await db.$queryRaw<
    Array<{ id: string; collected: Prisma.Decimal | null; handed: Prisma.Decimal | null }>
  >`
    SELECT u.id,
      (SELECT sum(d."cashCollectedUzs") FROM "Delivery" d
        WHERE d."courierId" = u.id AND d.status = 'DELIVERED') AS collected,
      (SELECT sum(h."amountUzs") FROM "CourierCashHandover" h
        WHERE h."courierId" = u.id AND h."deletedAt" IS NULL) AS handed
    FROM unnest(${ids}::uuid[]) AS u(id)`;
  return new Map(rows.map((r) => [r.id, D(r.collected).minus(D(r.handed))]));
}

export async function cashOnHand(courierId: string, db: Db = prisma): Promise<Dec> {
  return (await cashOnHandMap([courierId], db)).get(courierId) ?? ZERO;
}

async function requireCourier(id: string, db: Db = prisma) {
  const u = await db.user.findUnique({
    where: { id },
    select: { id: true, role: true, name: true },
  });
  if (!u || u.role !== 'COURIER') throw new AppError('NOT_FOUND');
  return u;
}

const meta = (a: Actor) => ({ actorId: a.userId, ip: a.ip, requestId: a.requestId });

/**
 * «Pul qabul qildim» (8.5.2, 8.5.3). Qoldiq o'qish va yozish bitta tranzaksiyada, kuryer qatori
 * qulflangan: ikki admin bir vaqtda bossa ikkinchisi yangilangan qoldiqni ko'radi.
 */
export async function receiveCash(actor: Actor, courierId: string, body: CashHandoverBody) {
  await requireCourier(courierId);
  return transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${courierId}::uuid FOR NO KEY UPDATE`;
    const before = await cashOnHand(courierId, tx);
    let amount: Dec;
    if (body.amountUzs !== undefined) amount = D(body.amountUzs);
    else if (before.greaterThan(0)) amount = before;
    else throw new AppError('CASH_AMOUNT_REQUIRED', { details: { cashOnHandUzs: money(before) } });
    const h = await tx.courierCashHandover.create({
      data: {
        courierId,
        amountUzs: amount,
        receivedById: actor.userId,
        note: body.note?.trim() || null,
      },
    });
    const after = before.minus(amount);
    await writeAudit(tx, meta(actor), {
      action: 'courier.cash_receive',
      entityType: 'CourierCashHandover',
      entityId: h.id,
      after: { courierId, amountUzs: money(amount), note: h.note },
    });
    await publish8(
      tx,
      'courier.cash_received',
      { courierId, handoverId: h.id, amountUzs: money(amount), cashOnHandUzs: money(after) },
      [rooms.admins],
    );
    return {
      handover: { id: h.id, amountUzs: money(h.amountUzs), receivedAt: h.receivedAt, note: h.note },
      cashOnHandUzs: money(after),
    };
  });
}

/** Topshirilgan pulni o'chirish (yumshoq, A.4.8). */
export async function deleteHandover(actor: Actor, id: string) {
  const h0 = await prisma.courierCashHandover.findUnique({ where: { id } });
  if (!h0 || h0.deletedAt) throw new AppError('NOT_FOUND');
  return transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${h0.courierId}::uuid FOR NO KEY UPDATE`;
    const n = await tx.courierCashHandover.updateMany({
      where: { id, deletedAt: null },
      data: { deletedAt: new Date(), deletedById: actor.userId },
    });
    if (!n.count) throw new AppError('NOT_FOUND');
    const after = await cashOnHand(h0.courierId, tx);
    await writeAudit(tx, meta(actor), {
      action: 'courier.cash_handover_delete',
      entityType: 'CourierCashHandover',
      entityId: id,
      before: { amountUzs: money(h0.amountUzs), courierId: h0.courierId },
    });
    await publish8(
      tx,
      'courier.cash_handover_deleted',
      {
        courierId: h0.courierId,
        handoverId: id,
        amountUzs: money(h0.amountUzs),
        cashOnHandUzs: money(after),
      },
      [rooms.admins],
    );
    return { cashOnHandUzs: money(after) };
  });
}

/** `GET /couriers/:id/cash` (8.5.2). */
export async function courierCash(
  courierId: string,
  q: { cursor?: string | undefined; limit: number },
) {
  await requireCourier(courierId);
  const [agg] = await prisma.$queryRaw<
    Array<{ collected: Prisma.Decimal | null; handed: Prisma.Decimal | null }>
  >`
    SELECT
      (SELECT sum("cashCollectedUzs") FROM "Delivery" WHERE "courierId" = ${courierId}::uuid AND status = 'DELIVERED') AS collected,
      (SELECT sum("amountUzs") FROM "CourierCashHandover" WHERE "courierId" = ${courierId}::uuid AND "deletedAt" IS NULL) AS handed`;
  const cur = decodeCursor(q.cursor);
  const rows = await prisma.courierCashHandover.findMany({
    where: {
      courierId,
      deletedAt: null,
      ...(cur
        ? { OR: [{ receivedAt: { lt: cur.at } }, { receivedAt: cur.at, id: { lt: cur.id } }] }
        : {}),
    },
    orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
    take: q.limit + 1,
  });
  const page = rows.slice(0, q.limit);
  const users = await prisma.user.findMany({
    where: { id: { in: [...new Set(page.map((r) => r.receivedById))] } },
    select: { id: true, name: true },
  });
  const names = new Map(users.map((u) => [u.id, u.name]));
  const collected = D(agg?.collected);
  const handed = D(agg?.handed);
  const last = page.at(-1);
  return {
    cashOnHandUzs: money(collected.minus(handed)),
    collectedTotalUzs: money(collected),
    handedTotalUzs: money(handed),
    handovers: page.map((h) => ({
      id: h.id,
      amountUzs: money(h.amountUzs),
      receivedAt: h.receivedAt,
      receivedBy: { id: h.receivedById, name: names.get(h.receivedById) ?? null },
      note: h.note,
    })),
    nextCursor: rows.length > q.limit && last ? encodeCursor(last.receivedAt, last.id) : null,
  };
}
