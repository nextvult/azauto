import { ROLE_SEGMENT, type Segment } from '@azauto/shared';
import type { Actor } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import { transaction, prisma, type Tx } from '../../lib/prisma.js';
import { getFirstStage } from '../pipeline/pipeline.service.js';
import { getBasicUsers, listSegmentStaff } from '../users/users.service.js';
import { openUnsorted, dealSelect } from '../deals/deals.service.js';
import { lockKeys, phoneLockKey } from './clientData.js';
import { assertOwnerValid, lockClient, vis } from './clients.service.js';
import { publish, writeClientEvent } from './crm.events.js';

/** Mas'ulni o'zgartirish (1.9.7), savat (1.13.5), segment almashtirish (1.14.5). */

export const TRASH_VISIBLE_DAYS = 30;

// --- 1.9.7 Mas'ulni o'zgartirish ---

export async function assignClients(
  actor: Actor,
  input: { clientIds: string[]; ownerId: string | null; reason: string },
): Promise<{ updated: number }> {
  const segment = actor.segment;
  if (input.ownerId) await assertOwnerValid(prisma, input.ownerId, segment);
  return transaction(async (tx) => {
    const ids = [...new Set(input.clientIds)].sort();
    const clients = await tx.$queryRaw<Array<{ id: string; ownerId: string | null }>>`
      SELECT id, "ownerId" FROM "Client"
      WHERE id = ANY(${ids}::uuid[]) AND segment = ${segment}::"Segment" AND "deletedAt" IS NULL
      ORDER BY id FOR NO KEY UPDATE`;
    const changed = clients.filter((c) => c.ownerId !== input.ownerId);
    const byFrom = new Map<string | null, string[]>();
    for (const c of changed) {
      await tx.client.update({
        where: { id: c.id },
        data: { ownerId: input.ownerId, version: { increment: 1 } },
      });
      if (input.ownerId) {
        const d = await tx.deal.findFirst({
          where: { clientId: c.id, status: 'UNSORTED' },
          select: dealSelect,
        });
        if (d) await openUnsorted(tx, d, actor, { segment, ownerId: input.ownerId });
      }
      await writeClientEvent(tx, {
        clientId: c.id,
        actor,
        type: 'client.owner_changed',
        data: { from: c.ownerId, to: input.ownerId, reason: input.reason, via: 'MANUAL' },
      });
      byFrom.set(c.ownerId, [...(byFrom.get(c.ownerId) ?? []), c.id]);
    }
    for (const [from, clientIds] of byFrom) {
      await publish(
        tx,
        'client.assigned',
        {
          clientIds,
          from,
          to: input.ownerId,
          reason: input.reason,
          via: 'MANUAL',
          actorId: actor.userId,
        },
        { to: [...new Set([...rooms(segment, from), ...rooms(segment, input.ownerId)])] },
      );
    }
    return { updated: changed.length };
  });
}

function rooms(segment: Segment, ownerId: string | null) {
  return ownerId ? [`user:${ownerId}`, 'admins'] : [`segment:${segment}`, 'admins'];
}

// --- 1.13.5 Savat ---

export async function trashClients(actor: Actor, clientIds: string[]) {
  return transaction(async (tx) => {
    const rows = await tx.client.findMany({
      where: { id: { in: clientIds }, segment: actor.segment, deletedAt: null },
      select: { id: true, segment: true, ownerId: true },
    });
    if (!rows.length) return { trashed: 0 };
    const ids = rows.map((r) => r.id);
    await tx.client.updateMany({
      where: { id: { in: ids } },
      data: { deletedAt: new Date(), deletedById: actor.userId, version: { increment: 1 } },
    });
    // Telefon noyobligi bo'shaydi (1.19 izohi).
    await tx.clientPhone.updateMany({
      where: { clientId: { in: ids } },
      data: { isActive: false },
    });
    for (const id of ids) {
      await writeClientEvent(tx, { clientId: id, actor, type: 'client.trashed', data: {} });
    }
    await publish(
      tx,
      'client.trashed',
      { clientIds: ids },
      { to: [`segment:${actor.segment}`, 'admins'] },
    );
    return { trashed: ids.length };
  });
}

export async function listTrash(actor: Actor, q: { limit: number; cursor?: string | undefined }) {
  const since = new Date(Date.now() - TRASH_VISIBLE_DAYS * 86_400_000);
  const rows = await prisma.client.findMany({
    where: {
      segment: actor.segment,
      deletedAt: { gte: since },
      ...(q.cursor ? { id: { lt: q.cursor } } : {}),
    },
    orderBy: { id: 'desc' },
    take: q.limit + 1,
    select: {
      id: true,
      number: true,
      name: true,
      deletedAt: true,
      deletedById: true,
      mergedIntoId: true,
      phones: { where: { isPrimary: true }, select: { e164: true }, take: 1 },
    },
  });
  const items = rows.slice(0, q.limit);
  const users = new Map(
    (await getBasicUsers(items.map((r) => r.deletedById).filter((x): x is string => !!x))).map(
      (u) => [u.id, u.name],
    ),
  );
  return {
    items: items.map(({ phones, ...r }) => ({
      ...r,
      primaryPhone: phones[0]?.e164 ?? null,
      deletedByName: r.deletedById ? (users.get(r.deletedById) ?? null) : null,
    })),
    nextCursor: rows.length > q.limit ? (items.at(-1)?.id ?? null) : null,
  };
}

export async function restoreClient(actor: Actor, clientId: string) {
  return transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Client" WHERE id = ${clientId}::uuid FOR NO KEY UPDATE`;
    const c = await tx.client.findFirst({
      where: { id: clientId, segment: actor.segment, deletedAt: { not: null } },
      select: {
        id: true,
        segment: true,
        ownerId: true,
        phones: { select: { key: true, e164: true } },
      },
    });
    if (!c) throw new AppError('CLIENT_NOT_FOUND');
    await lockKeys(
      tx,
      c.phones.map((p) => phoneLockKey(c.segment, p.key)),
    );
    for (const p of c.phones) {
      const holder = await tx.clientPhone.findFirst({
        where: { segment: c.segment, key: p.key, isActive: true },
        select: { clientId: true },
      });
      if (holder) {
        throw new AppError('CLIENT_PHONE_TAKEN', {
          details: { phone: p.e164, clientId: holder.clientId },
        });
      }
    }
    await tx.client.update({
      where: { id: clientId },
      data: { deletedAt: null, deletedById: null, mergedIntoId: null, version: { increment: 1 } },
    });
    await tx.clientPhone.updateMany({ where: { clientId }, data: { isActive: true } });
    await writeClientEvent(tx, { clientId, actor, type: 'client.restored', data: {} });
    await publish(tx, 'client.restored', { clientIds: [clientId] }, { to: vis(c) });
    return { id: clientId };
  });
}

// --- 1.14.5 Segment almashtirish ---

export async function moveClientSegment(actor: Actor, clientId: string, to: Segment) {
  const from = actor.segment;
  if (to === from) throw validationError({ to: ['SAME_SEGMENT'] });
  const perm = to === 'WHOLESALE' ? 'clients.moveToWholesale' : 'clients.moveToRetail';
  if (!actor.permissions.has(perm))
    throw new AppError('FORBIDDEN', { details: { required: [perm] } });
  return transaction(async (tx) => {
    const c = await lockClient(tx, clientId, actor);
    const phones = await tx.clientPhone.findMany({
      where: { clientId },
      select: { key: true, e164: true },
    });
    await lockKeys(
      tx,
      phones.map((p) => phoneLockKey(to, p.key)),
    );
    // 1. Yangi segmentda shu raqamli karta bo'lsa — avval birlashtirish kerak.
    for (const p of phones) {
      const holder = await tx.clientPhone.findFirst({
        where: { segment: to, key: p.key, isActive: true },
        select: { clientId: true },
      });
      if (holder) {
        throw new AppError('CLIENT_PHONE_TAKEN', {
          details: { phone: p.e164, clientId: holder.clientId },
        });
      }
    }
    // 2. Mas'ul.
    const ownerRole = c.ownerId ? (await getBasicUsers([c.ownerId], tx))[0]?.role : undefined;
    let ownerId = c.ownerId;
    if (to === 'WHOLESALE') {
      const managers = await listSegmentStaff('WHOLESALE', tx);
      if (managers.length === 1) ownerId = managers[0]!.id;
      else if (!(ownerRole && ROLE_SEGMENT[ownerRole] === 'WHOLESALE')) ownerId = null;
    } else if (ownerRole && ROLE_SEGMENT[ownerRole] === 'WHOLESALE') {
      ownerId = null;
    }
    // 3–4. Segment va faol murojaat bosqichi.
    await tx.client.update({
      where: { id: clientId },
      data: { segment: to, ownerId, version: { increment: 1 } },
    });
    await tx.clientPhone.updateMany({ where: { clientId }, data: { segment: to } });
    await moveDeals(tx, clientId, to);
    await writeClientEvent(tx, {
      clientId,
      actor,
      type: 'client.segment_moved',
      data: { from, to, ownerFrom: c.ownerId, ownerTo: ownerId },
    });
    // 5. Hodisa ikkala segment xonasiga.
    await publish(
      tx,
      'client.segment_moved',
      { clientId, from, to, ownerId },
      { to: [...new Set([...rooms(from, c.ownerId), ...rooms(to, ownerId)])] },
    );
    return { id: clientId, segment: to, ownerId };
  });
}

async function moveDeals(tx: Tx, clientId: string, to: Segment) {
  const first = await getFirstStage(to, tx);
  const now = new Date();
  await tx.deal.updateMany({
    where: { clientId, status: 'OPEN' },
    data: { stageId: first.id, stageChangedAt: now, version: { increment: 1 } },
  });
  await tx.deal.updateMany({ where: { clientId }, data: { segment: to } });
}
