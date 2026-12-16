import {
  normalizePhone,
  type DeliveryCreateBody,
  type DeliveryListQuery,
  type DeliveryPatchBody,
} from '@azauto/shared';
import type { Actor } from '../../lib/actor.js';
import { isBotActor, assertPermission, type StaffActor } from '../../lib/botActor.js';
import { AppError, validationError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import {
  Prisma,
  prisma,
  transaction,
  uniqueViolationTarget,
  isUniqueViolation,
  type Db,
  type Tx,
} from '../../lib/prisma.js';
import { staff } from '../../lib/staff.js';
import { writeAudit } from '../audit/audit.service.js';
import { searchClientIds } from '../clients/clients.list.js';
import { isUserExternalConnected } from '../notifications/external.js';
import { orders } from '../sales/sales.contract.js';
import { D, max0, money, moneyOrNull, r0, ZERO, type Dec } from '../sales/money.js';
import { getSetting } from '../settings/settings.service.js';
import { cashOnHandMap } from './cash.service.js';
import {
  dayRange,
  decodeCursor,
  encodeCursor,
  mapUrlOf,
  monthOf,
  newDeliveryCode,
  periodRange,
} from './common.js';
import { publish8, segmentRooms } from './delivery.events.js';

/** 8.4: yetkazish yozuvi — yaratish, ro'yxat, yopish, bekor qilish, admin tuzatishi. */

const courierSel = { courier: { select: { id: true, name: true } } } as const;
export type DeliveryRow = Prisma.DeliveryGetPayload<{ include: typeof courierSel }>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 8.2.5: narx va ish haqi faqat `deliveries.seeFee` bilan yoki kuryerning o'ziga. */
export function canSeeFee(actor: StaffActor, courierId: string): boolean {
  if (isBotActor(actor)) return actor.userId === courierId;
  return actor.permissions.has('deliveries.seeFee');
}

async function clientNames(ids: string[], db: Db = prisma): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const rows = await db.client.findMany({
    where: { id: { in: [...new Set(ids)] } },
    select: { id: true, name: true },
  });
  return new Map(rows.map((r) => [r.id, r.name]));
}

export function shortfallOf(d: {
  status: string;
  cashToCollectUzs: Dec;
  cashCollectedUzs: Dec | null;
}): Dec {
  if (d.status !== 'DELIVERED' || d.cashCollectedUzs === null) return ZERO;
  return max0(D(d.cashToCollectUzs).minus(d.cashCollectedUzs));
}

/** API ko'rinishi (8.4.9). */
export function deliveryView(
  d: DeliveryRow,
  o: { seeFee: boolean; clientName: string | null; mapTemplate: string; withItems?: boolean },
) {
  const out = {
    id: d.id,
    code: d.code,
    orderId: d.orderId,
    orderLabel: d.orderLabel,
    clientId: d.clientId,
    segment: d.segment,
    status: d.status,
    courierId: d.courierId,
    courier: { id: d.courier.id, name: d.courier.name },
    client: { id: d.clientId, name: o.clientName },
    zoneId: d.zoneId,
    zoneName: d.zoneName,
    ...(o.seeFee ? { zonePriceUzs: money(d.zonePriceUzs), feeUzs: moneyOrNull(d.feeUzs) } : {}),
    phone: d.phone,
    addressText: d.addressText,
    lat: d.lat === null ? null : Number(d.lat),
    lng: d.lng === null ? null : Number(d.lng),
    mapUrl: mapUrlOf(o.mapTemplate, d.lat, d.lng),
    note: d.note,
    cashToCollectUzs: money(d.cashToCollectUzs),
    cashCollectedUzs: moneyOrNull(d.cashCollectedUzs),
    shortfallUzs: money(shortfallOf(d)),
    returnReasonCode: d.returnReasonCode,
    returnReasonText: d.returnReasonText,
    returnPercentUsed: d.returnPercentUsed,
    notifyClient: d.notifyClient,
    createdById: d.createdById,
    createdAt: d.createdAt,
    closedAt: d.closedAt,
    closedById: d.closedById,
    closedVia: d.closedVia,
    cancelledAt: d.cancelledAt,
    cancelledById: d.cancelledById,
    cancelReason: d.cancelReason,
    version: d.version,
    ...(o.withItems ? { itemsSnapshot: d.itemsSnapshot } : {}),
  };
  return out;
}

async function viewsOf(actor: StaffActor, rows: DeliveryRow[], withItems = false) {
  const [names, tpl] = await Promise.all([
    clientNames(rows.map((r) => r.clientId)),
    getSetting('delivery.mapUrlTemplate'),
  ]);
  return rows.map((r) =>
    deliveryView(r, {
      seeFee: canSeeFee(actor, r.courierId),
      clientName: names.get(r.clientId) ?? null,
      mapTemplate: tpl,
      withItems,
    }),
  );
}

// --- Yaratish (8.4.3) ---

async function activeCouriers(db: Db = prisma) {
  return db.user.findMany({
    where: { role: 'COURIER', isActive: true, deletedAt: null },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    select: { id: true, name: true },
  });
}

async function activeZones(db: Db = prisma) {
  return db.deliveryZone.findMany({
    where: { isDeleted: false },
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
  });
}

async function deliveryContext(orderId: string, actor: Actor) {
  const ctx = await orders.getDeliveryContext(orderId, actor);
  if (!ctx.deliverable) throw new AppError('DELIVERY_ORDER_NOT_DELIVERABLE');
  return ctx;
}

/** `GET /deliveries/draft?orderId=` (8.4.3). */
export async function deliveryDraft(actor: Actor, orderId: string) {
  const ctx = await deliveryContext(orderId, actor);
  const [couriers, zones] = await Promise.all([activeCouriers(), activeZones()]);
  const counts = await prisma.delivery.groupBy({
    by: ['courierId'],
    where: { status: 'ON_ROUTE', courierId: { in: couriers.map((c) => c.id) } },
    _count: { _all: true },
  });
  const onRoute = new Map(counts.map((c) => [c.courierId, c._count._all]));
  const seeFee = actor.permissions.has('deliveries.seeFee');
  return {
    phone: ctx.phone,
    addressText: ctx.address?.label ?? null,
    lat: ctx.address ? Number(ctx.address.lat) : null,
    lng: ctx.address ? Number(ctx.address.lng) : null,
    cashToCollectUzs: money(max0(D(ctx.cashToCollectUzs))),
    couriers: await Promise.all(
      couriers.map(async (c) => ({
        id: c.id,
        name: c.name,
        botLinked: await isUserExternalConnected(c.id),
        onRouteCount: onRoute.get(c.id) ?? 0,
      })),
    ),
    zones: zones.map((z) => zoneView(z, seeFee)),
    notifyClientDefault: true,
  };
}

export function zoneView(
  z: { id: string; name: string; priceUzs: Dec; position: number },
  seeFee: boolean,
) {
  return {
    id: z.id,
    name: z.name,
    position: z.position,
    ...(seeFee ? { priceUzs: money(z.priceUzs) } : {}),
  };
}

async function activeExisting(orderId: string, db: Db = prisma) {
  return db.delivery.findFirst({
    where: { orderId, status: 'ON_ROUTE' },
    select: { id: true, code: true },
  });
}

/** `POST /deliveries` (8.4.3). Tekshiruvlar TZ tartibida. */
export async function createDelivery(actor: Actor, body: DeliveryCreateBody) {
  // 1. Buyurtma (segment va bekor qilinmagan).
  const ctx = await deliveryContext(body.orderId, actor);
  // 2. Faol kuryer va zona.
  const [couriers, zones] = await Promise.all([activeCouriers(), activeZones()]);
  if (!couriers.length) throw new AppError('DELIVERY_NO_COURIERS');
  if (!zones.length) throw new AppError('DELIVERY_NO_ZONES');
  // 3. Tanlangan kuryer va zona.
  if (!couriers.some((c) => c.id === body.courierId))
    throw new AppError('DELIVERY_COURIER_INVALID');
  const zone = zones.find((z) => z.id === body.zoneId);
  if (!zone) throw new AppError('DELIVERY_ZONE_INVALID');
  // 4. Telefon (1.4.2).
  const phone = normalizePhone(body.phone ?? ctx.phone ?? '');
  if (!phone) throw new AppError('CLIENT_PHONE_INVALID');
  // 5. Manzil: matn yoki koordinata.
  const addressText =
    (body.addressText !== undefined
      ? body.addressText.trim()
      : (ctx.address?.label ?? '').trim()) || null;
  const hasBodyPoint = body.lat !== undefined && body.lng !== undefined;
  const lat = hasBodyPoint ? body.lat! : ctx.address ? Number(ctx.address.lat) : null;
  const lng = hasBodyPoint ? body.lng! : ctx.address ? Number(ctx.address.lng) : null;
  if (!addressText && (lat === null || lng === null)) {
    throw new AppError('DELIVERY_ADDRESS_REQUIRED');
  }
  // 6. Shu buyurtmada `ON_ROUTE`.
  const ex = await activeExisting(body.orderId);
  if (ex) {
    throw new AppError('DELIVERY_ACTIVE_EXISTS', { details: { deliveryId: ex.id, code: ex.code } });
  }
  const cash =
    body.cashToCollectUzs !== undefined ? D(body.cashToCollectUzs) : max0(D(ctx.cashToCollectUzs));

  for (let attempt = 0; ; attempt++) {
    try {
      const row = await transaction(async (tx) => {
        const d = await tx.delivery.create({
          data: {
            code: newDeliveryCode(),
            orderId: ctx.orderId,
            orderLabel: ctx.label,
            clientId: ctx.clientId,
            segment: ctx.segment,
            courierId: body.courierId,
            zoneId: zone.id,
            zoneName: zone.name,
            zonePriceUzs: zone.priceUzs,
            phone: phone.e164,
            addressText,
            lat: lat === null ? null : new Prisma.Decimal(lat.toFixed(6)),
            lng: lng === null ? null : new Prisma.Decimal(lng.toFixed(6)),
            note: body.note?.trim() || null,
            itemsSnapshot: ctx.items,
            cashToCollectUzs: cash,
            notifyClient: body.notifyClient ?? true,
            createdById: actor.userId,
          },
          include: courierSel,
        });
        await writeAudit(
          tx,
          { actorId: actor.userId, ip: actor.ip, requestId: actor.requestId },
          {
            action: 'delivery.create',
            entityType: 'Delivery',
            entityId: d.id,
            after: { code: d.code, orderId: d.orderId, courierId: d.courierId, zoneId: d.zoneId },
          },
        );
        await publish8(
          tx,
          'delivery.created',
          {
            deliveryId: d.id,
            orderId: d.orderId,
            clientId: d.clientId,
            courierId: d.courierId,
            createdById: d.createdById,
            notifyClient: d.notifyClient,
          },
          segmentRooms(d.segment),
        );
        return d;
      });
      const [view] = await viewsOf(actor, [row], true);
      return { ...view!, courierBotLinked: await isUserExternalConnected(row.courierId) };
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      const target = uniqueViolationTarget(err);
      if (target.includes('orderId') || target.includes('on_route')) {
        const cur = await activeExisting(body.orderId);
        throw new AppError('DELIVERY_ACTIVE_EXISTS', {
          details: cur ? { deliveryId: cur.id, code: cur.code } : {},
        });
      }
      // Kod to'qnashdi — yangi kod bilan qayta (8.4.1).
      if (attempt >= 5) throw err;
    }
  }
}

// --- Ro'yxat va bitta yozuv (8.4.9) ---

export async function listDeliveries(actor: Actor, q: DeliveryListQuery) {
  const statuses = q.status?.length ? q.status : null;
  const onRouteOnly = statuses?.length === 1 && statuses[0] === 'ON_ROUTE';
  const conds: Prisma.Sql[] = [Prisma.sql`d.segment = ${actor.segment}::"Segment"`];
  if (statuses) conds.push(Prisma.sql`d.status::text = ANY(${statuses}::text[])`);
  if (q.courierId) conds.push(Prisma.sql`d."courierId" = ${q.courierId}::uuid`);
  if (q.orderId) conds.push(Prisma.sql`d."orderId" = ${q.orderId}::uuid`);
  const sortKey = onRouteOnly
    ? Prisma.sql`d."createdAt"`
    : Prisma.sql`(CASE WHEN d.status = 'ON_ROUTE' THEN d."createdAt" ELSE COALESCE(d."closedAt", d."cancelledAt", d."createdAt") END)`;
  if (q.period) {
    const r = await periodRange(q.period, q.from, q.to);
    conds.push(Prisma.sql`${sortKey} >= ${r.from} AND ${sortKey} < ${r.to}`);
  }
  if (q.q) {
    const s = q.q.trim();
    const like = `%${s.replace(/[%_\\]/g, '\\$&')}%`;
    const digits = s.replace(/\D/g, '');
    const ids = await searchClientIds(s, actor.segment, 200);
    const or: Prisma.Sql[] = [
      Prisma.sql`d.code ILIKE ${like}`,
      Prisma.sql`d."orderLabel" ILIKE ${like}`,
    ];
    if (digits.length >= 2) or.push(Prisma.sql`d.phone LIKE ${`%${digits}%`}`);
    if (ids.length) or.push(Prisma.sql`d."clientId" = ANY(${ids}::uuid[])`);
    conds.push(Prisma.sql`(${Prisma.join(or, ' OR ')})`);
  }
  const cur = decodeCursor(q.cursor);
  if (cur) conds.push(Prisma.sql`(${sortKey}, d.id) < (${cur.at}, ${cur.id}::uuid)`);
  const hits = await prisma.$queryRaw<Array<{ id: string; k: Date }>>`
    SELECT d.id, ${sortKey} AS k FROM "Delivery" d WHERE ${Prisma.join(conds, ' AND ')}
    ORDER BY k DESC, d.id DESC LIMIT ${q.limit + 1}`;
  const page = hits.slice(0, q.limit);
  const rows = await prisma.delivery.findMany({
    where: { id: { in: page.map((h) => h.id) } },
    include: courierSel,
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const ordered = page.map((h) => byId.get(h.id)!).filter(Boolean);
  const last = page.at(-1);
  return {
    items: await viewsOf(actor, ordered),
    nextCursor: hits.length > q.limit && last ? encodeCursor(last.k, last.id) : null,
  };
}

export async function getDelivery(actor: Actor, id: string) {
  const d = await prisma.delivery.findUnique({ where: { id }, include: courierSel });
  if (!d || d.segment !== actor.segment) throw new AppError('DELIVERY_NOT_FOUND');
  const [view] = await viewsOf(actor, [d], true);
  return view!;
}

// --- Yopish (8.4.4) ---

export interface CloseReport {
  todayDeliveredCount: number;
  todayReturnedCount: number;
  todayFeeUzs?: string;
  cashOnHandUzs: string;
}

/** `deliveryRef` — kod (bot) yoki id (CRM). Kuryer faqat o'zinikini topadi (8.2.3). */
async function resolveRef(actor: StaffActor, ref: string, db: Db = prisma) {
  const d = UUID_RE.test(ref)
    ? await db.delivery.findUnique({ where: { id: ref }, include: courierSel })
    : await db.delivery.findUnique({
        where: { code: ref.trim().toUpperCase() },
        include: courierSel,
      });
  if (!d) throw new AppError('DELIVERY_NOT_FOUND');
  if (isBotActor(actor)) {
    if (d.courierId !== actor.userId) throw new AppError('DELIVERY_NOT_FOUND');
  } else if (d.segment !== actor.segment) {
    throw new AppError('DELIVERY_NOT_FOUND');
  }
  return d;
}

/** Kim yopishi mumkin: kuryer (`courier.self`) yoki `deliveries.manage`. */
function assertCanClose(actor: StaffActor) {
  if (isBotActor(actor)) assertPermission(actor, 'courier.self');
  else if (!actor.permissions.has('deliveries.manage'))
    throw new AppError('FORBIDDEN', { details: { required: ['deliveries.manage'] } });
}

/** Kuryer qatorini qulflash (8.5.3): naqd o'qish va yozish ketma-ket. */
export async function lockCourier(tx: Tx, courierId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${courierId}::uuid FOR NO KEY UPDATE`;
}

function stateError(status: string, version?: number, curVersion?: number): AppError {
  if (status === 'DELIVERED' || status === 'RETURNED')
    return new AppError('DELIVERY_ALREADY_CLOSED');
  if (status === 'CANCELLED') return new AppError('DELIVERY_CANCELLED');
  if (version !== undefined && curVersion !== undefined && version !== curVersion)
    return new AppError('CONFLICT');
  return new AppError('DELIVERY_INVALID_STATE');
}

async function returnReasonOf(input: {
  reasonCode?: string | undefined;
  reasonText?: string | undefined;
}) {
  const text = input.reasonText?.trim() || null;
  let code = input.reasonCode ?? null;
  if (!code && !text) throw new AppError('DELIVERY_REASON_REQUIRED');
  if (!code) code = 'OTHER';
  if (code === 'OTHER') {
    if (!text) throw new AppError('DELIVERY_REASON_REQUIRED');
    return { code, text };
  }
  const reasons = await getSetting('delivery.returnReasons');
  if (!reasons.some((r) => r.code === code)) throw validationError({ reasonCode: ['INVALID'] });
  return { code, text };
}

async function closeReport(db: Db, courierId: string, withFee: boolean): Promise<CloseReport> {
  const r = await dayRange();
  const rows = await db.$queryRaw<Array<{ status: string; n: bigint; fee: Prisma.Decimal | null }>>`
    SELECT status::text, count(*) AS n, sum("feeUzs") AS fee FROM "Delivery"
    WHERE "courierId" = ${courierId}::uuid AND status IN ('DELIVERED', 'RETURNED')
      AND "closedAt" >= ${r.from} AND "closedAt" < ${r.to}
    GROUP BY status`;
  const get = (s: string) => rows.find((x) => x.status === s);
  const cash = (await cashOnHandMap([courierId], db)).get(courierId) ?? ZERO;
  return {
    todayDeliveredCount: Number(get('DELIVERED')?.n ?? 0),
    todayReturnedCount: Number(get('RETURNED')?.n ?? 0),
    ...(withFee
      ? { todayFeeUzs: money(D(get('DELIVERED')?.fee).plus(D(get('RETURNED')?.fee))) }
      : {}),
    cashOnHandUzs: money(cash),
  };
}

interface CloseInput {
  result: 'DELIVERED' | 'RETURNED';
  cashCollectedUzs?: string | undefined;
  reasonCode?: string | undefined;
  reasonText?: string | undefined;
  version?: number | undefined;
}

/**
 * Yopish yadrosi (8.4.4): bitta shartli `UPDATE … WHERE status = 'ON_ROUTE'`. Ikki marta bosish,
 * yopish va bekor qilish, yopish va qaytarish parallel bo'lsa faqat bittasi o'tadi; naqd va ish
 * haqi bir marta yoziladi.
 */
export async function closeDeliveryCore(actor: StaffActor, ref: string, input: CloseInput) {
  assertCanClose(actor);
  const d = await resolveRef(actor, ref);
  if (d.status !== 'ON_ROUTE') throw stateError(d.status);
  let cash: Dec = ZERO;
  let fee: Dec;
  let pct: number | null = null;
  let reason: { code: string; text: string | null } | null = null;
  if (input.result === 'DELIVERED') {
    if (D(d.cashToCollectUzs).isZero()) cash = ZERO;
    else if (input.cashCollectedUzs === undefined) throw new AppError('DELIVERY_CASH_REQUIRED');
    else cash = D(input.cashCollectedUzs);
    fee = D(d.zonePriceUzs);
  } else {
    reason = await returnReasonOf(input);
    pct = await getSetting('delivery.returnPercent');
    fee = r0(D(d.zonePriceUzs).times(pct).dividedBy(100));
  }
  const via = isBotActor(actor) ? 'BOT' : 'CRM';
  const versionCond =
    input.version === undefined ? Prisma.empty : Prisma.sql` AND version = ${input.version}`;

  const out = await transaction(async (tx) => {
    await lockCourier(tx, d.courierId);
    const upd = await tx.$queryRaw<Array<{ id: string }>>`
      UPDATE "Delivery" SET status = ${input.result}::"DeliveryStatus", "closedAt" = now(),
        "closedById" = ${actor.userId}::uuid, "closedVia" = ${via}::"CloseVia",
        "cashCollectedUzs" = ${cash}, "feeUzs" = ${fee}, "returnPercentUsed" = ${pct},
        "returnReasonCode" = ${reason?.code ?? null}, "returnReasonText" = ${reason?.text ?? null},
        version = version + 1
      WHERE id = ${d.id}::uuid AND status = 'ON_ROUTE'${versionCond}
      RETURNING id`;
    if (!upd.length) {
      const cur = await tx.delivery.findUnique({
        where: { id: d.id },
        select: { status: true, version: true },
      });
      throw stateError(cur?.status ?? 'CANCELLED', input.version, cur?.version);
    }
    const row = await tx.delivery.findUniqueOrThrow({ where: { id: d.id }, include: courierSel });
    await writeAudit(
      tx,
      { actorId: actor.userId },
      {
        action: 'delivery.close',
        entityType: 'Delivery',
        entityId: row.id,
        after: {
          status: row.status,
          cashCollectedUzs: money(cash),
          feeUzs: money(fee),
          closedVia: via,
          ...(reason ? { returnReasonCode: reason.code, returnReasonText: reason.text } : {}),
        },
      },
    );
    const month = await monthOf(row.closedAt!);
    if (row.status === 'DELIVERED') {
      await publish8(
        tx,
        'delivery.delivered',
        {
          deliveryId: row.id,
          orderId: row.orderId,
          clientId: row.clientId,
          courierId: row.courierId,
          createdById: row.createdById,
          cashToCollectUzs: money(row.cashToCollectUzs),
          cashCollectedUzs: money(cash),
          shortfallUzs: money(shortfallOf(row)),
          feeUzs: money(fee),
          notifyClient: row.notifyClient,
        },
        segmentRooms(row.segment),
      );
    } else {
      await publish8(
        tx,
        'delivery.returned',
        {
          deliveryId: row.id,
          orderId: row.orderId,
          clientId: row.clientId,
          courierId: row.courierId,
          createdById: row.createdById,
          reasonCode: row.returnReasonCode,
          reasonText: row.returnReasonText,
          feeUzs: money(fee),
        },
        segmentRooms(row.segment),
      );
    }
    await publish8(tx, 'payroll.work_changed', { userId: row.courierId, month });
    const report = await closeReport(tx, row.courierId, actor.userId === row.courierId);
    return { row, report };
  });
  // 5-modul faollik hisobi (8.4.4): xato yopishni bekor qilmaydi.
  await staff
    .recordActivity({
      userId: out.row.courierId,
      at: out.row.closedAt!,
      kind: 'EXTERNAL',
      source: 'courier',
      inZone: true,
    })
    .catch((err: unknown) => logger.warn({ err }, 'recordActivity xato'));
  const names = await clientNames([out.row.clientId]);
  return {
    delivery: deliveryView(out.row, {
      seeFee: canSeeFee(actor, out.row.courierId),
      clientName: names.get(out.row.clientId) ?? null,
      mapTemplate: await getSetting('delivery.mapUrlTemplate'),
    }),
    report: out.report,
  };
}

// --- Bekor qilish (8.4.5) ---

export async function cancelDelivery(
  actor: Actor,
  id: string,
  body: { reason?: string | undefined; version: number },
  opts: { system?: boolean } = {},
) {
  const d = await prisma.delivery.findUnique({ where: { id } });
  if (!d || d.segment !== actor.segment) throw new AppError('DELIVERY_NOT_FOUND');
  if (
    !opts.system &&
    !actor.permissions.has('deliveries.manage') &&
    d.createdById !== actor.userId
  ) {
    throw new AppError('FORBIDDEN');
  }
  return cancelTx(
    d.id,
    {
      reason: body.reason ?? null,
      version: body.version,
      by: actor.userId,
      meta: { actorId: actor.userId, ip: actor.ip, requestId: actor.requestId },
    },
    actor,
  );
}

async function cancelTx(
  id: string,
  o: {
    reason: string | null;
    version?: number;
    by: string | null;
    meta: { actorId: string | null; ip?: string; requestId?: string };
  },
  actor: StaffActor | null,
) {
  const versionCond =
    o.version === undefined ? Prisma.empty : Prisma.sql` AND version = ${o.version}`;
  const row = await transaction(async (tx) => {
    const upd = await tx.$queryRaw<Array<{ id: string }>>`
      UPDATE "Delivery" SET status = 'CANCELLED', "cancelledAt" = now(), "cancelledById" = ${o.by}::uuid,
        "cancelReason" = ${o.reason}, "feeUzs" = NULL, version = version + 1
      WHERE id = ${id}::uuid AND status = 'ON_ROUTE'${versionCond} RETURNING id`;
    if (!upd.length) {
      const cur = await tx.delivery.findUnique({
        where: { id },
        select: { status: true, version: true },
      });
      if (cur?.status === 'ON_ROUTE') throw new AppError('CONFLICT');
      throw new AppError('DELIVERY_INVALID_STATE', { details: { status: cur?.status } });
    }
    const r = await tx.delivery.findUniqueOrThrow({ where: { id }, include: courierSel });
    await writeAudit(tx, o.meta, {
      action: 'delivery.cancel',
      entityType: 'Delivery',
      entityId: id,
      after: { status: 'CANCELLED', cancelReason: o.reason },
    });
    await publish8(
      tx,
      'delivery.cancelled',
      { deliveryId: r.id, orderId: r.orderId, courierId: r.courierId, cancelledById: o.by },
      segmentRooms(r.segment),
    );
    return r;
  });
  if (!actor) return null;
  const [view] = await viewsOf(actor, [row]);
  return view!;
}

/** 4-modul buyurtmasi bekor qilinsa yo'ldagi yetkazish ham bekor bo'ladi (S.4.1 `order.cancelled`). */
export async function cancelForOrder(orderId: string): Promise<number> {
  const rows = await prisma.delivery.findMany({
    where: { orderId, status: 'ON_ROUTE' },
    select: { id: true },
  });
  let n = 0;
  for (const r of rows) {
    try {
      await cancelTx(r.id, { reason: 'ORDER_CANCELLED', by: null, meta: { actorId: null } }, null);
      n++;
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
    }
  }
  return n;
}

// --- Admin tuzatishi (8.4.6) ---

/** `POST /deliveries/:id/close` — `ON_ROUTE` yozuvni kuryer nomidan yopish. */
export async function adminClose(
  actor: Actor,
  id: string,
  body: {
    result: 'DELIVERED' | 'RETURNED';
    cashCollectedUzs?: string | undefined;
    reasonCode?: string | undefined;
    reasonText?: string | undefined;
    version: number;
  },
) {
  return closeDeliveryCore(actor, id, body);
}

/** `PATCH /deliveries/:id` — yopilgan yozuvni tuzatish. */
export async function patchDelivery(actor: Actor, id: string, body: DeliveryPatchBody) {
  const d0 = await prisma.delivery.findUnique({ where: { id } });
  if (!d0 || d0.segment !== actor.segment) throw new AppError('DELIVERY_NOT_FOUND');
  const row = await transaction(async (tx) => {
    await lockCourier(tx, d0.courierId);
    const [d] = await tx.$queryRaw<
      Array<{ id: string }>
    >`SELECT id FROM "Delivery" WHERE id = ${id}::uuid FOR UPDATE`;
    if (!d) throw new AppError('DELIVERY_NOT_FOUND');
    const cur = await tx.delivery.findUniqueOrThrow({ where: { id } });
    if (cur.status !== 'DELIVERED' && cur.status !== 'RETURNED')
      throw new AppError('DELIVERY_INVALID_STATE', { details: { status: cur.status } });
    if (cur.version !== body.version) throw new AppError('CONFLICT');
    const result = body.result ?? cur.status;
    const switched = result !== cur.status;
    const data: Prisma.DeliveryUpdateInput = { version: { increment: 1 } };
    const fields: string[] = [];
    if (result === 'DELIVERED') {
      let cash: Dec;
      if (body.cashCollectedUzs !== undefined) cash = D(body.cashCollectedUzs);
      else if (!switched) cash = D(cur.cashCollectedUzs);
      else if (D(cur.cashToCollectUzs).isZero()) cash = ZERO;
      else throw new AppError('DELIVERY_CASH_REQUIRED');
      data.cashCollectedUzs = cash;
      if (!D(cur.cashCollectedUzs).equals(cash)) fields.push('cashCollectedUzs');
      if (switched) {
        Object.assign(data, {
          status: 'DELIVERED',
          feeUzs: cur.zonePriceUzs,
          returnPercentUsed: null,
          returnReasonCode: null,
          returnReasonText: null,
        });
        fields.push('status', 'feeUzs');
      }
    } else {
      if (body.cashCollectedUzs !== undefined && !D(body.cashCollectedUzs).isZero())
        throw validationError({ cashCollectedUzs: ['MUST_BE_ZERO_FOR_RETURNED'] });
      const needReason = switched || body.reasonCode !== undefined || body.reasonText !== undefined;
      if (needReason) {
        const reason = await returnReasonOf(body);
        Object.assign(data, { returnReasonCode: reason.code, returnReasonText: reason.text });
        fields.push('returnReason');
      }
      if (switched) {
        const pct = await getSetting('delivery.returnPercent');
        Object.assign(data, {
          status: 'RETURNED',
          cashCollectedUzs: ZERO,
          returnPercentUsed: pct,
          feeUzs: r0(D(cur.zonePriceUzs).times(pct).dividedBy(100)),
        });
        fields.push('status', 'feeUzs', 'cashCollectedUzs');
      }
    }
    const next = await tx.delivery.update({ where: { id }, data, include: courierSel });
    const snap = (x: typeof cur) => ({
      status: x.status,
      cashCollectedUzs: moneyOrNull(x.cashCollectedUzs),
      feeUzs: moneyOrNull(x.feeUzs),
      returnReasonCode: x.returnReasonCode,
      returnReasonText: x.returnReasonText,
    });
    await writeAudit(
      tx,
      { actorId: actor.userId, ip: actor.ip, requestId: actor.requestId },
      {
        action: 'delivery.update',
        entityType: 'Delivery',
        entityId: id,
        before: snap(cur),
        after: snap(next),
      },
    );
    await publish8(
      tx,
      'delivery.updated',
      { deliveryId: id, fields: [...new Set(fields)] },
      segmentRooms(next.segment),
    );
    await publish8(tx, 'payroll.work_changed', {
      userId: next.courierId,
      month: await monthOf(next.closedAt!),
    });
    return next;
  });
  const [view] = await viewsOf(actor, [row], true);
  return view!;
}
