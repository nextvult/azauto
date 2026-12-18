import type { z } from 'zod';
import type { crossSellRulesPutBody, Segment } from '@azauto/shared';
import { metaOf, type Actor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { advisoryLock, Prisma, prisma, transaction } from '../../lib/prisma.js';
import { addDays, zonedTimeToUtc } from '../../lib/time.js';
import { writeAudit } from '../audit/audit.service.js';
import { getCompanyTimezone } from '../settings/settings.service.js';
import { getCurrentRate } from './fx.service.js';
import { D, formatUzs, money, qtyOut, r2 } from './money.js';
import { clientPriceType, priceFor } from './pricing.js';

/** Qo'shib sotish (4.14). */

const ruleView = (r: Prisma.CrossSellRuleGetPayload<object>) => ({
  ...r,
  packQuantity: qtyOut(r.packQuantity),
});

export async function listRules() {
  const rows = await prisma.crossSellRule.findMany({
    orderBy: [{ position: 'asc' }, { name: 'asc' }],
  });
  return { items: rows.map(ruleView) };
}

/** `PUT /cross-sell-rules`: butun ro'yxat bitta tranzaksiyada; ro'yxatda yo'q qoidalar o'chiriladi. */
export async function putRules(actor: Actor, body: z.infer<typeof crossSellRulesPutBody>) {
  const catIds = [...new Set(body.items.map((i) => i.offerCategoryId))];
  return transaction(async (tx) => {
    await advisoryLock(tx, 'sales:cross-sell-rules');
    const cats = await tx.productCategory.findMany({
      where: { id: { in: catIds } },
      select: { id: true },
    });
    if (cats.length !== catIds.length)
      throw new AppError('CROSS_SELL_RULE_INVALID', { details: { field: 'offerCategoryId' } });
    const before = await tx.crossSellRule.findMany();
    const keep = new Set(body.items.map((i) => i.id).filter(Boolean));
    for (const it of body.items) {
      if (it.id && !before.some((b) => b.id === it.id))
        throw new AppError('CROSS_SELL_RULE_INVALID', { details: { id: it.id } });
    }
    await tx.crossSellRule.deleteMany({ where: { id: { notIn: [...keep] as string[] } } });
    for (const [i, it] of body.items.entries()) {
      const data = {
        name: it.name,
        segment: it.segment,
        offerCategoryId: it.offerCategoryId,
        packQuantity: it.packQuantity,
        maxOffers: it.maxOffers,
        cooldownDays: it.cooldownDays,
        requireVehicleFit: it.requireVehicleFit,
        requireInStock: it.requireInStock,
        messageTemplate: it.messageTemplate,
        isActive: it.isActive,
        position: it.position ?? i,
      };
      if (it.id) await tx.crossSellRule.update({ where: { id: it.id }, data });
      else await tx.crossSellRule.create({ data });
    }
    const after = await tx.crossSellRule.findMany({ orderBy: [{ position: 'asc' }] });
    await writeAudit(tx, metaOf(actor), {
      action: 'cross_sell_rule.update',
      entityType: 'CrossSellRule',
      before: { items: before.map((b) => ({ id: b.id, name: b.name })) },
      after: { items: after.map((b) => ({ id: b.id, name: b.name })) },
    });
    return { items: after.map(ruleView) };
  });
}

async function clientCtx(actor: Actor, clientId: string) {
  const c = await prisma.client.findFirst({
    where: { id: clientId, deletedAt: null, segment: actor.segment },
    select: {
      id: true,
      name: true,
      segment: true,
      locale: true,
      vehicles: { select: { vehicleModelId: true }, orderBy: { createdAt: 'asc' } },
    },
  });
  if (!c) throw new AppError('CLIENT_NOT_FOUND');
  return c;
}

type Rule = Prisma.CrossSellRuleGetPayload<object>;

async function offersFor(
  rule: Rule,
  client: Awaited<ReturnType<typeof clientCtx>>,
  onlyProductId?: string,
) {
  const vmIds = client.vehicles.map((v) => v.vehicleModelId).filter((x): x is string => !!x);
  if (rule.requireVehicleFit && !vmIds.length) return [];
  const conds: Prisma.Sql[] = [
    Prisma.sql`p."deletedAt" IS NULL`,
    Prisma.sql`NOT p."isHidden"`,
    Prisma.sql`p."categoryId" = ${rule.offerCategoryId}::uuid`,
  ];
  if (onlyProductId) conds.push(Prisma.sql`p.id = ${onlyProductId}::uuid`);
  if (rule.requireVehicleFit) {
    conds.push(Prisma.sql`EXISTS (SELECT 1 FROM "ProductFit" f WHERE f."productId" = p.id
      AND f."vehicleModelId" = ANY(${vmIds}::uuid[]))`);
  }
  if (rule.requireInStock)
    conds.push(
      Prisma.sql`p."stockTotal" - p."reservedTotal" >= ${rule.packQuantity.toString()}::numeric`,
    );
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT p.id FROM "Product" p WHERE ${Prisma.join(conds, ' AND ')}
    ORDER BY p."stockTotal" - p."reservedTotal" DESC, COALESCE(p."retailSalePrice", p."retailPrice") ASC NULLS LAST, p.id
    LIMIT 50`;
  if (!rows.length) return [];
  const products = await prisma.product.findMany({
    where: { id: { in: rows.map((r) => r.id) } },
    select: {
      id: true,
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
  const rate = (await getCurrentRate()).rate;
  const priceType = client.segment === 'WHOLESALE' ? await clientPriceType(client.id) : null;
  const ctx = { segment: client.segment, priceType, rate };
  const list = products
    .map((p) => ({ p, price: priceFor(p, ctx), available: D(p.stockTotal).minus(p.reservedTotal) }))
    .filter((x) => x.price)
    .sort(
      (a, b) =>
        b.available.comparedTo(a.available) ||
        a.price!.unitPriceUzs.comparedTo(b.price!.unitPriceUzs) ||
        a.p.id.localeCompare(b.p.id),
    );
  return list.slice(0, rule.maxOffers).map(({ p, price }) => ({
    productId: p.id,
    name: p.name,
    brand: p.brand?.name ?? null,
    unitPriceUzs: money(price!.unitPriceUzs),
    packQuantity: qtyOut(rule.packQuantity),
    packPriceUzs: money(r2(price!.unitPriceUzs.times(rule.packQuantity))),
  }));
}

async function cooled(rule: Rule, clientId: string): Promise<boolean> {
  if (rule.cooldownDays <= 0) return false;
  const since = new Date(Date.now() - rule.cooldownDays * 86_400_000);
  const o = await prisma.crossSellOffer.findFirst({
    where: { clientId, ruleId: rule.id, createdAt: { gt: since } },
    select: { id: true },
  });
  return !!o;
}

/** `GET /clients/:id/cross-sell` (4.14.2). */
export async function crossSellPanel(actor: Actor, clientId: string) {
  const client = await clientCtx(actor, clientId);
  const rules = await prisma.crossSellRule.findMany({
    where: { isActive: true, segment: client.segment },
    orderBy: [{ position: 'asc' }, { name: 'asc' }],
  });
  const out = [];
  for (const rule of rules) {
    if (await cooled(rule, clientId)) continue;
    const offers = await offersFor(rule, client);
    if (offers.length) out.push({ ruleId: rule.id, name: rule.name, offers });
  }
  return out;
}

/** `POST /clients/:id/cross-sell/offers` (4.14.3): matn qaytadi, `CrossSellOffer` yoziladi. */
export async function makeOffer(
  actor: Actor,
  clientId: string,
  body: { ruleId: string; productId: string },
) {
  const client = await clientCtx(actor, clientId);
  const rule = await prisma.crossSellRule.findFirst({
    where: { id: body.ruleId, isActive: true, segment: client.segment },
  });
  if (!rule) throw new AppError('CROSS_SELL_RULE_INVALID');
  const [offer] = await offersFor(rule, client, body.productId);
  if (!offer) throw new AppError('PRODUCT_NOT_FOUND');
  const tpl = (rule.messageTemplate as { uz: string; ru: string })[client.locale];
  const text = tpl
    .replaceAll('{product}', offer.name)
    .replaceAll('{brand}', offer.brand ?? '')
    .replaceAll('{qty}', offer.packQuantity)
    .replaceAll('{price}', formatUzs(offer.packPriceUzs))
    .replaceAll('{client}', client.name)
    .replace(/ {2,}/g, ' ')
    .trim();
  await prisma.crossSellOffer.create({
    data: { ruleId: rule.id, clientId, productId: body.productId, userId: actor.userId },
  });
  return { text };
}

/** `crossSell.dailyStats({ from, to, segment })` (4.14.6). */
export async function dailyStats(input: { from: string; to: string; segment: Segment }) {
  const tz = await getCompanyTimezone();
  const fromAt = zonedTimeToUtc(input.from, '00:00', tz);
  const toAt = zonedTimeToUtc(addDays(input.to, 1), '00:00', tz);
  const rows = await prisma.$queryRaw<
    Array<{
      ruleId: string;
      sellerId: string;
      date: string;
      orders: number;
      ordersWithOffer: number;
    }>
  >`SELECT r.id AS "ruleId", o."sellerId", to_char(o."createdAt" AT TIME ZONE ${tz}, 'YYYY-MM-DD') AS date,
      COUNT(*)::int AS orders,
      COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "OrderItem" i WHERE i."orderId" = o.id
        AND i."categoryId" = r."offerCategoryId"))::int AS "ordersWithOffer"
    FROM "CrossSellRule" r
    JOIN "Order" o ON o.segment = r.segment AND o.kind = 'STANDARD' AND o.status <> 'CANCELLED'
      AND o."isTest" = false AND o."sellerId" IS NOT NULL
      AND o."createdAt" >= ${fromAt} AND o."createdAt" < ${toAt}
    WHERE r.segment = ${input.segment}::"Segment"
    GROUP BY r.id, o."sellerId", date ORDER BY date, r.id, o."sellerId"`;
  return rows;
}
