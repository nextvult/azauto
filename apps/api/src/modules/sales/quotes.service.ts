import { AppError, validationError } from '../../lib/errors.js';
import { type Actor } from '../../lib/actor.js';
import { prisma, transaction } from '../../lib/prisma.js';
import { recordClientEvent } from '../clients/clients.service.js';
import { getCurrentRate } from './fx.service.js';
import { D, formatUzs, money, qtyOut, sum } from './money.js';
import { mergeItems, priceLines } from './orders.service.js';
import { clientPriceType } from './pricing.js';
import { publishSales } from './sales.events.js';
import { rooms } from '../../lib/socket.js';
import { lockClientAndDeal } from './orders.core.js';
import { priceFor } from './pricing.js';

/** Takliflar (savat, 4.12). Saqlash bron yaratmaydi. */

async function visibleClient(actor: Actor, clientId: string) {
  const c = await prisma.client.findFirst({
    where: { id: clientId, deletedAt: null, segment: actor.segment },
    select: { id: true, segment: true, locale: true, name: true },
  });
  if (!c) throw new AppError('CLIENT_NOT_FOUND');
  return c;
}

async function priced(
  actor: Actor,
  clientId: string,
  items: Array<{ productId: string; quantity: string }>,
) {
  const c = await visibleClient(actor, clientId);
  const rate = (await getCurrentRate()).rate;
  const priceType = c.segment === 'WHOLESALE' ? await clientPriceType(c.id) : null;
  const lines = await priceLines(prisma, mergeItems(items), {
    segment: c.segment,
    priceType,
    rate,
  });
  if (lines.length > 200) throw validationError({ items: ['MAX_200'] });
  return { client: c, rate, lines, totalUzs: sum(lines.map((l) => l.lineTotalUzs)) };
}

export async function createQuote(
  actor: Actor,
  clientId: string,
  items: Array<{ productId: string; quantity: string }>,
) {
  const p = await priced(actor, clientId, items);
  if (p.client.segment === 'RETAIL') {
    const short = p.lines.filter((l) => l.quantity.greaterThan(l.available));
    if (short.length) {
      throw new AppError('ORDER_STOCK_INSUFFICIENT', {
        details: {
          items: short.map((l) => ({
            productId: l.productId,
            requested: qtyOut(l.quantity),
            available: qtyOut(l.available),
          })),
        },
      });
    }
  }
  const id = await transaction(async (tx) => {
    await lockClientAndDeal(tx, clientId);
    const q = await tx.quote.create({
      data: {
        clientId,
        segment: p.client.segment,
        createdById: actor.userId,
        rate: p.rate,
        totalUzs: p.totalUzs,
        items: {
          createMany: {
            data: p.lines.map((l, i) => ({
              position: i,
              productId: l.productId,
              name: l.name,
              brandName: l.brandName,
              quantity: l.quantity,
              unitPriceUzs: l.price.unitPriceUzs,
              lineTotalUzs: l.lineTotalUzs,
            })),
          },
        },
      },
      select: { id: true },
    });
    await recordClientEvent(
      {
        clientId,
        actor,
        type: 'quote.saved',
        data: { quoteId: q.id, totalUzs: money(p.totalUzs) },
      },
      { tx },
    );
    await publishSales(tx, 'quote.saved', { quoteId: q.id, clientId }, [
      rooms.admins,
      rooms.user(actor.userId),
    ]);
    return q.id;
  });
  return getQuote(id);
}

async function getQuote(id: string) {
  const q = await prisma.quote.findUniqueOrThrow({
    where: { id },
    include: { items: { orderBy: { position: 'asc' } } },
  });
  return quoteView(q);
}

function quoteView(
  q: Awaited<
    ReturnType<
      typeof prisma.quote.findUniqueOrThrow<{ where: { id: string }; include: { items: true } }>
    >
  >,
) {
  return {
    id: q.id,
    clientId: q.clientId,
    segment: q.segment,
    createdById: q.createdById,
    rate: q.rate.toFixed(4),
    totalUzs: money(q.totalUzs),
    lastOrderId: q.lastOrderId,
    createdAt: q.createdAt,
    items: q.items.map((i) => ({
      productId: i.productId,
      name: i.name,
      brandName: i.brandName,
      quantity: qtyOut(i.quantity),
      unitPriceUzs: money(i.unitPriceUzs),
      lineTotalUzs: money(i.lineTotalUzs),
    })),
  };
}

export async function listQuotes(actor: Actor, clientId: string) {
  await visibleClient(actor, clientId);
  const rows = await prisma.quote.findMany({
    where: { clientId, deletedAt: null },
    orderBy: { createdAt: 'desc' },
    take: 100,
    include: { items: { orderBy: { position: 'asc' } } },
  });
  return { items: rows.map(quoteView) };
}

export async function deleteQuote(actor: Actor, id: string) {
  const q = await prisma.quote.findFirst({
    where: { id, deletedAt: null, segment: actor.segment },
  });
  if (!q) throw new AppError('QUOTE_NOT_FOUND');
  if (q.createdById !== actor.userId && !actor.permissions.has('orders.readAll'))
    throw new AppError('FORBIDDEN');
  await prisma.quote.update({ where: { id }, data: { deletedAt: new Date() } });
}

/** `POST /quotes/text` — «tovar — soni — summa» qatorlari va jami, mijoz tilida. */
export async function quoteText(
  actor: Actor,
  body: { clientId: string; items: Array<{ productId: string; quantity: string }> },
) {
  const p = await priced(actor, body.clientId, body.items);
  const ru = p.client.locale === 'ru';
  const cur = ru ? 'сум' : "so'm";
  const lines = p.lines.map(
    (l) =>
      `${[l.brandName, l.name].filter(Boolean).join(' ')} — ${qtyOut(l.quantity)} ${ru ? 'шт' : 'dona'} — ${formatUzs(l.lineTotalUzs)} ${cur}`,
  );
  lines.push(`${ru ? 'Итого' : 'Jami'}: ${formatUzs(p.totalUzs)} ${cur}`);
  return { text: lines.join('\n') };
}

/** `GET /quotes/:id/order-draft` — narx va qoldiq qayta tekshiriladi. */
export async function orderDraft(actor: Actor, id: string) {
  const q = await prisma.quote.findFirst({
    where: { id, deletedAt: null, segment: actor.segment },
    include: { items: { orderBy: { position: 'asc' } } },
  });
  if (!q) throw new AppError('QUOTE_NOT_FOUND');
  const rate = (await getCurrentRate()).rate;
  const priceType = q.segment === 'WHOLESALE' ? await clientPriceType(q.clientId) : null;
  const products = await prisma.product.findMany({
    where: { id: { in: q.items.map((i) => i.productId) } },
    select: {
      id: true,
      retailPrice: true,
      retailSalePrice: true,
      wholesalePriceUsd: true,
      stockTotal: true,
      reservedTotal: true,
      isHidden: true,
      deletedAt: true,
      prices: { select: { priceTypeCode: true, amount: true, currency: true } },
    },
  });
  const byId = new Map(products.map((p) => [p.id, p]));
  return {
    clientId: q.clientId,
    quoteId: q.id,
    items: q.items.map((i) => {
      const p = byId.get(i.productId);
      const usable = p && !p.isHidden && !p.deletedAt;
      const price = usable ? priceFor(p, { segment: q.segment, priceType, rate }) : null;
      const available = p ? D(p.stockTotal).minus(p.reservedTotal) : D(0);
      return {
        productId: i.productId,
        name: i.name,
        quantity: qtyOut(i.quantity),
        unitPriceUzs: price ? money(price.unitPriceUzs) : null,
        quotedPriceUzs: money(i.unitPriceUzs),
        priceChanged: !price || !price.unitPriceUzs.equals(i.unitPriceUzs),
        available: qtyOut(available),
        stockOk: q.segment === 'WHOLESALE' || !D(i.quantity).greaterThan(available),
        ...(usable ? {} : { unavailable: true }),
      };
    }),
  };
}
