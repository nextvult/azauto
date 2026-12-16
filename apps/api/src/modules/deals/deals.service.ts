import { LOST_REASON_MERGED, type DealStatus, type Segment } from '@azauto/shared';
import { actorRefOf, isUserActor, type ServiceActor } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import {
  isUniqueViolation,
  prisma,
  withTx,
  type Db,
  type Prisma,
  type Tx,
} from '../../lib/prisma.js';
import { localDate, zonedTimeToUtc, addDays } from '../../lib/time.js';
import {
  publish,
  roomsFor,
  socketOut,
  writeClientEvent,
  type Visibility,
} from '../clients/crm.events.js';
import { createProductRequestTx } from '../clients/requests.service.js';
import { getFirstStage, requireStage } from '../pipeline/pipeline.service.js';
import { getCompanyTimezone, getSetting } from '../settings/settings.service.js';

/** Murojaatlar (1.2, 1.7) va boshqa modullarga beriladigan murojaat servislari (S.3.2). */

export type Opts = { tx?: Tx };

export const dealSelect = {
  id: true,
  number: true,
  clientId: true,
  segment: true,
  status: true,
  stageId: true,
  vehicleId: true,
  amount: true,
  wonAmount: true,
  needsReply: true,
  note: true,
  lostReasonCode: true,
  lostComment: true,
  spamReason: true,
  closedAt: true,
  stageChangedAt: true,
  stageChangedManuallyAt: true,
  primaryTaskId: true,
  primaryTaskDueAt: true,
  lastActivityAt: true,
  createdAt: true,
  updatedAt: true,
  version: true,
} satisfies Prisma.DealSelect;

export type DealRow = Prisma.DealGetPayload<{ select: typeof dealSelect }>;

export const ACTIVE: DealStatus[] = ['UNSORTED', 'OPEN', 'SPAM'];

export function dealView(d: DealRow) {
  const { primaryTaskId, primaryTaskDueAt, ...rest } = d;
  return {
    ...rest,
    primaryTask: primaryTaskId
      ? {
          id: primaryTaskId,
          dueAt: primaryTaskDueAt,
          isOverdue: !!primaryTaskDueAt && primaryTaskDueAt.getTime() < Date.now(),
        }
      : null,
  };
}

// --- O'qish ---

/** `getDealById` (S.3.2). */
export async function getDealById(dealId: string, opts: Opts = {}): Promise<DealRow | null> {
  return (opts.tx ?? prisma).deal.findUnique({ where: { id: dealId }, select: dealSelect });
}

/** `getActiveDeal` (S.3.2): `UNSORTED`, `OPEN` yoki `SPAM`. */
export async function getActiveDeal(clientId: string, opts: Opts = {}): Promise<DealRow | null> {
  return (opts.tx ?? prisma).deal.findFirst({
    where: { clientId, status: { in: ACTIVE } },
    select: dealSelect,
  });
}

/** API uchun: joriy segmentdagi, o'chirilmagan mijozning murojaati. */
export async function getDealForActor(actor: ServiceActor, dealId: string) {
  const d = await prisma.deal.findFirst({
    where: {
      id: dealId,
      client: { deletedAt: null },
      ...(isUserActor(actor) ? { segment: actor.segment } : {}),
    },
    select: dealSelect,
  });
  if (!d) throw new AppError('DEAL_NOT_FOUND');
  return dealView(d);
}

interface Loaded {
  deal: DealRow;
  vis: Visibility;
}

/**
 * Amal uchun murojaatni qulflab o'qish (`FOR UPDATE`) va tekshirish. Qulf tartibi hamma joyda
 * bir xil (2.24, 33-qaror): avval mijoz qatori (`FOR NO KEY UPDATE`), keyin murojaat. Aks holda
 * mijoz qulfini olib murojaatga yozadigan tranzaksiya (3-modul vazifalari) bilan deadlock bo'lardi.
 */
async function loadForAction(
  tx: Tx,
  dealId: string,
  actor: ServiceActor,
  version: number | undefined,
): Promise<Loaded> {
  let deal;
  for (let attempt = 0; ; attempt++) {
    const head = await tx.deal.findUnique({ where: { id: dealId }, select: { clientId: true } });
    if (!head) throw new AppError('DEAL_NOT_FOUND');
    await tx.$queryRaw`SELECT id FROM "Client" WHERE id = ${head.clientId}::uuid FOR NO KEY UPDATE`;
    await tx.$queryRaw`SELECT id FROM "Deal" WHERE id = ${dealId}::uuid FOR UPDATE`;
    deal = await tx.deal.findUnique({
      where: { id: dealId },
      select: { ...dealSelect, client: { select: { ownerId: true, deletedAt: true } } },
    });
    // Qulf kutilayotganda murojaat boshqa kartaga ko'chgan bo'lsa (birlashtirish) — qaytadan.
    if (!deal || deal.clientId === head.clientId || attempt >= 2) break;
  }
  if (!deal || deal.client.deletedAt) throw new AppError('DEAL_NOT_FOUND');
  if (isUserActor(actor) && deal.segment !== actor.segment) throw new AppError('DEAL_NOT_FOUND');
  if (version !== undefined && version !== deal.version) {
    throw new AppError('CONFLICT', { details: { version: deal.version } });
  }
  const { client, ...rest } = deal;
  return { deal: rest, vis: { segment: deal.segment, ownerId: client.ownerId } };
}

async function update(tx: Tx, id: string, data: Prisma.DealUncheckedUpdateInput) {
  return tx.deal.update({
    where: { id },
    data: { ...data, version: { increment: 1 } },
    select: dealSelect,
  });
}

/** Socket payloadi uchun (S.4.2: «payload + version»). */
const ver = (d: DealRow) => ({ extra: { version: d.version } });

// --- Yaratish (ichki) ---

export async function createDeal(
  tx: Tx,
  input: {
    clientId: string;
    segment: Segment;
    status: 'UNSORTED' | 'OPEN';
    stageId: string | null;
    actor: ServiceActor;
    ownerId: string | null;
    note?: string | null;
    vehicleId?: string | null;
    amount?: string | null;
    needsReply?: boolean;
    leadSourceId?: string | null;
  },
): Promise<DealRow> {
  const now = new Date();
  let deal: DealRow;
  try {
    deal = await tx.deal.create({
      data: {
        clientId: input.clientId,
        segment: input.segment,
        status: input.status,
        stageId: input.stageId,
        note: input.note ?? null,
        vehicleId: input.vehicleId ?? null,
        amount: input.amount ?? null,
        needsReply: input.needsReply ?? false,
        stageChangedAt: input.stageId ? now : null,
        lastActivityAt: now,
      },
      select: dealSelect,
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new AppError('DEAL_ACTIVE_EXISTS');
    throw err;
  }
  await writeClientEvent(tx, {
    clientId: input.clientId,
    dealId: deal.id,
    actor: input.actor,
    type: 'deal.created',
    data: { status: deal.status, stageId: deal.stageId, number: deal.number },
  });
  await publish(
    tx,
    'deal.created',
    {
      dealId: deal.id,
      clientId: input.clientId,
      segment: input.segment,
      status: deal.status,
      leadSourceId: input.leadSourceId ?? null,
    },
    { to: { segment: input.segment, ownerId: input.ownerId }, ...ver(deal) },
  );
  return deal;
}

/** `UNSORTED` murojaatni 1-bosqichga (`OPEN`) o'tkazish (qabul, biriktirish, taqsimlash). */
export async function openUnsorted(
  tx: Tx,
  deal: Pick<DealRow, 'id' | 'clientId' | 'segment' | 'status' | 'stageId'>,
  actor: ServiceActor,
  vis: Visibility,
): Promise<DealRow | null> {
  if (deal.status !== 'UNSORTED') return null;
  const first = await getFirstStage(deal.segment, tx);
  const now = new Date();
  const updated = await update(tx, deal.id, {
    status: 'OPEN',
    stageId: first.id,
    stageChangedAt: now,
  });
  await writeClientEvent(tx, {
    clientId: deal.clientId,
    dealId: deal.id,
    actor,
    type: 'deal.stage_changed',
    data: { from: null, to: first.id, fromStatus: 'UNSORTED' },
  });
  await publish(
    tx,
    'deal.stage_changed',
    {
      dealId: deal.id,
      clientId: deal.clientId,
      segment: deal.segment,
      from: null,
      to: first.id,
      toRole: first.role,
      actorType: actorRefOf(actor).type,
      at: now.toISOString(),
    },
    { to: vis, ...ver(updated) },
  );
  return updated;
}

// --- 6-modul --- tarixdagi avtomatik sabab (`ClientEvent.data.reason`, 6.11.2): AI/SYSTEM actor
// `reasonCode` bilan kelsa yoziladi (`ai.price_given`, `silence.second` …).
function autoReason(actor: ServiceActor): { reason?: string; ruleKey?: string } {
  if (isUserActor(actor) || !actor.reasonCode) return {};
  return { reason: actor.reasonCode, ...(actor.ruleKey ? { ruleKey: actor.ruleKey } : {}) };
}

// --- 1.7.1 Bosqich ---

export async function changeDealStage(
  dealId: string,
  input: { stageId: string; expectedFromStageId?: string | null; version?: number },
  actor: ServiceActor,
  opts: Opts = {},
): Promise<{ result: 'CHANGED' | 'STATE_CHANGED'; deal: DealRow }> {
  return withTx(opts.tx, async (tx) => {
    const { deal, vis } = await loadForAction(tx, dealId, actor, input.version);
    if (
      input.expectedFromStageId !== undefined &&
      (deal.stageId !== input.expectedFromStageId || deal.status !== 'OPEN')
    ) {
      return { result: 'STATE_CHANGED' as const, deal };
    }
    if (deal.status !== 'OPEN' && deal.status !== 'UNSORTED') {
      throw new AppError('DEAL_INVALID_STATUS', { details: { status: deal.status } });
    }
    const stage = await requireStage(tx, deal.segment, input.stageId);
    if (deal.status === 'OPEN' && deal.stageId === stage.id) return { result: 'CHANGED', deal };
    const now = new Date();
    const updated = await update(tx, deal.id, {
      status: 'OPEN',
      stageId: stage.id,
      stageChangedAt: now,
      // 6-modul AI qoidasi xodim o'zgartirgan bosqichga 3 kun tegmaydi (S.9.4, 9-band).
      ...(isUserActor(actor) ? { stageChangedManuallyAt: now } : {}),
    });
    await writeClientEvent(tx, {
      clientId: deal.clientId,
      dealId: deal.id,
      actor,
      type: 'deal.stage_changed',
      data: { from: deal.stageId, to: stage.id, ...autoReason(actor) },
    });
    await publish(
      tx,
      'deal.stage_changed',
      {
        dealId: deal.id,
        clientId: deal.clientId,
        segment: deal.segment,
        from: deal.stageId,
        to: stage.id,
        toRole: stage.role,
        actorType: actorRefOf(actor).type,
        at: now.toISOString(),
      },
      { to: vis, ...ver(updated) },
    );
    return { result: 'CHANGED', deal: updated };
  });
}

// --- 1.7.2 Sotildi ---

async function closeWon(
  tx: Tx,
  loaded: Loaded,
  actor: ServiceActor,
  input: { amount?: string | null; manual: boolean; orderId?: string | null },
): Promise<DealRow> {
  const { deal, vis } = loaded;
  const now = new Date();
  const updated = await update(tx, deal.id, {
    status: 'WON',
    closedAt: now,
    wonAmount: input.amount ?? null,
    needsReply: false,
  });
  await writeClientEvent(tx, {
    clientId: deal.clientId,
    dealId: deal.id,
    actor,
    type: 'deal.won',
    data: { manual: input.manual, amount: input.amount ?? null, orderId: input.orderId ?? null },
  });
  await publish(
    tx,
    'deal.closed',
    { dealId: deal.id, clientId: deal.clientId, status: 'WON', reasonCode: null },
    { to: vis, ...ver(updated) },
  );
  await publish(tx, 'deal.won', {
    dealId: deal.id,
    clientId: deal.clientId,
    amount: input.amount ?? null,
    manual: input.manual,
    orderId: input.orderId ?? null,
    closedAt: now.toISOString(),
  });
  return updated;
}

export async function winDeal(
  dealId: string,
  input: { amount?: string; version?: number },
  actor: ServiceActor,
  opts: Opts = {},
): Promise<DealRow> {
  if (await getSetting('sales.wonOnlyFromOrder')) throw new AppError('DEAL_WON_ONLY_FROM_ORDER');
  return withTx(opts.tx, async (tx) => {
    const loaded = await loadForAction(tx, dealId, actor, input.version);
    if (loaded.deal.status !== 'OPEN' && loaded.deal.status !== 'UNSORTED') {
      throw new AppError('DEAL_INVALID_STATUS', { details: { status: loaded.deal.status } });
    }
    return closeWon(tx, loaded, actor, { amount: input.amount ?? null, manual: true });
  });
}

/** `winDealFromOrder` (S.3.2, 4-modul). Allaqachon `WON` bo'lsa o'zgarmaydi. */
export async function winDealFromOrder(
  dealId: string,
  input: { orderId: string; amount: string },
  actor: ServiceActor,
  opts: Opts = {},
): Promise<DealRow> {
  return withTx(opts.tx, async (tx) => {
    const loaded = await loadForAction(tx, dealId, actor, undefined);
    if (loaded.deal.status === 'WON') return loaded.deal;
    if (loaded.deal.status !== 'OPEN' && loaded.deal.status !== 'UNSORTED') {
      throw new AppError('DEAL_INVALID_STATUS', { details: { status: loaded.deal.status } });
    }
    return closeWon(tx, loaded, actor, {
      amount: input.amount,
      manual: false,
      orderId: input.orderId,
    });
  });
}

// --- 1.7.3 Olmadi ---

export async function loseDeal(
  dealId: string,
  input: {
    reasonCode: string;
    comment?: string;
    commentCode?: string;
    productText?: string;
    version?: number;
  },
  actor: ServiceActor,
  opts: Opts = {},
): Promise<DealRow> {
  const reasons = await getSetting('deals.lostReasons');
  const reason = reasons.find((r) => r.code === input.reasonCode);
  if (!reason)
    throw new AppError('DEAL_LOST_REASON_INVALID', { details: { reasonCode: input.reasonCode } });
  if (reason.requiresComment && !input.comment && !input.commentCode) {
    throw validationError({ comment: ['REQUIRED'] });
  }
  if (reason.requiresProduct && !input.productText) {
    throw validationError({ productText: ['REQUIRED'] });
  }
  return withTx(opts.tx, async (tx) => {
    const { deal, vis } = await loadForAction(tx, dealId, actor, input.version);
    if (deal.status !== 'OPEN' && deal.status !== 'UNSORTED') {
      throw new AppError('DEAL_INVALID_STATUS', { details: { status: deal.status } });
    }
    const updated = await update(tx, deal.id, {
      status: 'LOST',
      lostReasonCode: reason.code,
      // Avto-yopish matni kod bilan (S.9.4, 11-band): matnni frontend yasaydi.
      lostComment: input.commentCode ? null : (input.comment ?? null),
      closedAt: new Date(),
      needsReply: false,
    });
    await writeClientEvent(tx, {
      clientId: deal.clientId,
      dealId: deal.id,
      actor,
      type: 'deal.lost',
      data: {
        reasonCode: reason.code,
        comment: input.comment ?? null,
        commentCode: input.commentCode ?? null,
        productText: input.productText ?? null,
        ...autoReason(actor),
      },
    });
    if (reason.requiresProduct && input.productText) {
      await createProductRequestTx(tx, {
        clientId: deal.clientId,
        dealId: deal.id,
        vehicleId: deal.vehicleId,
        text: input.productText,
        actor,
        vis,
      });
    }
    await publish(
      tx,
      'deal.closed',
      { dealId: deal.id, clientId: deal.clientId, status: 'LOST', reasonCode: reason.code },
      { to: vis, ...ver(updated) },
    );
    return updated;
  });
}

/** Birlashtirishda ikkinchi faol murojaatni yopish (1.15.2, 3-qadam). */
export async function closeAsMerged(tx: Tx, dealId: string, vis: Visibility) {
  const d = await update(tx, dealId, {
    status: 'LOST',
    lostReasonCode: LOST_REASON_MERGED,
    closedAt: new Date(),
    needsReply: false,
  });
  await publish(
    tx,
    'deal.closed',
    { dealId, clientId: d.clientId, status: 'LOST', reasonCode: LOST_REASON_MERGED },
    { to: vis, ...ver(d) },
  );
  return d;
}

// --- 1.7.4 Spam ---

export async function markSpam(
  dealId: string,
  input: { reason: 'AD_SPAM' | 'WRONG_CHAT'; comment?: string; version?: number },
  actor: ServiceActor,
  opts: Opts = {},
): Promise<DealRow> {
  return withTx(opts.tx, async (tx) => {
    const { deal, vis } = await loadForAction(tx, dealId, actor, input.version);
    if (deal.status !== 'OPEN' && deal.status !== 'UNSORTED') {
      throw new AppError('DEAL_INVALID_STATUS', { details: { status: deal.status } });
    }
    const updated = await update(tx, deal.id, {
      status: 'SPAM',
      spamReason: input.reason,
      closedAt: new Date(),
      needsReply: false,
    });
    await writeClientEvent(tx, {
      clientId: deal.clientId,
      dealId: deal.id,
      actor,
      type: 'deal.spam',
      data: { reason: input.reason, comment: input.comment ?? null },
    });
    await publish(
      tx,
      'deal.closed',
      { dealId: deal.id, clientId: deal.clientId, status: 'SPAM', reasonCode: input.reason },
      { to: vis, ...ver(updated) },
    );
    return updated;
  });
}

// --- 1.7.5 Qayta ochish ---

export async function reopenDeal(
  dealId: string,
  input: { reason: string; version?: number },
  actor: ServiceActor,
  opts: Opts = {},
): Promise<DealRow> {
  return withTx(opts.tx, async (tx) => {
    const { deal, vis } = await loadForAction(tx, dealId, actor, input.version);
    if (deal.status !== 'WON' && deal.status !== 'LOST' && deal.status !== 'SPAM') {
      throw new AppError('DEAL_INVALID_STATUS', { details: { status: deal.status } });
    }
    if (
      deal.status === 'SPAM' &&
      isUserActor(actor) &&
      !actor.permissions.has('deals.reopenSpam')
    ) {
      throw new AppError('FORBIDDEN', { details: { required: ['deals.reopenSpam'] } });
    }
    const other = await tx.deal.findFirst({
      where: { clientId: deal.clientId, status: { in: ACTIVE }, id: { not: deal.id } },
      select: { id: true },
    });
    if (other) throw new AppError('DEAL_ACTIVE_EXISTS', { details: { dealId: other.id } });
    const first = await getFirstStage(deal.segment, tx);
    const now = new Date();
    let updated: DealRow;
    try {
      updated = await update(tx, deal.id, {
        status: 'OPEN',
        stageId: first.id,
        stageChangedAt: now,
        needsReply: true,
        closedAt: null,
        wonAmount: null,
        lostReasonCode: null,
        lostComment: null,
        spamReason: null,
        lastActivityAt: now,
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new AppError('DEAL_ACTIVE_EXISTS');
      throw err;
    }
    await writeClientEvent(tx, {
      clientId: deal.clientId,
      dealId: deal.id,
      actor,
      type: 'deal.reopened',
      data: { reason: input.reason, fromStatus: deal.status },
    });
    await publish(
      tx,
      'deal.reopened',
      { dealId: deal.id, clientId: deal.clientId },
      { to: vis, ...ver(updated) },
    );
    return updated;
  });
}

// --- 1.7.6 Mashina va summa ---

export async function patchDeal(
  dealId: string,
  input: { vehicleId?: string | null; amount?: string | null; version: number },
  actor: ServiceActor,
  opts: Opts = {},
): Promise<DealRow> {
  return withTx(opts.tx, async (tx) => {
    const { deal } = await loadForAction(tx, dealId, actor, input.version);
    const data: Prisma.DealUncheckedUpdateInput = {};
    if (input.vehicleId !== undefined && input.vehicleId !== deal.vehicleId) {
      if (input.vehicleId) {
        const v = await tx.clientVehicle.findFirst({
          where: { id: input.vehicleId, clientId: deal.clientId },
          select: { id: true },
        });
        if (!v) throw validationError({ vehicleId: ['NOT_FOUND'] });
      }
      data.vehicleId = input.vehicleId;
      await writeClientEvent(tx, {
        clientId: deal.clientId,
        dealId: deal.id,
        actor,
        type: 'deal.vehicle_selected',
        data: { from: deal.vehicleId, to: input.vehicleId },
      });
    }
    const curAmount = deal.amount?.toFixed(2) ?? null;
    const newAmount =
      input.amount === undefined
        ? undefined
        : input.amount === null
          ? null
          : Number(input.amount).toFixed(2);
    if (newAmount !== undefined && newAmount !== curAmount) {
      data.amount = newAmount;
      await writeClientEvent(tx, {
        clientId: deal.clientId,
        dealId: deal.id,
        actor,
        type: 'deal.amount_changed',
        data: { from: curAmount, to: newAmount },
      });
    }
    if (!Object.keys(data).length) return deal;
    return update(tx, deal.id, data);
  });
}

// --- «Javob kerak» (1.7.7, S.3.2) ---

async function setNeedsReply(clientId: string, value: boolean, opts: Opts) {
  await withTx(opts.tx, async (tx) => {
    await tx.deal.updateMany({
      where: { clientId, status: { in: ACTIVE }, needsReply: !value },
      data: { needsReply: value, version: { increment: 1 } },
    });
  });
}

/** `markNeedsReply` (S.3.2, 2-modul). */
export const markNeedsReply = (clientId: string, opts: Opts = {}) =>
  setNeedsReply(clientId, true, opts);
/** `clearNeedsReply` (S.3.2, 2-modul). */
export const clearNeedsReply = (clientId: string, opts: Opts = {}) =>
  setNeedsReply(clientId, false, opts);

export async function markUnread(dealId: string, actor: ServiceActor): Promise<DealRow> {
  return withTx(undefined, async (tx) => {
    const { deal } = await loadForAction(tx, dealId, actor, undefined);
    if (deal.needsReply) return deal;
    return update(tx, deal.id, { needsReply: true });
  });
}

// --- Boshqa modullar uchun ---

/** `ensureActiveDealForOrder` (S.3.2, 4-modul): faol murojaat bo'lmasa `OPEN` ochiladi. */
export async function ensureActiveDealForOrder(
  clientId: string,
  input: { amount?: string | null; stageId?: string },
  actor: ServiceActor,
  opts: Opts = {},
): Promise<{ dealId: string }> {
  return withTx(opts.tx, async (tx) => {
    const client = await tx.client.findFirst({
      where: { id: clientId, deletedAt: null },
      select: { id: true, segment: true, ownerId: true },
    });
    if (!client) throw new AppError('CLIENT_NOT_FOUND');
    const vis = { segment: client.segment, ownerId: client.ownerId };
    const active = await getActiveDeal(clientId, { tx });
    if (active) {
      if (active.status === 'UNSORTED') await openUnsorted(tx, active, actor, vis);
      if (active.status === 'SPAM') {
        // Spam deb belgilangan mijoz buyurtma berdi: o'sha murojaat voronkaga qaytadi.
        const first = await getFirstStage(client.segment, tx);
        await update(tx, active.id, {
          status: 'OPEN',
          stageId: first.id,
          stageChangedAt: new Date(),
          spamReason: null,
          closedAt: null,
        });
        await writeClientEvent(tx, {
          clientId,
          dealId: active.id,
          actor,
          type: 'deal.reopened',
          data: { reason: 'ORDER', fromStatus: 'SPAM' },
        });
        await publish(tx, 'deal.reopened', { dealId: active.id, clientId }, { to: vis });
      }
      // 4.17.2: `OPEN` va `stageId` berilgan bo'lsa — shu bosqichga (optom buyurtma, 4.9.1).
      if (input.stageId && active.status !== 'SPAM') {
        const cur = await tx.deal.findUniqueOrThrow({
          where: { id: active.id },
          select: { status: true, stageId: true },
        });
        if (cur.status === 'OPEN' && cur.stageId !== input.stageId) {
          await changeDealStage(active.id, { stageId: input.stageId }, actor, { tx });
        }
      }
      if (input.amount != null) await update(tx, active.id, { amount: input.amount });
      return { dealId: active.id };
    }
    const stage = input.stageId
      ? await requireStage(tx, client.segment, input.stageId)
      : await getFirstStage(client.segment, tx);
    const deal = await createDeal(tx, {
      clientId,
      segment: client.segment,
      status: 'OPEN',
      stageId: stage.id,
      actor,
      ownerId: client.ownerId,
      amount: input.amount ?? null,
    });
    return { dealId: deal.id };
  });
}

/** `setDealPrimaryTask` (S.3.2, 3-modul). Socket: `deal.primary_task_changed`. */
export async function setDealPrimaryTask(
  dealId: string,
  task: { taskId: string; dueAt: Date } | null,
  opts: Opts = {},
): Promise<void> {
  await withTx(opts.tx, async (tx) => {
    const d = await tx.deal.update({
      where: { id: dealId },
      data: { primaryTaskId: task?.taskId ?? null, primaryTaskDueAt: task?.dueAt ?? null },
      select: { clientId: true, segment: true, client: { select: { ownerId: true } } },
    });
    socketOut(
      tx,
      roomsFor({ segment: d.segment, ownerId: d.client.ownerId }),
      'deal.primary_task_changed',
      {
        dealId,
        clientId: d.clientId,
        primaryTask: task
          ? { id: task.taskId, dueAt: task.dueAt.toISOString(), isOverdue: task.dueAt < new Date() }
          : null,
      },
    );
  });
}

/** `getLeadsDayStats` (S.3.2, 6-modul hisobotlari). `date` — mahalliy `YYYY-MM-DD`. */
export async function getLeadsDayStats(
  input: { segment: Segment; date?: string },
  db: Db = prisma,
) {
  const tz = await getCompanyTimezone();
  const date = input.date ?? localDate(new Date(), tz);
  const from = zonedTimeToUtc(date, '00:00', tz);
  const to = zonedTimeToUtc(addDays(date, 1), '00:00', tz);
  const [newDeals, wonToday, unsortedNow] = await Promise.all([
    db.deal.count({ where: { segment: input.segment, createdAt: { gte: from, lt: to } } }),
    db.deal.count({
      where: { segment: input.segment, status: 'WON', closedAt: { gte: from, lt: to } },
    }),
    db.deal.count({
      where: { segment: input.segment, status: 'UNSORTED', client: { deletedAt: null } },
    }),
  ]);
  return { newDeals, wonToday, unsortedNow };
}
