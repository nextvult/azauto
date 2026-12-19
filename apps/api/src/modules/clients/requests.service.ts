import { isUserActor, type ServiceActor } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import { prisma, transaction, withTx, type Db, type Tx } from '../../lib/prisma.js';
import { publish, toActorRef, writeClientEvent, type Visibility } from './crm.events.js';

/** Shikoyatlar va tovar so'rovlari (1.12). */

type Opts = { tx?: Tx };
const userIdOf = (a: ServiceActor) => toActorRef(a).userId ?? null;

async function loadClient(tx: Db, clientId: string, actor: ServiceActor) {
  const c = await tx.client.findFirst({
    where: {
      id: clientId,
      deletedAt: null,
      ...(isUserActor(actor) ? { segment: actor.segment } : {}),
    },
    select: { id: true, segment: true, ownerId: true },
  });
  if (!c) throw new AppError('CLIENT_NOT_FOUND');
  return c;
}

// --- Shikoyatlar ---

export async function createComplaint(
  clientId: string,
  input: { text: string; orderId?: string },
  actor: ServiceActor,
  opts: Opts = {},
) {
  return withTx(opts.tx, async (tx) => {
    const c = await loadClient(tx, clientId, actor);
    // Buyurtma shu mijozniki bo'lishi shart: begona (boshqa mijoz/segment) buyurtma bog'lanmaydi.
    if (
      input.orderId &&
      !(await tx.order.findFirst({ where: { id: input.orderId, clientId }, select: { id: true } }))
    ) {
      throw validationError({ orderId: ['INVALID'] });
    }
    const complaint = await tx.complaint.create({
      data: {
        clientId,
        text: input.text,
        orderId: input.orderId ?? null,
        createdById: userIdOf(actor),
      },
    });
    await writeClientEvent(tx, {
      clientId,
      actor,
      type: 'complaint.created',
      data: { complaintId: complaint.id, text: input.text },
    });
    await publish(tx, 'complaint.created', {
      complaintId: complaint.id,
      clientId,
      orderId: complaint.orderId,
      text: complaint.text,
      createdById: complaint.createdById,
    });
    await publish(tx, 'client.updated', { clientId, fields: ['complaints'] }, { to: vis(c) });
    return complaint;
  });
}

export async function resolveComplaint(
  id: string,
  input: { resolution: 'REPLACED' | 'REFUNDED' | 'EXPLAINED' | 'OTHER'; comment?: string },
  actor: ServiceActor,
) {
  if (input.resolution === 'OTHER' && !input.comment)
    throw validationError({ comment: ['REQUIRED'] });
  return transaction(async (tx) => {
    const row = await tx.complaint.findUnique({
      where: { id },
      select: { clientId: true, status: true },
    });
    if (!row) throw new AppError('NOT_FOUND');
    await loadClient(tx, row.clientId, actor);
    if (row.status === 'RESOLVED')
      throw new AppError('CONFLICT', { details: { status: row.status } });
    const updated = await tx.complaint.update({
      where: { id },
      data: {
        status: 'RESOLVED',
        resolution: input.resolution,
        resolutionComment: input.comment ?? null,
        resolvedById: userIdOf(actor),
        resolvedAt: new Date(),
      },
    });
    await writeClientEvent(tx, {
      clientId: row.clientId,
      actor,
      type: 'complaint.resolved',
      data: { complaintId: id, resolution: input.resolution, comment: input.comment ?? null },
    });
    return updated;
  });
}

export async function listComplaints(clientId: string, actor: ServiceActor) {
  await loadClient(prisma, clientId, actor);
  const items = await prisma.complaint.findMany({
    where: { clientId },
    orderBy: { createdAt: 'desc' },
  });
  return { items };
}

// --- Tovar so'rovlari ---

const vis = (c: { segment: Visibility['segment']; ownerId: string | null }): Visibility => ({
  segment: c.segment,
  ownerId: c.ownerId,
});

/** Ichki: so'rov yaratish (`loseDeal` + `OUT_OF_STOCK` ham shuni chaqiradi). */
export async function createProductRequestTx(
  tx: Tx,
  input: {
    clientId: string;
    dealId?: string | null;
    vehicleId?: string | null;
    text: string;
    actor: ServiceActor;
    vis: Visibility;
  },
) {
  const pr = await tx.productRequest.create({
    data: {
      clientId: input.clientId,
      dealId: input.dealId ?? null,
      vehicleId: input.vehicleId ?? null,
      text: input.text,
      createdById: userIdOf(input.actor),
    },
  });
  await tx.client.update({
    where: { id: input.clientId },
    data: { waitingForProduct: true, version: { increment: 1 } },
  });
  await writeClientEvent(tx, {
    clientId: input.clientId,
    dealId: input.dealId ?? null,
    actor: input.actor,
    type: 'product_request.created',
    data: { productRequestId: pr.id, text: input.text },
  });
  await publish(tx, 'product_request.created', {
    productRequestId: pr.id,
    clientId: input.clientId,
    dealId: pr.dealId,
    text: pr.text,
    createdById: pr.createdById,
  });
  await publish(
    tx,
    'client.updated',
    { clientId: input.clientId, fields: ['waitingForProduct'] },
    { to: input.vis },
  );
  return pr;
}

export async function createProductRequest(
  clientId: string,
  input: { text: string; dealId?: string; vehicleId?: string },
  actor: ServiceActor,
  opts: Opts = {},
) {
  return withTx(opts.tx, async (tx) => {
    const c = await loadClient(tx, clientId, actor);
    if (input.dealId) {
      const d = await tx.deal.findFirst({
        where: { id: input.dealId, clientId },
        select: { id: true },
      });
      if (!d) throw validationError({ dealId: ['NOT_FOUND'] });
    }
    if (input.vehicleId) {
      const v = await tx.clientVehicle.findFirst({
        where: { id: input.vehicleId, clientId },
        select: { id: true },
      });
      if (!v) throw validationError({ vehicleId: ['NOT_FOUND'] });
    }
    return createProductRequestTx(tx, { clientId, ...input, actor, vis: vis(c) });
  });
}

/** Oxirgi `PENDING` so'rov yopilganda `waitingForProduct = false` (1.12.2). */
async function syncWaiting(tx: Tx, clientId: string) {
  const pending = await tx.productRequest.count({ where: { clientId, status: 'PENDING' } });
  if (pending === 0) {
    await tx.client.updateMany({
      where: { id: clientId, waitingForProduct: true },
      data: { waitingForProduct: false, version: { increment: 1 } },
    });
  }
}

export async function resolveProductRequest(
  id: string,
  input: {
    resolution: 'TOLD_CLIENT' | 'CLIENT_BOUGHT' | 'NOT_NEEDED' | 'OTHER' | 'FOUND';
    comment?: string;
  },
  actor: ServiceActor,
) {
  if (input.resolution === 'OTHER' && !input.comment)
    throw validationError({ comment: ['REQUIRED'] });
  return transaction(async (tx) => {
    const row = await tx.productRequest.findUnique({
      where: { id },
      select: { clientId: true, status: true },
    });
    if (!row) throw new AppError('NOT_FOUND');
    await loadClient(tx, row.clientId, actor);
    if (row.status === 'RESOLVED')
      throw new AppError('CONFLICT', { details: { status: row.status } });
    const updated = await tx.productRequest.update({
      where: { id },
      data: {
        status: 'RESOLVED',
        resolution: input.resolution,
        resolutionComment: input.comment ?? null,
        resolvedById: userIdOf(actor),
        resolvedAt: new Date(),
      },
    });
    await syncWaiting(tx, row.clientId);
    await writeClientEvent(tx, {
      clientId: row.clientId,
      actor,
      type: 'product_request.resolved',
      data: { productRequestId: id, resolution: input.resolution },
    });
    return updated;
  });
}

/** `resolvePendingProductRequests` (S.3.2, 3-modul): hamma `PENDING` so'rovlar yopiladi. */
export async function resolvePendingProductRequests(
  clientId: string,
  input: { resolution: 'FOUND'; actor: ServiceActor },
  opts: Opts = {},
): Promise<{ count: number }> {
  return withTx(opts.tx, async (tx) => {
    const { count } = await tx.productRequest.updateMany({
      where: { clientId, status: 'PENDING' },
      data: {
        status: 'RESOLVED',
        resolution: input.resolution,
        resolvedById: userIdOf(input.actor),
        resolvedAt: new Date(),
      },
    });
    if (count) {
      await syncWaiting(tx, clientId);
      await writeClientEvent(tx, {
        clientId,
        actor: input.actor,
        type: 'product_request.resolved',
        data: { resolution: input.resolution, count },
      });
    }
    return { count };
  });
}

export async function listProductRequests(clientId: string, actor: ServiceActor) {
  await loadClient(prisma, clientId, actor);
  const items = await prisma.productRequest.findMany({
    where: { clientId },
    orderBy: { createdAt: 'desc' },
  });
  return { items };
}
