import { normalizeCode, WHOLESALE_STAGES, type Segment, type WholesaleStage } from '@azauto/shared';
import { metaOf, type Actor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { Prisma, prisma, transaction } from '../../lib/prisma.js';
import { logger } from '../../lib/logger.js';
import { writeAudit } from '../audit/audit.service.js';
import { recordClientEvent } from '../clients/clients.service.js';
import { searchClientIds } from '../clients/clients.list.js';
import { canSendToClient, sendMessageAsUser } from '../conversations/send.service.js';
import { getSetting } from '../settings/settings.service.js';
import { D, formatUzs, max0, money, qtyOut } from './money.js';
import {
  labelOf,
  lockOrder,
  orderPrefix,
  orderResponse,
  parseOrderNumber,
  recalcClientPurchases,
} from './orders.core.js';
import { finishDelivery } from './orders.lifecycle.js';
import { recalcOrderMoney, validateSinglePayment, type PaymentInput } from './orders.money.js';
import { clientPriceType, priceFor, priceView } from './pricing.js';
import { getCurrentRate } from './fx.service.js';
import { CATALOG_ROOMS, orderRooms, publishSales } from './sales.events.js';
import { applyStock, lockStocks } from './stock.service.js';

/** Optom: doska, bosqichlar, nasiyaga to'lov, ro'yxatni matndan qo'shish (4.9). */

function requireWholesale(actor: Actor) {
  if (actor.segment !== 'WHOLESALE') throw new AppError('ORDER_WRONG_SEGMENT');
}

// --- Doska (4.9.3) ---

async function boardConds(actor: Actor, q?: string): Promise<Prisma.Sql[] | null> {
  const conds = [
    Prisma.sql`o.segment = 'WHOLESALE'`,
    Prisma.sql`o."clientHidden" = false`,
    Prisma.sql`o.status <> 'CANCELLED'`,
    Prisma.sql`o."wholesaleStage" IS NOT NULL`,
  ];
  if (!actor.permissions.has('orders.readAll'))
    conds.push(Prisma.sql`o."sellerId" = ${actor.userId}::uuid`);
  if (q) {
    const n = parseOrderNumber(q);
    const ids = await searchClientIds(q, 'WHOLESALE', 500);
    const parts: Prisma.Sql[] = [];
    if (n !== null) parts.push(Prisma.sql`o.number = ${n}`);
    if (ids.length) parts.push(Prisma.sql`o."clientId" = ANY(${ids}::uuid[])`);
    // Do'kon nomi (optom profili).
    parts.push(Prisma.sql`EXISTS (SELECT 1 FROM "ClientWholesaleProfile" w WHERE w."clientId" = o."clientId"
      AND w."shopName" ILIKE ${`%${q.replace(/[%_\\]/g, '\\$&')}%`})`);
    conds.push(Prisma.sql`(${Prisma.join(parts, ' OR ')})`);
  }
  return conds;
}

interface CardRow {
  id: string;
  number: number;
  createdAt: Date;
  shopName: string | null;
  clientName: string;
  itemsQuantity: string;
  totalUzs: string;
  acceptedUzs: string;
  wholesaleStage: WholesaleStage;
  wholesaleStageChangedAt: Date;
  version: number;
}

const cardView = (prefix: string) => (r: CardRow) => ({
  id: r.id,
  number: r.number,
  label: labelOf(prefix, r.number),
  createdAt: r.createdAt,
  shopName: r.shopName,
  clientName: r.clientName,
  itemsQuantity: qtyOut(r.itemsQuantity),
  totalUzs: money(r.totalUzs),
  ...(r.wholesaleStage === 'PAID'
    ? {}
    : { debtUzs: money(max0(D(r.totalUzs).minus(r.acceptedUzs))) }),
  wholesaleStageChangedAt: r.wholesaleStageChangedAt,
  version: r.version,
});

const enc = (t: Date, id: string) => Buffer.from(`${t.toISOString()}|${id}`).toString('base64url');
function dec(c?: string): { t: Date; i: string } | null {
  if (!c) return null;
  const [t, i] = Buffer.from(c, 'base64url').toString().split('|');
  const d = new Date(t ?? '');
  if (Number.isNaN(d.getTime()) || !/^[0-9a-f-]{36}$/.test(i ?? '')) {
    throw new AppError('VALIDATION_ERROR', { details: { fields: { cursor: ['INVALID'] } } });
  }
  return { t: d, i: i! };
}

async function columnItems(
  conds: Prisma.Sql[],
  stage: WholesaleStage,
  limit: number,
  cursor?: string,
) {
  const c = dec(cursor);
  const rows = await prisma.$queryRaw<CardRow[]>`
    SELECT o.id, o.number, o."createdAt", w."shopName", cl.name AS "clientName",
      o."itemsQuantity"::text AS "itemsQuantity", o."totalUzs"::text AS "totalUzs",
      o."acceptedUzs"::text AS "acceptedUzs", o."wholesaleStage"::text AS "wholesaleStage",
      o."wholesaleStageChangedAt", o.version
    FROM "Order" o JOIN "Client" cl ON cl.id = o."clientId"
    LEFT JOIN "ClientWholesaleProfile" w ON w."clientId" = o."clientId"
    WHERE ${Prisma.join(conds, ' AND ')} AND o."wholesaleStage" = ${stage}::"WholesaleStage"
      ${c ? Prisma.sql`AND (o."wholesaleStageChangedAt", o.id) < (${c.t}, ${c.i}::uuid)` : Prisma.empty}
    ORDER BY o."wholesaleStageChangedAt" DESC, o.id DESC LIMIT ${limit + 1}`;
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    page,
    nextCursor: rows.length > limit && last ? enc(last.wholesaleStageChangedAt, last.id) : null,
  };
}

export async function getBoard(actor: Actor, q: { q?: string | undefined; includePaid: boolean }) {
  requireWholesale(actor);
  const conds = await boardConds(actor, q.q);
  const prefix = await orderPrefix();
  const stats = await prisma.$queryRaw<Array<{ stage: WholesaleStage; n: number; s: string }>>`
    SELECT o."wholesaleStage"::text AS stage, COUNT(*)::int AS n, COALESCE(SUM(o."totalUzs"), 0)::text AS s
    FROM "Order" o WHERE ${Prisma.join(conds!, ' AND ')} GROUP BY o."wholesaleStage"`;
  const byStage = new Map(stats.map((s) => [s.stage, s]));
  const columns = [];
  for (const stage of WHOLESALE_STAGES) {
    const st = byStage.get(stage);
    const base = { stage, count: st?.n ?? 0, sumUzs: money(st?.s ?? 0) };
    if (stage === 'PAID' && !q.includePaid) {
      columns.push({ ...base, items: [], nextCursor: null });
      continue;
    }
    const { page, nextCursor } = st
      ? await columnItems(conds!, stage, 20)
      : { page: [], nextCursor: null };
    columns.push({ ...base, items: page.map(cardView(prefix)), nextCursor });
  }
  return { columns };
}

export async function getBoardColumn(
  actor: Actor,
  stage: string,
  q: { q?: string | undefined; cursor?: string | undefined; limit: number },
) {
  requireWholesale(actor);
  if (!(WHOLESALE_STAGES as readonly string[]).includes(stage)) {
    throw new AppError('VALIDATION_ERROR', { details: { fields: { stage: ['INVALID'] } } });
  }
  const conds = await boardConds(actor, q.q);
  const { page, nextCursor } = await columnItems(
    conds!,
    stage as WholesaleStage,
    q.limit,
    q.cursor,
  );
  return { items: page.map(cardView(await orderPrefix())), nextCursor };
}

// --- Bosqich (4.9.3) ---

export async function changeStage(
  actor: Actor,
  orderId: string,
  body: {
    direction: 'FORWARD' | 'BACK';
    version: number;
    notify?: boolean | undefined;
    messageText?: string | undefined;
    confirmUnpaid?: boolean | undefined;
  },
) {
  requireWholesale(actor);
  let notifyClient: string | null = null;
  await transaction(async (tx) => {
    const o = await lockOrder(tx, orderId, actor, body.version);
    if (o.segment !== 'WHOLESALE') throw new AppError('ORDER_WRONG_SEGMENT');
    if (o.status === 'CANCELLED' || !o.wholesaleStage) {
      throw new AppError('ORDER_INVALID_STATUS', { details: { status: o.status } });
    }
    const idx = WHOLESALE_STAGES.indexOf(o.wholesaleStage);
    const nextIdx = body.direction === 'FORWARD' ? idx + 1 : idx - 1;
    const to = WHOLESALE_STAGES[nextIdx];
    if (!to) throw new AppError('ORDER_STAGE_EDGE');
    const from = o.wholesaleStage;
    const now = new Date();
    let stockChanged: string[] = [];
    if (to === 'PAID' && o.status === 'CONFIRMED' && o.warehouseId) {
      // Tashqi tasdiqlangan (bron qo'yilgan) optom buyurtma «To'landi»ga o'tsa bron bo'shatiladi
      // (`RELEASE`). Qoldiq CRM'da kamaytirilmaydi (4.9.1: optomda tashqi tizim yuritadi). Orqaga
      // qaytishda `status = NEW` (4.9.3): `NEW` buyurtmada bron yo'q, shuning uchun qayta qo'yilmaydi.
      const items = await tx.orderItem.findMany({
        where: { orderId },
        select: { productId: true, quantity: true },
      });
      await lockStocks(
        tx,
        items.map((i) => i.productId),
        o.warehouseId,
      );
      stockChanged = await applyStock(
        tx,
        items.map((i) => ({
          productId: i.productId,
          warehouseId: o.warehouseId!,
          type: 'RELEASE' as const,
          reservedDelta: D(i.quantity).negated(),
          orderId,
          actorId: actor.userId,
        })),
      );
    }
    if (to === 'PAID') {
      const debt = max0(D(o.totalUzs).minus(o.acceptedUzs));
      if (debt.greaterThan(0) && body.confirmUnpaid !== true) {
        throw new AppError('ORDER_UNPAID_CONFIRM_REQUIRED', { details: { debtUzs: money(debt) } });
      }
      if (debt.greaterThan(0)) {
        await tx.orderPayment.create({
          data: {
            orderId,
            method: 'SETTLEMENT',
            methodName: 'SETTLEMENT',
            currency: 'UZS',
            amount: debt,
            amountUzs: debt,
            source: 'SETTLEMENT',
            status: 'ACCEPTED',
            createdById: actor.userId,
            acceptedAt: now,
          },
        });
      }
    }
    await tx.order.update({
      where: { id: orderId },
      data: {
        wholesaleStage: to,
        wholesaleStageChangedAt: now,
        version: { increment: 1 },
        ...(to === 'PAID'
          ? {
              status: 'DELIVERED',
              confirmedAt: o.confirmedAt ?? now,
              deliveredAt: now,
              deliveredById: actor.userId,
            }
          : {}),
        ...(from === 'PAID' ? { status: 'NEW', deliveredAt: null, deliveredById: null } : {}),
      },
    });
    if (from === 'PAID') {
      await tx.orderPayment.updateMany({
        where: { orderId, source: 'SETTLEMENT', status: { not: 'VOIDED' } },
        data: { status: 'VOIDED', voidedAt: now },
      });
    }
    const money2 = await recalcOrderMoney(tx, orderId);
    await recordClientEvent(
      {
        clientId: o.clientId,
        dealId: o.dealId,
        actor,
        type: 'order.stage_changed',
        data: { orderId, number: o.number, from, to },
      },
      { tx },
    );
    await publishSales(tx, 'order.wholesale_stage_changed', { orderId, from, to }, orderRooms(o));
    if (to === 'PAID') await finishDelivery(tx, orderId, actor, { winDeal: true, audit: true });
    if (from === 'PAID') {
      await recalcClientPurchases(tx, o.clientId);
      await publishSales(
        tx,
        'order.payment_changed',
        { orderId, acceptedUzs: money(money2.acceptedUzs), paidUzs: money(money2.paidUzs) },
        orderRooms(o),
      );
    }
    if (stockChanged.length) {
      await publishSales(tx, 'stock.changed', { productIds: stockChanged }, CATALOG_ROOMS);
    }
    if (to === 'READY' && body.notify) notifyClient = o.clientId;
  });
  let notification: { sent: boolean; reason?: string } | undefined;
  if (notifyClient) {
    // Commit'dan keyin (4.9.3): xodim tugmani bosdi — bu javob hisoblanadi (2.7.2).
    const text = body.messageText ?? (await readyMessage(actor, orderId)).text;
    try {
      const r = await sendMessageAsUser({
        actor,
        clientId: notifyClient,
        text,
        idempotencyKey: `order-ready:${orderId}:${body.version}`,
      });
      notification = r.sent ? { sent: true } : { sent: false, reason: r.reason };
    } catch (err) {
      logger.warn({ err, orderId }, 'tayyor xabari yuborilmadi');
      notification = { sent: false, reason: err instanceof AppError ? err.code : 'SEND_FAILED' };
    }
  }
  return {
    order: await orderResponse(prisma, orderId, actor),
    ...(notification ? { notification } : {}),
  };
}

/** `GET /orders/:id/ready-message` (4.9.3). */
export async function readyMessage(actor: Actor, orderId: string) {
  const o = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      number: true,
      segment: true,
      totalUzs: true,
      clientId: true,
      client: { select: { locale: true } },
    },
  });
  if (!o || o.segment !== actor.segment) throw new AppError('ORDER_NOT_FOUND');
  const [tpl, prefix, can] = await Promise.all([
    getSetting('orders.wholesaleReadyText'),
    orderPrefix(),
    canSendToClient(o.clientId),
  ]);
  const text = tpl[o.client.locale]
    .replaceAll('{number}', labelOf(prefix, o.number))
    .replaceAll('{total}', formatUzs(o.totalUzs));
  return { text, canSend: can.canSend };
}

// --- Nasiyaga to'lov (4.9.4) ---

export async function addWholesalePayment(
  actor: Actor,
  orderId: string,
  body: PaymentInput & { version: number },
) {
  await transaction(async (tx) => {
    const o = await lockOrder(tx, orderId, actor, body.version);
    if (o.segment !== 'WHOLESALE') throw new AppError('ORDER_WRONG_SEGMENT');
    if (o.status !== 'NEW' && o.status !== 'DELIVERED') {
      throw new AppError('ORDER_INVALID_STATUS', { details: { status: o.status } });
    }
    const line = await validateSinglePayment(body, o.rate);
    const debt = max0(D(o.totalUzs).minus(o.acceptedUzs));
    if (line.amountUzs.greaterThan(debt)) {
      throw new AppError('ORDER_PAYMENT_EXCEEDS_TOTAL', { details: { debtUzs: money(debt) } });
    }
    const p = await tx.orderPayment.create({
      data: {
        orderId,
        method: line.method,
        methodName: line.methodName,
        currency: line.currency,
        amount: line.amount,
        amountUzs: line.amountUzs,
        firmCode: line.firmCode,
        source: 'MANUAL',
        status: 'ACCEPTED',
        createdById: actor.userId,
        acceptedAt: new Date(),
      },
      select: { id: true },
    });
    const m = await recalcOrderMoney(tx, orderId);
    await recordClientEvent(
      {
        clientId: o.clientId,
        dealId: o.dealId,
        actor,
        type: 'order.payment_added',
        data: {
          orderId,
          number: o.number,
          paymentId: p.id,
          method: line.method,
          amountUzs: money(line.amountUzs),
        },
      },
      { tx },
    );
    await writeAudit(tx, metaOf(actor), {
      action: 'order.payment_add',
      entityType: 'Order',
      entityId: orderId,
      after: {
        paymentId: p.id,
        method: line.method,
        amount: money(line.amount),
        currency: line.currency,
      },
    });
    await publishSales(
      tx,
      'order.payment_changed',
      { orderId, acceptedUzs: money(m.acceptedUzs), paidUzs: money(m.paidUzs) },
      orderRooms(o),
    );
  });
  return orderResponse(prisma, orderId, actor);
}

/**
 * `POST /orders/:id/payments/:paymentId/void` — faqat `MANUAL` va `ACCEPTED` (4.9.4). Bu nasiya
 * yo'li: faqat optom buyurtma, holati `NEW` yoki `DELIVERED` (4.9.4 sharti). Dona buyurtmaning
 * qabul qilingan to'lovi bekor qilinmaydi (chegirma sun'iy oshardi) → `ORDER_WRONG_SEGMENT`.
 * «To'landi» (`PAID`) bosqichida qarz hisob-kitob qatori bilan yopilgan: to'lovni bekor qilish
 * bosqichni buzib qarzni qayta ochardi (TZ jim) → `ORDER_INVALID_STATUS`; avval bosqich orqaga.
 */
export async function voidPayment(
  actor: Actor,
  orderId: string,
  paymentId: string,
  version?: number,
) {
  await transaction(async (tx) => {
    const o = await lockOrder(tx, orderId, actor, version);
    if (o.segment !== 'WHOLESALE') throw new AppError('ORDER_WRONG_SEGMENT');
    if ((o.status !== 'NEW' && o.status !== 'DELIVERED') || o.wholesaleStage === 'PAID') {
      throw new AppError('ORDER_INVALID_STATUS', {
        details: { status: o.status, wholesaleStage: o.wholesaleStage },
      });
    }
    const p = await tx.orderPayment.findFirst({ where: { id: paymentId, orderId } });
    if (!p) throw new AppError('NOT_FOUND');
    if (p.source !== 'MANUAL' || p.status !== 'ACCEPTED') {
      throw new AppError('ORDER_INVALID_STATUS', {
        details: { paymentStatus: p.status, source: p.source },
      });
    }
    await tx.orderPayment.update({
      where: { id: p.id },
      data: { status: 'VOIDED', voidedAt: new Date() },
    });
    const m = await recalcOrderMoney(tx, orderId);
    await writeAudit(tx, metaOf(actor), {
      action: 'order.payment_void',
      entityType: 'Order',
      entityId: orderId,
      before: { paymentId: p.id, method: p.method, amount: money(p.amount), status: p.status },
    });
    await publishSales(
      tx,
      'order.payment_changed',
      { orderId, acceptedUzs: money(m.acceptedUzs), paidUzs: money(m.paidUzs) },
      orderRooms(o),
    );
  });
  return orderResponse(prisma, orderId, actor);
}

// --- Ro'yxatni matndan qo'shish (4.9.2) ---

export interface ListLine {
  raw: string;
  query: string;
  quantity: string;
}
/** 9-modul AI rejimi (S.2.x): `{ raw, query, quantity }[]` qaytaradi. */
export interface OrderListParser {
  parse(input: { text?: string; fileId?: string; clientId: string }): Promise<ListLine[]>;
}
let listParser: OrderListParser | null = null;
export function registerOrderListParser(impl: OrderListParser): void {
  listParser = impl;
}
export const getOrderListParser = () => listParser;

/** Oddiy rejim: `<kod> <son>`, `<kod> x<son>`, `<kod> - <son> ta`; son yo'q bo'lsa 1. */
export function parseListText(text: string): ListLine[] {
  const out: ListLine[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const raw = rawLine.trim();
    if (!raw) continue;
    if (out.length >= 200) break;
    // Son koddan bo'shliq, tire yoki kichik «x» bilan ajratiladi («D1660 x4», «M1203 - 2 ta»).
    // Tire faqat oldida bo'shliq bo'lsa ajratuvchi: «D-1660», «AX-12» — tovar kodining o'zi.
    const m =
      /^(.+?)(?:(?:\s+[xх×*]?\s*|\s+[-–—]\s*|\s*[xх×*]\s*)(\d+(?:[.,]\d{1,3})?)\s*(?:ta|dona|шт|pcs)?\.?)?$/u.exec(
        raw,
      );
    let query = raw;
    let qty = '1';
    if (m && m[2] && m[1]?.trim()) {
      query = m[1].trim();
      qty = m[2].replace(',', '.');
    }
    out.push({ raw, query, quantity: qty });
  }
  return out;
}

/**
 * `matchListLines(lines, clientId, opts?)` (4.9.2): `codeKey` bo'yicha aniq solishtirish.
 * `opts.segment` (xodim chaqiruvida `actor.segment`) berilsa, mijoz shu segmentda bo'lishi shart:
 * aks holda boshqa segment narxlari ko'rinib qolardi (0.4).
 */
export async function matchListLines(
  lines: ListLine[],
  clientId: string,
  opts: { segment?: Segment } = {},
) {
  const client = await prisma.client.findFirst({
    where: { id: clientId, deletedAt: null },
    select: { segment: true },
  });
  if (!client || (opts.segment && client.segment !== opts.segment)) {
    throw new AppError('CLIENT_NOT_FOUND');
  }
  const rate = (await getCurrentRate()).rate;
  const priceType = client.segment === 'WHOLESALE' ? await clientPriceType(clientId) : null;
  const keys = [...new Set(lines.map((l) => normalizeCode(l.query)).filter(Boolean))];
  const found = keys.length
    ? await prisma.$queryRaw<Array<{ id: string; key: string }>>`
        SELECT p.id, k.key FROM unnest(${keys}::text[]) AS k(key)
        JOIN "Product" p ON p."deletedAt" IS NULL AND NOT p."isHidden"
          AND (p."codeKey" = k.key OR p."codeKey" LIKE k.key || ' %' OR p."codeKey" LIKE '% ' || k.key)`
    : [];
  const ids = [...new Set(found.map((f) => f.id))];
  const products = await prisma.product.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      code: true,
      catalogNumber: true,
      name: true,
      brand: { select: { name: true } },
      retailPrice: true,
      retailSalePrice: true,
      wholesalePriceUsd: true,
      stockTotal: true,
      reservedTotal: true,
      prices: { select: { priceTypeCode: true, amount: true, currency: true } },
    },
  });
  const byId = new Map(products.map((p) => [p.id, p]));
  const view = (id: string) => {
    const p = byId.get(id)!;
    return {
      id: p.id,
      code: p.code,
      catalogNumber: p.catalogNumber,
      name: p.name,
      brand: p.brand?.name ?? null,
      available: qtyOut(D(p.stockTotal).minus(p.reservedTotal)),
      price: priceView(priceFor(p, { segment: client.segment, priceType, rate }), rate),
    };
  };
  return {
    lines: lines.map((l) => {
      const key = normalizeCode(l.query);
      const matches = key ? [...new Set(found.filter((f) => f.key === key).map((f) => f.id))] : [];
      if (matches.length === 1)
        return { ...l, status: 'FOUND' as const, product: view(matches[0]!) };
      if (matches.length > 1) {
        return { ...l, status: 'AMBIGUOUS' as const, candidates: matches.slice(0, 10).map(view) };
      }
      return { ...l, status: 'NOT_FOUND' as const };
    }),
  };
}

export async function parseList(actor: Actor, body: { text: string; clientId: string }) {
  requireWholesale(actor);
  return matchListLines(parseListText(body.text), body.clientId, { segment: actor.segment });
}
