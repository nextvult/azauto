import { domainEvents } from '../../lib/domainEvents.js';
import { logger } from '../../lib/logger.js';
import { afterCommit, isManagedTx, prisma, transaction } from '../../lib/prisma.js';
import { registerClientMergeHook, type ClientMergeContext } from '../clients/merge.service.js';
import { ingestLead } from '../deals/ingest.service.js';
import { notify } from '../notifications/notifications.service.js';
import { registerNotificationType } from '../notifications/registry.js';
import { formatUzs } from '../sales/money.js';
import { getSetting } from '../settings/settings.service.js';
import { listActiveWithPermission } from '../users/users.service.js';
import { dropAccountState, ensureShopLeadSource } from './shop.auth.js';
import { syncFromOrder } from './shop.admin.service.js';

/** Do'kon tinglovchilari va merge hook (8.3.5, 8.4, 8.5). */

let registered = false;

class LeadAlreadyIngested extends Error {}

/**
 * Buyurtma lidi (8.3.5, 5-qadam). Bir marta: `ingestLead` va `ShopOrder.leadIngestedAt` bitta
 * tranzaksiyada — jarayon o'rtada o'lsa lid ham, belgi ham yozilmaydi (ish qayta uriniladi), parallel
 * ikki ish bo'lsa ikkinchisi belgi qatorida kutib, uni ko'rib orqaga qaytadi (takror lid yo'q).
 * Qulf tartibi: 1-modul (telefon, Client → Deal), keyin `ShopOrder`.
 */
export async function ingestShopOrderLead(shopOrderId: string): Promise<void> {
  const o = await prisma.shopOrder.findUnique({ where: { id: shopOrderId } });
  if (!o || o.leadIngestedAt) return;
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
  try {
    await transaction(async (tx) => {
      await ingestLead(
        {
          segment: o.segment,
          leadSourceId,
          channel: 'FORM',
          phones: c.phones.map((p) => p.e164),
          name: c.name,
          note: note.slice(0, 2000),
        },
        { tx },
      );
      const r = await tx.shopOrder.updateMany({
        where: { id: o.id, leadIngestedAt: null },
        data: { leadIngestedAt: new Date() },
      });
      if (!r.count) throw new LeadAlreadyIngested();
    });
  } catch (err) {
    if (err instanceof LeadAlreadyIngested) return;
    throw err;
  }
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
  // Hisob holati keshida eski `clientId` turadi (60 s) — commit'dan keyin tozalanadi.
  if (isManagedTx(tx)) afterCommit(tx, () => dropAccountState(sec.id));
  else await dropAccountState(sec.id);
  const prim = await tx.shopAccount.findUnique({ where: { clientId: primaryId } });
  if (!prim) {
    await tx.shopAccount.update({ where: { id: sec.id }, data: { clientId: primaryId } });
    return;
  }
  // Ikkalasida bor: ikkinchisining buyurtmalari asosiy hisobga, sessiyalari yopiladi, hisob o'chadi.
  // `UNIQUE (accountId, idempotencyKey)`: ikki hisobda bir xil kalit bo'lsa (kam, lekin mumkin)
  // ko'chiriladigan buyurtma kaliti noyob qilinadi — aks holda butun birlashtirish yiqilardi.
  await tx.$executeRaw`
    UPDATE "ShopOrder" s SET "accountId" = ${prim.id}::uuid,
      "idempotencyKey" = CASE WHEN EXISTS (
        SELECT 1 FROM "ShopOrder" p
        WHERE p."accountId" = ${prim.id}::uuid AND p."idempotencyKey" = s."idempotencyKey"
      ) THEN s."idempotencyKey" || ':merged:' || s.id::text ELSE s."idempotencyKey" END
    WHERE s."accountId" = ${sec.id}::uuid`;
  await tx.shopSession.updateMany({
    where: { accountId: sec.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await tx.shopAccount.delete({ where: { id: sec.id } });
}

export function registerShop(): void {
  if (registered) return;
  registered = true;
  // S.4.3: push — yaratilganda ✓, bekor qilinganda —.
  registerNotificationType({
    code: 'SHOP_ORDER_CREATED',
    audience: 'TARGETED',
    push: true,
    retention: 'LONG',
  });
  registerNotificationType({
    code: 'SHOP_ORDER_CANCELLED',
    audience: 'TARGETED',
    push: false,
    retention: 'LONG',
  });
  registerClientMergeHook('8.shop', mergeShopHook);
  // Mijoz segmenti ko'chsa (1.14.5) hisob holati keshi darhol tashlanadi: tur va segment
  // mosligi (`kindMatchesSegment`) 60 soniyalik keshni kutmasdan tekshiriladi.
  domainEvents.on(
    'client.segment_moved',
    async (p) => {
      const a = await prisma.shopAccount.findUnique({
        where: { clientId: p.clientId },
        select: { id: true },
      });
      if (a) await dropAccountState(a.id);
    },
    { id: '8.shop.segment_moved', mode: 'afterCommit' },
  );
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
  // Bekor qilindi (8.4): qabul qiluvchilar — yaratilgandagidek (`shop.orders` + segment).
  domainEvents.on(
    'shop.order_cancelled',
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
        type: 'SHOP_ORDER_CANCELLED',
        userIds: users.map((u) => u.id),
        clientId: o.clientId,
        data: {
          shopOrderId: o.id,
          number: `${prefix}${o.number}`,
          client: c?.name ?? null,
          by: p.by,
          totalUzs: o.totalUzs.toFixed(2),
          isTest: o.isTest,
        },
      });
    },
    { id: '8.shop.order_cancelled_notify', mode: 'async' },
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
