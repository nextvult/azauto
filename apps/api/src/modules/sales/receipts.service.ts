import { toSearchText } from '@azauto/shared';
import { type Actor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { isUniqueViolation, Prisma, prisma, transaction, type Tx } from '../../lib/prisma.js';
import { rooms } from '../../lib/socket.js';
import { addDays, zonedTimeToUtc } from '../../lib/time.js';
import { recordClientEvent } from '../clients/clients.service.js';
import { fileContentUrl, signFileToken } from '../files/files.service.js';
import { getCompanyTimezone, getSetting } from '../settings/settings.service.js';
import { D, money, r2, usdToUzs, type Dec } from './money.js';
import { labelOf, orderPrefix } from './orders.core.js';
import { publishSales } from './sales.events.js';

/** To'lov cheklari (4.11). Chek pul hisobini o'zgartirmaydi (4.11.4.1). */

export interface ReceiptData {
  amount: string;
  currency: 'UZS' | 'USD';
  paidAt?: Date | string | null;
  payerName?: string | null;
  payeeName?: string | null;
  cardLast4?: string | null;
  service?: string | null;
  isSuccessful: boolean;
}

/** `tol = max(r2(target × percent ÷ 100), minUzs)` (4.7.3). */
export async function toleranceFn(): Promise<(target: Dec) => Dec> {
  const t = await getSetting('payments.receiptMatchTolerance');
  const percent = D(t.percent);
  const minUzs = D(t.minUzs);
  return (target) => {
    const p = r2(D(target).times(percent).dividedBy(100));
    return p.greaterThan(minUzs) ? p : minUzs;
  };
}

const segRooms = (segment: string) => [rooms.admins, rooms.segment(segment as 'RETAIL')];

/**
 * Avtomatik solishtirish (4.11.3). Mijoz qatori qulflangan tranzaksiya ichida chaqiriladi:
 * shu mijozning cheklari ketma-ket solishtiriladi, qisman noyob indeks esa oxirgi himoya.
 */
async function autoMatch(
  tx: Tx,
  r: { clientId: string; amount: Dec; currency: 'UZS' | 'USD'; isSuccessful: boolean },
): Promise<{ orderId: string | null; matchStatus: 'MATCHED' | 'MISMATCH' | 'NO_ORDER' }> {
  const orders = await tx.order.findMany({
    where: { clientId: r.clientId, status: { not: 'CANCELLED' } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true, rate: true, totalUzs: true, acceptedUzs: true },
    take: 200,
  });
  if (!orders.length) return { orderId: null, matchStatus: 'NO_ORDER' };
  if (!r.isSuccessful) return { orderId: null, matchStatus: 'MISMATCH' };
  // 4.11.3: boshqa chek bog'langan buyurtma (qo'lda bog'langan bo'lsa ham) nomzod emas.
  const taken = new Set(
    (
      await tx.paymentReceipt.findMany({
        where: { orderId: { in: orders.map((o) => o.id) } },
        select: { orderId: true },
      })
    ).map((x) => x.orderId),
  );
  const tol = await toleranceFn();
  for (const o of orders) {
    if (taken.has(o.id)) continue;
    const s = r.currency === 'USD' ? usdToUzs(r.amount, o.rate) : r.amount;
    const total = D(o.totalUzs);
    const unpaid = total.minus(o.acceptedUzs);
    if (
      s.minus(total).abs().lessThanOrEqualTo(tol(total)) ||
      (unpaid.greaterThan(0) && s.minus(unpaid).abs().lessThanOrEqualTo(tol(unpaid)))
    ) {
      return { orderId: o.id, matchStatus: 'MATCHED' };
    }
  }
  return { orderId: null, matchStatus: 'MISMATCH' };
}

/** `receipts.ingest` (4.11.2, 9-modul chaqiradi). Bir `messageId` ikkinchi marta — mavjud yozuv. */
export async function ingestReceipt(input: {
  clientId: string;
  messageId?: string | null;
  fileId?: string | null;
  data: ReceiptData;
  raw: unknown;
}): Promise<{ receiptId: string; matchStatus: string; orderId: string | null }> {
  const existing = async () =>
    input.messageId
      ? prisma.paymentReceipt.findUnique({
          where: { messageId: input.messageId },
          select: { id: true, matchStatus: true, orderId: true },
        })
      : null;
  const prior = await existing();
  if (prior) return { receiptId: prior.id, matchStatus: prior.matchStatus, orderId: prior.orderId };
  try {
    return await transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Client" WHERE id = ${input.clientId}::uuid FOR NO KEY UPDATE`;
      const client = await tx.client.findUnique({
        where: { id: input.clientId },
        select: { id: true, name: true, segment: true },
      });
      if (!client) throw new AppError('CLIENT_NOT_FOUND');
      const amount = D(input.data.amount);
      const m = await autoMatch(tx, {
        clientId: client.id,
        amount,
        currency: input.data.currency,
        isSuccessful: input.data.isSuccessful,
      });
      const r = await tx.paymentReceipt.create({
        data: {
          clientId: client.id,
          segment: client.segment,
          messageId: input.messageId ?? null,
          fileId: input.fileId ?? null,
          amount,
          currency: input.data.currency,
          paidAt: input.data.paidAt ? new Date(input.data.paidAt) : null,
          payerName: input.data.payerName ?? null,
          payeeName: input.data.payeeName ?? null,
          cardLast4: input.data.cardLast4 ?? null,
          service: input.data.service ?? null,
          isSuccessful: input.data.isSuccessful,
          raw: input.raw ?? {},
          orderId: m.orderId,
          matchStatus: m.matchStatus,
          matchedBy: m.orderId ? 'AUTO' : null,
          searchText: toSearchText(client.name, input.data.payerName, input.data.payeeName),
        },
        select: { id: true },
      });
      await publishSales(
        tx,
        'receipt.created',
        { receiptId: r.id, clientId: client.id, matchStatus: m.matchStatus, orderId: m.orderId },
        segRooms(client.segment),
      );
      return { receiptId: r.id, matchStatus: m.matchStatus, orderId: m.orderId };
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      const p = await existing();
      if (p) return { receiptId: p.id, matchStatus: p.matchStatus, orderId: p.orderId };
    }
    throw err;
  }
}

/** Yangi buyurtmadan keyin (4.8.1, 7-qadam): `NEW`, bog'lanmagan cheklar qayta solishtiriladi. */
export async function rematchClientReceipts(clientId: string): Promise<void> {
  const pending = await prisma.paymentReceipt.findMany({
    where: { clientId, status: 'NEW', orderId: null, isSuccessful: true },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  if (!pending.length) return;
  await transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Client" WHERE id = ${clientId}::uuid FOR NO KEY UPDATE`;
    for (const p of pending) {
      const r = await tx.paymentReceipt.findUnique({ where: { id: p.id } });
      if (!r || r.orderId || r.status !== 'NEW' || r.clientId !== clientId) continue;
      const m = await autoMatch(tx, {
        clientId,
        amount: D(r.amount),
        currency: r.currency,
        isSuccessful: r.isSuccessful,
      });
      if (m.matchStatus === r.matchStatus && !m.orderId) continue;
      await tx.paymentReceipt.update({
        where: { id: r.id },
        data: {
          orderId: m.orderId,
          matchStatus: m.matchStatus,
          matchedBy: m.orderId ? 'AUTO' : null,
          version: { increment: 1 },
        },
      });
      await publishSales(tx, 'receipt.updated', { receiptId: r.id, clientId }, segRooms(r.segment));
    }
  });
}

// --- «To'lovlar» sahifasi (4.11.4) ---

const receiptSelect = {
  id: true,
  clientId: true,
  segment: true,
  messageId: true,
  fileId: true,
  amount: true,
  currency: true,
  paidAt: true,
  payerName: true,
  payeeName: true,
  cardLast4: true,
  service: true,
  isSuccessful: true,
  orderId: true,
  matchStatus: true,
  matchedBy: true,
  status: true,
  confirmedById: true,
  confirmedAt: true,
  createdAt: true,
  version: true,
} satisfies Prisma.PaymentReceiptSelect;
type ReceiptRow = Prisma.PaymentReceiptGetPayload<{ select: typeof receiptSelect }>;

/** Chek rasmi/PDF'i: imzolangan havola (2.11.4, S.2.4). Fayl yo'q yoki tayyor emas bo'lsa `null`. */
async function fileLinks(actor: Actor, rows: ReceiptRow[]) {
  const ids = [...new Set(rows.map((r) => r.fileId).filter((x): x is string => !!x))];
  const files = ids.length
    ? await prisma.file.findMany({
        where: { id: { in: ids }, deletedAt: null, status: 'READY' },
        select: { id: true, mime: true, previewKey: true },
      })
    : [];
  return new Map(
    files.map((f) => {
      const t = signFileToken(f.id, actor);
      return [
        f.id,
        {
          url: fileContentUrl(f.id, t),
          previewUrl: f.previewKey ? fileContentUrl(f.id, t, 'preview') : null,
          mime: f.mime,
        },
      ] as const;
    }),
  );
}

async function views(actor: Actor, rows: ReceiptRow[]) {
  const links = await fileLinks(actor, rows);
  const prefix = await orderPrefix();
  const orderIds = [...new Set(rows.map((r) => r.orderId).filter((x): x is string => !!x))];
  const orders = orderIds.length
    ? await prisma.order.findMany({
        where: { id: { in: orderIds } },
        select: { id: true, number: true, totalUzs: true },
      })
    : [];
  const byId = new Map(orders.map((o) => [o.id, o]));
  const clients = await prisma.client.findMany({
    where: { id: { in: [...new Set(rows.map((r) => r.clientId))] } },
    select: { id: true, name: true },
  });
  const clientById = new Map(clients.map((c) => [c.id, c]));
  return rows.map((r) => {
    const o = r.orderId ? byId.get(r.orderId) : undefined;
    return {
      ...r,
      amount: money(r.amount),
      file: (r.fileId && links.get(r.fileId)) || null,
      client: clientById.get(r.clientId) ?? null,
      order: o
        ? {
            id: o.id,
            number: o.number,
            label: labelOf(prefix, o.number),
            totalUzs: money(o.totalUzs),
          }
        : null,
    };
  });
}

export async function listReceipts(
  actor: Actor,
  q: {
    q?: string | undefined;
    amount?: string | undefined;
    status?: 'NEW' | 'CONFIRMED' | undefined;
    match?: 'MATCHED' | 'MISMATCH' | 'NO_ORDER' | undefined;
    from?: string | undefined;
    to?: string | undefined;
    cursor?: string | undefined;
    limit: number;
  },
) {
  const conds: Prisma.Sql[] = [Prisma.sql`r.segment = ${actor.segment}::"Segment"`];
  if (q.q) {
    for (const w of toSearchText(q.q).split(' ').filter(Boolean)) {
      conds.push(Prisma.sql`r."searchText" LIKE ${`%${w}%`}`);
    }
  }
  if (q.amount) {
    const a = D(q.amount);
    const t = (await toleranceFn())(a);
    conds.push(
      Prisma.sql`r.amount BETWEEN ${a.minus(t).toString()}::numeric AND ${a.plus(t).toString()}::numeric`,
    );
  }
  if (q.status) conds.push(Prisma.sql`r.status = ${q.status}::"ReceiptStatus"`);
  if (q.match) conds.push(Prisma.sql`r."matchStatus" = ${q.match}::"ReceiptMatch"`);
  if (q.from || q.to) {
    const tz = await getCompanyTimezone();
    if (q.from) conds.push(Prisma.sql`r."createdAt" >= ${zonedTimeToUtc(q.from, '00:00', tz)}`);
    if (q.to)
      conds.push(Prisma.sql`r."createdAt" < ${zonedTimeToUtc(addDays(q.to, 1), '00:00', tz)}`);
  }
  const summaryConds = [...conds];
  if (q.cursor) conds.push(Prisma.sql`r.id < ${q.cursor}::uuid`);
  const ids = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT r.id FROM "PaymentReceipt" r WHERE ${Prisma.join(conds, ' AND ')}
    ORDER BY r.id DESC LIMIT ${q.limit + 1}`;
  const page = ids.slice(0, q.limit).map((x) => x.id);
  const [rows, agg] = await Promise.all([
    prisma.paymentReceipt.findMany({
      where: { id: { in: page } },
      orderBy: { id: 'desc' },
      select: receiptSelect,
    }),
    // Sahifalashsiz jami (kursorsiz). Summa faqat so'mdagi cheklardan.
    prisma.$queryRaw<Array<{ count: number; total: Prisma.Decimal | null }>>`
      SELECT COUNT(*)::int AS count,
        SUM(r.amount) FILTER (WHERE r.currency = 'UZS') AS total
      FROM "PaymentReceipt" r WHERE ${Prisma.join(summaryConds, ' AND ')}`,
  ]);
  return {
    items: await views(actor, rows),
    nextCursor: ids.length > q.limit ? (page.at(-1) ?? null) : null,
    summary: { count: agg[0]!.count, totalUzs: money(D(agg[0]!.total ?? 0)) },
  };
}

async function requireReceipt(actor: Actor, id: string) {
  const r = await prisma.paymentReceipt.findUnique({ where: { id }, select: receiptSelect });
  if (!r || r.segment !== actor.segment) throw new AppError('RECEIPT_NOT_FOUND');
  return r;
}

export async function getReceipt(actor: Actor, id: string) {
  return (await views(actor, [await requireReceipt(actor, id)]))[0]!;
}

async function lockReceipt(tx: Tx, actor: Actor, id: string, version?: number) {
  const head = await requireReceipt(actor, id);
  await tx.$queryRaw`SELECT id FROM "Client" WHERE id = ${head.clientId}::uuid FOR NO KEY UPDATE`;
  await tx.$queryRaw`SELECT id FROM "PaymentReceipt" WHERE id = ${id}::uuid FOR UPDATE`;
  const r = await tx.paymentReceipt.findUniqueOrThrow({ where: { id }, select: receiptSelect });
  if (version !== undefined && r.version !== version)
    throw new AppError('CONFLICT', { details: { version: r.version } });
  return r;
}

export async function patchReceipt(
  actor: Actor,
  id: string,
  body: { orderId: string | null; version: number },
) {
  await transaction(async (tx) => {
    const r = await lockReceipt(tx, actor, id, body.version);
    let matchStatus: 'MATCHED' | 'MISMATCH' | 'NO_ORDER';
    if (body.orderId) {
      const o = await tx.order.findFirst({
        where: { id: body.orderId, clientId: r.clientId, status: { not: 'CANCELLED' } },
        select: { id: true },
      });
      if (!o) throw new AppError('RECEIPT_ORDER_INVALID');
      matchStatus = 'MATCHED';
    } else {
      const any = await tx.order.findFirst({
        where: { clientId: r.clientId, status: { not: 'CANCELLED' } },
        select: { id: true },
      });
      matchStatus = any ? 'MISMATCH' : 'NO_ORDER';
    }
    await tx.paymentReceipt.update({
      where: { id },
      data: {
        orderId: body.orderId,
        matchStatus,
        matchedBy: body.orderId ? 'MANUAL' : null,
        version: { increment: 1 },
      },
    });
    await publishSales(
      tx,
      'receipt.updated',
      { receiptId: id, clientId: r.clientId },
      segRooms(r.segment),
    );
  });
  return getReceipt(actor, id);
}

export async function confirmReceipt(actor: Actor, id: string, confirm: boolean) {
  await transaction(async (tx) => {
    const r = await lockReceipt(tx, actor, id);
    const target = confirm ? 'CONFIRMED' : 'NEW';
    if (r.status === target) return;
    await tx.paymentReceipt.update({
      where: { id },
      data: confirm
        ? {
            status: 'CONFIRMED',
            confirmedById: actor.userId,
            confirmedAt: new Date(),
            version: { increment: 1 },
          }
        : { status: 'NEW', confirmedById: null, confirmedAt: null, version: { increment: 1 } },
    });
    await recordClientEvent(
      {
        clientId: r.clientId,
        actor,
        type: confirm ? 'receipt.confirmed' : 'receipt.unconfirmed',
        data: { receiptId: id, orderId: r.orderId, amount: money(r.amount), currency: r.currency },
      },
      { tx },
    );
    if (!confirm) {
      await publishSales(
        tx,
        'receipt.updated',
        { receiptId: id, clientId: r.clientId },
        segRooms(r.segment),
      );
    }
    if (confirm) {
      const c = await tx.client.findUniqueOrThrow({
        where: { id: r.clientId },
        select: { locale: true },
      });
      await publishSales(
        tx,
        'receipt.confirmed',
        { receiptId: id, clientId: r.clientId, orderId: r.orderId, locale: c.locale },
        segRooms(r.segment),
      );
    }
  });
  return getReceipt(actor, id);
}

export const receipts = { ingest: ingestReceipt };
