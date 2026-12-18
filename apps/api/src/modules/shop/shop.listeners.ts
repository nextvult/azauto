import { domainEvents } from '../../lib/domainEvents.js';
import { logger } from '../../lib/logger.js';
import { prisma } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { registerClientMergeHook, type ClientMergeContext } from '../clients/merge.service.js';
import { ingestLead } from '../deals/ingest.service.js';
import { notify } from '../notifications/notifications.service.js';
import { registerNotificationType } from '../notifications/registry.js';
import { formatUzs } from '../sales/money.js';
import { getSetting } from '../settings/settings.service.js';
import { listActiveWithPermission } from '../users/users.service.js';
import { ensureShopLeadSource } from './shop.auth.js';
import { syncFromOrder } from './shop.admin.service.js';

/** Do'kon tinglovchilari va merge hook (8.3.5, 8.4, 8.5). */

let registered = false;

/** Buyurtma lidi (8.3.5, 5-qadam). Bir marta: Redis belgisi bilan; xato bo'lsa ish qayta uriniladi. */
export async function ingestShopOrderLead(shopOrderId: string): Promise<void> {
  const flag = `shop:order:${shopOrderId}:lead`;
  if (await redis.get(flag)) return;
  const o = await prisma.shopOrder.findUnique({ where: { id: shopOrderId } });
  if (!o) return;
  const c = await prisma.client.findUnique({
    where: { id: o.clientId },
    select: {
      name: true,
      phones: {
        orderBy: [{ isPrimary: 'desc' }, { position: 'asc' }],
        take: 1,
        select: { e164: true },
      },
    },
  });
  if (!c) return;
  const prefix = await getSetting('shop.orderPrefix');
  const items = o.items as Array<{ name: string; qty: number; unitPriceUzs: string }>;
  const note = [
    `${prefix}${o.number}${o.isTest ? ' (sinov)' : ''}`,
    ...items.map((i) => `${i.name} × ${i.qty} = ${formatUzs(i.unitPriceUzs)}`),
    `Jami: ${formatUzs(o.totalUzs)}`,
  ].join('\n');
  const leadSourceId = await ensureShopLeadSource(o.segment, 'order');
  await ingestLead({
    segment: o.segment,
    leadSourceId,
    channel: 'FORM',
    phones: c.phones.map((p) => p.e164),
    name: c.name,
    note: note.slice(0, 2000),
  });
  await redis.set(flag, '1', 'EX', 30 * 86400);
}

/** Merge hook (8.5, S.2.3): `ShopOrder` va `ShopAccount` asosiy mijozga. */
export async function mergeShopHook({
  tx,
  primaryId,
  secondaryId,
}: ClientMergeContext): Promise<void> {
  await tx.shopOrder.updateMany({
    where: { clientId: secondaryId },
    data: { clientId: primaryId },
  });
  const sec = await tx.shopAccount.findUnique({ where: { clientId: secondaryId } });
  if (!sec) return;
  const prim = await tx.shopAccount.findUnique({ where: { clientId: primaryId } });
  if (!prim) {
    await tx.shopAccount.update({ where: { id: sec.id }, data: { clientId: primaryId } });
    return;
  }
  // Ikkalasida bor: ikkinchisining buyurtmalari asosiy hisobga, sessiyalari yopiladi, hisob o'chadi.
  await tx.shopOrder.updateMany({ where: { accountId: sec.id }, data: { accountId: prim.id } });
  await tx.shopSession.updateMany({
    where: { accountId: sec.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await tx.shopAccount.delete({ where: { id: sec.id } });
}

export function registerShop(): void {
  if (registered) return;
  registered = true;
  for (const code of ['SHOP_ORDER_CREATED']) {
    registerNotificationType({ code, audience: 'TARGETED', push: true, retention: 'LONG' });
  }
  registerClientMergeHook('8.shop', mergeShopHook);
  domainEvents.on(
    'shop.order_created',
    async (p) => {
      try {
        await ingestShopOrderLead(p.shopOrderId);
      } catch (err) {
        // Buyurtma bekor bo'lmaydi; lid qayta urinishda (ish qayta ishga tushadi).
        logger.error({ err, shopOrderId: p.shopOrderId }, "do'kon buyurtmasi lidi xato");
        throw err;
      }
    },
    { id: '8.shop.order_lead', mode: 'async' },
  );
  domainEvents.on(
    'shop.order_created',
    async (p) => {
      const o = await prisma.shopOrder.findUnique({ where: { id: p.shopOrderId } });
      if (!o) return;
      const users = await listActiveWithPermission('shop.orders', { segment: o.segment });
      const c = await prisma.client.findUnique({
        where: { id: o.clientId },
        select: { name: true },
      });
      const prefix = await getSetting('shop.orderPrefix');
      await notify({
        type: 'SHOP_ORDER_CREATED',
        userIds: users.map((u) => u.id),
        clientId: o.clientId,
        data: {
          shopOrderId: o.id,
          number: `${prefix}${o.number}`,
          client: c?.name ?? null,
          items: o.items,
          totalUzs: o.totalUzs.toFixed(2),
          totalUsd: o.totalUsd?.toFixed(2) ?? null,
          deliveryMethod: o.deliveryMethod,
          isTest: o.isTest,
        },
      });
    },
    { id: '8.shop.order_notify', mode: 'async' },
  );
  domainEvents.on('order.delivered', (p) => syncFromOrder(p.orderId, 'COMPLETED'), {
    id: '8.shop.order_delivered',
    mode: 'async',
  });
  domainEvents.on('order.cancelled', (p) => syncFromOrder(p.orderId, 'CANCELLED'), {
    id: '8.shop.order_cancelled',
    mode: 'async',
  });
}
