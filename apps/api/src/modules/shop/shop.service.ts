import type { ShopCartPutBody, ShopOrderCreateBody, ShopProductsQuery } from '@azauto/shared';
import type { Segment } from '../../generated/prisma/client.js';
import { env } from '../../config/env.js';
import { SYSTEM_ACTOR } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import { consumeHourlyLimit } from '../../lib/hourlyLimit.js';
import { type Prisma, prisma, transaction } from '../../lib/prisma.js';
import { uuidv7 } from '../../lib/uuid.js';
import { writeAudit } from '../audit/audit.service.js';
import { replaceClientPhones, updateClient } from '../clients/clients.service.js';
import { publish8, segmentRooms } from './shop.events.js';
import { cancelLinkedOrder, dayRange } from './common.js';
import { publicFileUrl } from '../files/files.service.js';
import { D, money, r2 } from '../sales/money.js';
import {
  fx,
  getClientBalance,
  getReconciliation,
  orders,
  productLookup,
} from '../sales/sales.contract.js';
import { getCompanyTimezone, getSetting } from '../settings/settings.service.js';
import { localDate } from '../../lib/time.js';
import { accountView, type ShopCtx } from './shop.auth.js';

/** Mobil do'kon: katalog, savatcha, buyurtma, kabinet (8.3.3–8.3.6). */

type Price = Awaited<ReturnType<typeof productLookup.shopPrice>>[number]['price'];
type Stock = 'IN_STOCK' | 'LOW' | 'ON_ORDER';

interface PriceCtx {
  wholesale: boolean;
  roundTo: number;
  lowMax: number;
}

async function priceCtx(ctx: ShopCtx | null): Promise<PriceCtx> {
  const [roundTo, labels] = await Promise.all([
    getSetting('shop.priceRoundTo'),
    getSetting('shop.stockLabels'),
  ]);
  return { wholesale: ctx?.kind === 'WHOLESALE', roundTo, lowMax: labels.lowMax };
}

const roundTo = (v: string, step: number) => D(v).dividedBy(step).toDecimalPlaces(0).times(step);

function stockWord(available: string, lowMax: number): Stock {
  const a = D(available);
  if (a.greaterThan(lowMax)) return 'IN_STOCK';
  return a.greaterThan(0) ? 'LOW' : 'ON_ORDER';
}

/** Narx va qoldiq ko'rinishi: dona — so'm (yaxlitlangan) va so'z; optom — dollar va aniq son. */
function offer(price: Price, available: string, pc: PriceCtx) {
  if (pc.wholesale) {
    return {
      priceUsd: price?.priceUsd ?? null,
      priceUzs: price?.unitPriceUzs ?? null,
      available,
    };
  }
  const now = price ? roundTo(price.unitPriceUzs, pc.roundTo) : null;
  const old =
    price && D(price.listPriceUzs).greaterThan(price.unitPriceUzs)
      ? roundTo(price.listPriceUzs, pc.roundTo)
      : null;
  return {
    priceUzs: now ? money(now) : null,
    oldPriceUzs: old ? money(old) : null,
    stock: stockWord(available, pc.lowMax),
  };
}

const segOf = (ctx: ShopCtx | null): Segment => ctx?.segment ?? 'RETAIL';
const priceArgs = (ctx: ShopCtx | null) => ({
  segment: segOf(ctx),
  ...(ctx ? { clientId: ctx.clientId } : {}),
});

// --- Katalog (8.3.3) ---

export async function shopConfig() {
  const [enabled, testMode, companyName, logoUrl, contacts, deliveryMethods, stockLabels] =
    await Promise.all([
      getSetting('shop.enabled'),
      getSetting('shop.testMode'),
      getSetting('company.name'),
      getSetting('company.logoUrl'),
      getSetting('shop.contacts'),
      getSetting('shop.deliveryMethods'),
      getSetting('shop.stockLabels'),
    ]);
  // Kalitsiz do'kon yo'llari ishlamaydi (`shopEnabled`) — frontend ham o'chiq deb bilsin.
  if (!enabled || !env.JWT_SHOP_SECRET) return { enabled: false };
  return {
    enabled,
    testMode,
    companyName,
    logoUrl,
    contacts,
    deliveryMethods,
    stockLabels,
    currency: 'UZS',
  };
}

export async function banners() {
  const rows = await prisma.shopBanner.findMany({
    where: { isActive: true },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
  });
  return rows.map((b) => ({
    id: b.id,
    imageUrl: publicFileUrl(b.imageFileId),
    title: b.title,
    query: b.query,
  }));
}

export async function listProducts(ctx: ShopCtx | null, q: ShopProductsQuery) {
  const r = await productLookup.shopSearch({
    ...(q.q ? { q: q.q } : {}),
    ...(q.brand ? { brandId: q.brand } : {}),
    ...(q.quality ? { quality: q.quality } : {}),
    ...(q.type ? { categoryId: q.type } : {}),
    ...(q.vehicle ? { fitVehicleModelId: q.vehicle } : {}),
    ...(q.cursor ? { cursor: q.cursor } : {}),
    ...priceArgs(ctx),
    limit: q.limit,
  });
  const [prices, pc] = await Promise.all([
    productLookup.shopPrice(
      r.items.map((i) => i.id),
      priceArgs(ctx),
    ),
    priceCtx(ctx),
  ]);
  const byId = new Map(prices.map((p) => [p.productId, p.price]));
  return {
    items: r.items.map((i) => ({
      id: i.id,
      code: i.code,
      catalogNumber: i.catalogNumber,
      name: i.name,
      brand: i.brand,
      quality: i.quality,
      imageUrl: i.imageUrl,
      fits: i.fitsNames.names,
      ...offer(byId.get(i.id) ?? null, i.available, pc),
    })),
    nextCursor: r.nextCursor ?? null,
  };
}

export async function getProduct(ctx: ShopCtx | null, id: string) {
  const p = await productLookup.shopGet(id, priceArgs(ctx));
  if (!p) throw new AppError('PRODUCT_NOT_FOUND');
  const { price, available, ...rest } = p;
  return { ...rest, ...offer(price, available, await priceCtx(ctx)) };
}

export async function vehicles() {
  return (await productLookup.shopFacets({})).tree;
}

export async function home(ctx: ShopCtx | null) {
  const [b, n, facets, contacts] = await Promise.all([
    banners(),
    getSetting('shop.featuredCount'),
    productLookup.shopFacets({}),
    getSetting('shop.contacts'),
  ]);
  const list = await listProducts(ctx, { limit: 40 });
  return {
    banners: b,
    featured: list.items.filter((i) => i.imageUrl).slice(0, n),
    types: facets.categories,
    // 8.3.3 filtrlari «brend, sifat» uchun qiymatlar (boshqa do'kon yo'lida yo'q).
    brands: facets.brands.map((x) => ({ id: x.id, name: x.name })),
    qualities: facets.qualities.map((x) => x.quality),
    contacts,
  };
}

// --- Savatcha (8.3.4) ---

type CartItem = { productId: string; qty: number };

async function visibleIds(ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const rows = await prisma.product.findMany({
    where: { id: { in: ids }, deletedAt: null, isHidden: false },
    select: { id: true },
  });
  return new Set(rows.map((r) => r.id));
}

export async function getCart(ctx: ShopCtx) {
  const c = await prisma.shopCart.findUnique({ where: { accountId: ctx.accountId } });
  const items = (c?.items ?? []) as CartItem[];
  const [details, pc] = await Promise.all([
    prisma.product.findMany({
      where: { id: { in: items.map((i) => i.productId) }, deletedAt: null, isHidden: false },
      select: {
        id: true,
        code: true,
        catalogNumber: true,
        name: true,
        imageUrl: true,
        stockTotal: true,
        reservedTotal: true,
      },
    }),
    priceCtx(ctx),
  ]);
  const prices = new Map(
    (
      await productLookup.shopPrice(
        details.map((d) => d.id),
        priceArgs(ctx),
      )
    ).map((p) => [p.productId, p.price]),
  );
  const byId = new Map(details.map((d) => [d.id, d]));
  let totalUzs = D(0);
  let totalUsd = D(0);
  const lines = items
    .filter((i) => byId.has(i.productId))
    .map((i) => {
      const p = byId.get(i.productId)!;
      const o = offer(
        prices.get(p.id) ?? null,
        D(p.stockTotal).minus(p.reservedTotal).toString(),
        pc,
      );
      if (o.priceUzs) totalUzs = totalUzs.plus(D(o.priceUzs).times(i.qty));
      if ('priceUsd' in o && o.priceUsd) totalUsd = totalUsd.plus(D(o.priceUsd).times(i.qty));
      const { stockTotal: _s, reservedTotal: _r, ...prod } = p;
      return { ...prod, qty: i.qty, ...o };
    });
  return {
    items: lines,
    totalUzs: money(totalUzs),
    ...(pc.wholesale ? { totalUsd: money(totalUsd) } : {}),
  };
}

export async function putCart(ctx: ShopCtx, body: ShopCartPutBody) {
  const merged = new Map<string, number>();
  for (const i of body.items)
    merged.set(i.productId, Math.min(999, (merged.get(i.productId) ?? 0) + i.qty));
  if (merged.size > 100) throw validationError({ items: ['TOO_MANY'] });
  const ok = await visibleIds([...merged.keys()]);
  const items = [...merged]
    .filter(([id]) => ok.has(id))
    .map(([productId, qty]) => ({ productId, qty }));
  await prisma.shopCart.upsert({
    where: { accountId: ctx.accountId },
    create: { accountId: ctx.accountId, items },
    update: { items },
  });
  return getCart(ctx);
}

// --- Buyurtma (8.3.5) ---

function orderView(
  o: {
    id: string;
    number: number;
    createdAt: Date;
    status: string;
    totalUzs: Prisma.Decimal;
    totalUsd: Prisma.Decimal | null;
    items: Prisma.JsonValue;
    deliveryMethod: string;
    address: string | null;
    comment: string | null;
  },
  prefix: string,
) {
  return {
    id: o.id,
    number: `${prefix}${o.number}`,
    createdAt: o.createdAt,
    status: o.status,
    totalUzs: money(o.totalUzs),
    ...(o.totalUsd ? { totalUsd: money(o.totalUsd) } : {}),
    items: o.items,
    delivery: { method: o.deliveryMethod, address: o.address },
    comment: o.comment,
  };
}

export async function createOrder(
  ctx: ShopCtx,
  key: string | undefined,
  body: ShopOrderCreateBody,
) {
  if (!key || key.length > 100) throw validationError({ 'Idempotency-Key': ['REQUIRED'] });
  const prefix = await getSetting('shop.orderPrefix');
  const accepted = (o: { id: string; number: number }) => ({
    id: o.id,
    number: `${prefix}${o.number}`,
    status: 'NEW' as const,
    messageCode: 'SHOP_ORDER_ACCEPTED' as const,
  });
  const prior = await prisma.shopOrder.findUnique({
    where: { accountId_idempotencyKey: { accountId: ctx.accountId, idempotencyKey: key } },
  });
  if (prior) return accepted(prior);

  const methods = await getSetting('shop.deliveryMethods');
  const method = methods.find((m) => m.code === body.delivery.method);
  if (!method) throw validationError({ 'delivery.method': ['INVALID'] });
  if (method.requiresAddress && !body.delivery.address) throw new AppError('SHOP_ADDRESS_REQUIRED');
  const cart = await prisma.shopCart.findUnique({ where: { accountId: ctx.accountId } });
  const items = ((cart?.items ?? []) as CartItem[]).slice(0, 100);
  if (!items.length) throw new AppError('SHOP_CART_EMPTY');

  const limit = await consumeHourlyLimit(
    'shopOrder',
    ctx.accountId,
    await getSetting('shop.orderLimitPerHour'),
  );
  if (!limit.ok) {
    throw new AppError('RATE_LIMITED', {
      headers: { 'Retry-After': String(limit.retryAfterSec) },
      details: { retryAfter: limit.retryAfterSec },
    });
  }
  const [isTest, prices, pc, rate, products] = await Promise.all([
    getSetting('shop.testMode'),
    productLookup.shopPrice(
      items.map((i) => i.productId),
      priceArgs(ctx),
    ),
    priceCtx(ctx),
    fx.getCurrentRate(),
    prisma.product.findMany({
      where: { id: { in: items.map((i) => i.productId) }, deletedAt: null, isHidden: false },
      select: { id: true, name: true, catalogNumber: true },
    }),
  ]);
  const priceOf = new Map(prices.map((p) => [p.productId, p.price]));
  const prodOf = new Map(products.map((p) => [p.id, p]));
  const noPrice: string[] = [];
  const lines = items
    .filter((i) => prodOf.has(i.productId))
    .map((i) => {
      const p = prodOf.get(i.productId)!;
      const o = offer(priceOf.get(i.productId) ?? null, '0', pc);
      const usd = 'priceUsd' in o ? o.priceUsd : null;
      // 4.6.1: narxsiz tovarni buyurtma qilib bo'lmaydi (0 narx bilan yozilmaydi).
      if (!o.priceUzs || !D(o.priceUzs).greaterThan(0) || (pc.wholesale && !usd))
        noPrice.push(p.id);
      return {
        productId: p.id,
        name: p.name,
        catalogNumber: p.catalogNumber,
        qty: i.qty,
        unitPriceUzs: o.priceUzs ?? '0.00',
        ...(pc.wholesale ? { unitPriceUsd: usd ?? '0.00' } : {}),
      };
    });
  if (!lines.length) {
    await limit.release();
    throw new AppError('SHOP_CART_EMPTY');
  }
  if (noPrice.length) {
    await limit.release();
    throw new AppError('PRODUCT_NO_PRICE', { details: { productIds: noPrice } });
  }
  const totalUzs = r2(lines.reduce((s, l) => s.plus(D(l.unitPriceUzs).times(l.qty)), D(0)));
  const totalUsd = pc.wholesale
    ? r2(lines.reduce((s, l) => s.plus(D(l.unitPriceUsd ?? '0').times(l.qty)), D(0)))
    : null;
  const id = uuidv7();
  try {
    const created = await transaction(async (tx) => {
      const ext = await orders.createExternal(
        {
          source: 'SHOP',
          externalKey: id,
          clientId: ctx.clientId,
          segment: ctx.segment,
          items: lines.map((l) => ({
            productId: l.productId,
            qty: String(l.qty),
            unitPriceUzs: l.unitPriceUzs,
            ...(l.unitPriceUsd ? { unitPriceUsd: l.unitPriceUsd } : {}),
          })),
          rate: pc.wholesale ? rate.rate.toString() : null,
          isTest,
          comment: body.comment ?? null,
        },
        SYSTEM_ACTOR,
        { tx },
      );
      // Savatcha qulflanadi va qayta o'qiladi (8.3.5: tarkib, buyurtma va tozalash bitta
      // tranzaksiyada): parallel ikki so'rov (boshqa-boshqa kalit bilan) bitta savatchadan ikki
      // buyurtma ochmasin. Qulf tartibi: 4-modul (Client → Deal → Order), keyin o'z qatorlari.
      const [locked] = await tx.$queryRaw<Array<{ items: Prisma.JsonValue }>>`
        SELECT items FROM "ShopCart" WHERE "accountId" = ${ctx.accountId}::uuid FOR UPDATE`;
      const nowItems = ((locked?.items ?? []) as CartItem[]).slice(0, 100);
      if (!nowItems.length) throw new AppError('SHOP_CART_EMPTY');
      if (JSON.stringify(nowItems) !== JSON.stringify(items)) throw new AppError('CONFLICT');
      const o = await tx.shopOrder.create({
        data: {
          id,
          accountId: ctx.accountId,
          clientId: ctx.clientId,
          segment: ctx.segment,
          orderId: ext.orderId,
          isTest,
          items: lines,
          totalUzs,
          totalUsd,
          rate: pc.wholesale ? rate.rate : null,
          deliveryMethod: method.code,
          address: body.delivery.address ?? null,
          comment: body.comment ?? null,
          idempotencyKey: key,
        },
      });
      await tx.shopCart.update({ where: { accountId: ctx.accountId }, data: { items: [] } });
      await writeAudit(
        tx,
        { actorId: null },
        {
          action: 'shop_order.create',
          entityType: 'ShopOrder',
          entityId: o.id,
          after: { shopAccountId: ctx.accountId, number: o.number, totalUzs: money(totalUzs) },
        },
      );
      await publish8(
        tx,
        'shop.order_created',
        {
          shopOrderId: o.id,
          orderId: ext.orderId,
          clientId: ctx.clientId,
          segment: ctx.segment,
          isTest,
        },
        segmentRooms(ctx.segment),
      );
      return o;
    });
    return accepted(created);
  } catch (err) {
    await limit.release();
    // Parallel takror so'rov (bir xil `Idempotency-Key`): birinchisining javobi. Ikkinchisi savatcha
    // qulfida kutib bo'sh savatchani ko'radi yoki `UNIQUE (accountId, idempotencyKey)`ga uriladi.
    const p = await prisma.shopOrder.findUnique({
      where: { accountId_idempotencyKey: { accountId: ctx.accountId, idempotencyKey: key } },
    });
    if (p) return accepted(p);
    throw err;
  }
}

export async function myOrders(ctx: ShopCtx) {
  const prefix = await getSetting('shop.orderPrefix');
  const rows = await prisma.shopOrder.findMany({
    where: { accountId: ctx.accountId },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  return { items: rows.map((r) => orderView(r, prefix)) };
}

export async function myOrder(ctx: ShopCtx, id: string) {
  const o = await prisma.shopOrder.findFirst({ where: { id, accountId: ctx.accountId } });
  if (!o) throw new AppError('NOT_FOUND');
  return orderView(o, await getSetting('shop.orderPrefix'));
}

/** Mijoz o'zi bekor qiladi (faqat `NEW`). Qulf tartibi: 4-modul (Client → Deal → Order), keyin `ShopOrder`. */
export async function cancelMyOrder(ctx: ShopCtx, id: string) {
  const o = await prisma.shopOrder.findFirst({ where: { id, accountId: ctx.accountId } });
  if (!o) throw new AppError('NOT_FOUND');
  const contactPhone = (await getSetting('shop.contacts')).phone;
  const cannot = () => new AppError('SHOP_ORDER_CANNOT_CANCEL', { details: { contactPhone } });
  if (o.status !== 'NEW') throw cannot();
  await transaction(async (tx) => {
    await cancelLinkedOrder(o.orderId, 'SHOP_CUSTOMER', SYSTEM_ACTOR, tx, cannot);
    const r = await tx.shopOrder.updateMany({
      where: { id, status: 'NEW' },
      data: { status: 'CANCELLED', version: { increment: 1 } },
    });
    if (!r.count) throw cannot();
    await writeAudit(
      tx,
      { actorId: null },
      {
        action: 'shop_order.cancel',
        entityType: 'ShopOrder',
        entityId: id,
        after: { shopAccountId: ctx.accountId, status: 'CANCELLED' },
      },
    );
    await publish8(
      tx,
      'shop.order_cancelled',
      { shopOrderId: id, by: 'CUSTOMER' },
      segmentRooms(o.segment),
    );
  });
  return myOrder(ctx, id);
}

// --- Kabinet (8.3.6) ---

export async function me(ctx: ShopCtx) {
  const [v, contacts] = await Promise.all([
    accountView(ctx.accountId),
    getSetting('shop.contacts'),
  ]);
  return { ...v, contactPhone: contacts.phone };
}

export async function patchMe(
  ctx: ShopCtx,
  body: { name?: string | undefined; address?: string | null | undefined },
) {
  if (body.name !== undefined) await updateClient(ctx.clientId, { name: body.name }, SYSTEM_ACTOR);
  if (body.address !== undefined) {
    await prisma.shopAccount.update({
      where: { id: ctx.accountId },
      data: { address: body.address || null },
    });
  }
  return me(ctx);
}

export async function changePhone(ctx: ShopCtx, phone: string) {
  const current = await prisma.clientPhone.findMany({
    where: { clientId: ctx.clientId },
    orderBy: [{ isPrimary: 'desc' }, { position: 'asc' }],
    select: { e164: true },
  });
  const rest = current
    .slice(1)
    .map((p) => p.e164)
    .filter((p) => p !== phone);
  await replaceClientPhones(ctx.clientId, [phone, ...rest], SYSTEM_ACTOR);
  return me(ctx);
}

export async function balance(ctx: ShopCtx) {
  if (ctx.kind !== 'WHOLESALE') throw new AppError('FORBIDDEN');
  // 4-modul qarzni musbat beradi; 8.3.6: manfiy — qarz, musbat — ortiqcha to'lov.
  const b = await getClientBalance(ctx.clientId);
  const { balanceUzs } = b;
  const balanceUsd = 'balanceUsd' in b ? b.balanceUsd : undefined;
  return {
    balanceUzs: money(D(0).minus(balanceUzs)),
    ...(balanceUsd ? { balanceUsd: money(D(0).minus(balanceUsd)) } : {}),
  };
}

export async function reconciliation(
  ctx: ShopCtx,
  q: { from?: string | undefined; to?: string | undefined },
) {
  if (ctx.kind !== 'WHOLESALE') throw new AppError('FORBIDDEN');
  const todayR = await dayRange();
  const to = q.to ?? todayR.date;
  const from = q.from ?? `${todayR.date.slice(0, 8)}01`;
  // Sxema faqat `YYYY-MM-DD` shaklini tekshiradi; `2026-02-31` kabi yo'q sana rad etiladi.
  const real = (d: string) => {
    const t = new Date(`${d}T00:00:00Z`);
    return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
  };
  if (!real(from)) throw validationError({ from: ['DATE_INVALID'] });
  if (!real(to)) throw validationError({ to: ['DATE_INVALID'] });
  if (from > to) throw validationError({ from: ['AFTER_TO'] });
  const a = await dayRange(from);
  const b = await dayRange(to);
  // Davr ≤ 366 kun (8.3.6), ikkala chet ham kiradi.
  if (b.to.getTime() - a.from.getTime() > 366 * 86400_000)
    throw validationError({ to: ['PERIOD_TOO_LONG'] });
  const [r, prefix, tz] = await Promise.all([
    getReconciliation(ctx.clientId, a.from, b.to),
    getSetting('orders.numberPrefix'),
    getCompanyTimezone(),
  ]);
  // 8.3.6 shakli: `docType`, `docNumber`, ishorali summa; qoldiq mijoz tomonidan (manfiy — qarz).
  const neg = (v: string) => money(D(0).minus(v));
  const rows = r.rows.length
    ? [
        {
          date: from,
          docType: 'OPENING' as const,
          docNumber: null,
          amountUzs: neg(r.openingBalanceUzs),
          balanceUzs: neg(r.openingBalanceUzs),
        },
        ...r.rows.map((x) => ({
          date: localDate(x.at, tz),
          docType: x.type === 'ORDER' ? ('PURCHASE' as const) : ('PAYMENT' as const),
          docNumber: `${prefix}${x.number}`,
          amountUzs: x.type === 'ORDER' ? neg(x.amountUzs) : money(x.amountUzs),
          balanceUzs: neg(x.balanceUzs),
        })),
      ]
    : [];
  return {
    from,
    to,
    openingBalanceUzs: neg(r.openingBalanceUzs),
    rows,
    closingBalanceUzs: neg(r.closingBalanceUzs),
  };
}
