import type { Channel } from '../../generated/prisma/client.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma, type Db } from '../../lib/prisma.js';
import { registerReportSection } from '../../lib/registries.js';
import { registerPayrollSource } from '../../lib/staff.js';
import { registerClientMergeHook, type ClientMergeContext } from '../clients/merge.service.js';
import { sendSystemMessage } from '../conversations/send.service.js';
import { notifyUserExternal } from '../notifications/external.js';
import { notify } from '../notifications/notifications.service.js';
import { registerNotificationType } from '../notifications/registry.js';
import { getSetting } from '../settings/settings.service.js';
import { listActiveWithPermission } from '../users/users.service.js';
import { getCourierCard } from './delivery.bot.service.js';
import { cancelForOrder } from './delivery.service.js';
import { countOnRoute, getDailyDigest, worksSource } from './earnings.service.js';
import { botActorFor } from '../../lib/botActor.js';
import { formatUzs, D } from '../sales/money.js';

/** 8-modul (kuryer va usta) tinglovchilari, registrlar va merge hook (8.4.8, 8.11, 8.12). */

/** Mijozga xabar: SMS'siz kanallar (8.4.3) — faqat telefon bo'lsa `SKIPPED`. */
const NO_SMS: Channel[] = [
  'TELEGRAM',
  'TELEGRAM_BUSINESS',
  'INSTAGRAM',
  'MESSENGER',
  'WHATSAPP',
  'TEST',
];

async function admins(db: Db = prisma): Promise<string[]> {
  return (await listActiveWithPermission('deliveries.manage', {}, db)).map((u) => u.id);
}

function fill(t: string, vars: Record<string, string>): string {
  return t.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
}

async function clientMessage(deliveryId: string, kind: 'onRoute' | 'delivered') {
  const d = await prisma.delivery.findUnique({
    where: { id: deliveryId },
    include: { courier: { select: { name: true } } },
  });
  if (!d) return;
  const client = await prisma.client.findUnique({
    where: { id: d.clientId },
    select: { locale: true },
  });
  if (!client) return;
  const msgs = await getSetting('delivery.messages');
  const tpl = msgs[kind][client.locale === 'ru' ? 'ru' : 'uz'];
  await sendSystemMessage({
    clientId: d.clientId,
    authorType: 'AUTO',
    purpose: 'DELIVERY_STATUS',
    target: 'DEFAULT',
    allowedChannels: NO_SMS,
    text: fill(tpl, { courier: d.courier.name, order: d.orderLabel, code: d.code }),
    idempotencyKey: `delivery:${d.id}:${kind === 'onRoute' ? 'ON_ROUTE' : 'DELIVERED'}`,
  });
}

/** Merge hook (8.12, S.2.3): `Delivery`, `ShopOrder` va `ShopAccount` asosiy mijozga. */
export async function mergeDeliveryShopHook({
  tx,
  primaryId,
  secondaryId,
}: ClientMergeContext): Promise<void> {
  await tx.delivery.updateMany({ where: { clientId: secondaryId }, data: { clientId: primaryId } });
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

let registered = false;

export function registerDelivery(): void {
  if (registered) return;
  registered = true;

  for (const code of [
    'DELIVERY_DELIVERED',
    'DELIVERY_DELIVERED_SHORT',
    'DELIVERY_RETURNED',
    'COURIER_INACTIVE',
    'MASTER_WORK_PENDING',
  ]) {
    registerNotificationType({ code, audience: 'TARGETED', push: false, retention: 'LONG' });
  }
  registerPayrollSource('WORKS', worksSource);
  registerClientMergeHook('8.delivery_shop', mergeDeliveryShopHook);
  registerReportSection('daily_summary', 'couriers', async ({ date }) => {
    const d = await getDailyDigest(date);
    return d.couriers.length || d.onRouteCount
      ? { couriers: d.couriers, onRouteCount: d.onRouteCount }
      : null;
  });
  registerReportSection('daily_summary', 'masters', async ({ date }) => {
    const d = await getDailyDigest(date);
    return d.masters.length ? d.masters : null;
  });
  registerReportSection('team_digest', 'couriersOnRoad', async ({ segment }) => {
    const n = await countOnRoute(segment);
    return n ? { onRouteCount: n } : null;
  });

  // Mijozga «yo'lda» va kuryerga kartochka (8.4.3, 8.6).
  domainEvents.on(
    'delivery.created',
    async (p) => {
      if (p.notifyClient) await clientMessage(p.deliveryId, 'onRoute');
    },
    { id: '8.delivery.created.client', mode: 'async' },
  );
  domainEvents.on(
    'delivery.created',
    async (p) => {
      const d = await prisma.delivery.findUnique({
        where: { id: p.deliveryId },
        select: { code: true, status: true },
      });
      const courier = await prisma.user.findUnique({
        where: { id: p.courierId },
        select: { id: true, role: true },
      });
      if (!d || d.status !== 'ON_ROUTE' || !courier) return;
      const card = await getCourierCard(botActorFor(courier), d.code);
      await notifyUserExternal(
        p.courierId,
        {
          code: 'delivery.card',
          params: card as unknown as Record<string, unknown>,
          buttons: [
            [
              {
                labelCode: 'delivery.delivered',
                action: 'delivery.complete',
                payload: { code: d.code },
              },
              {
                labelCode: 'delivery.returned',
                action: 'delivery.return',
                payload: { code: d.code },
              },
            ],
          ],
        },
        { dedupeKey: `delivery:${p.deliveryId}:card` },
      );
    },
    { id: '8.delivery.created.courier', mode: 'async' },
  );
  domainEvents.on(
    'delivery.cancelled',
    async (p) => {
      const d = await prisma.delivery.findUnique({
        where: { id: p.deliveryId },
        select: { code: true },
      });
      if (!d) return;
      await notifyUserExternal(
        p.courierId,
        { code: 'delivery.cancelled', params: { code: d.code } },
        { dedupeKey: `delivery:${p.deliveryId}:cancelled` },
      );
    },
    { id: '8.delivery.cancelled.courier', mode: 'async' },
  );
  // Yetkazildi: mijozga xabar va xodimlarga bildirishnoma (8.4.8).
  domainEvents.on(
    'delivery.delivered',
    async (p) => {
      if (p.notifyClient) await clientMessage(p.deliveryId, 'delivered');
    },
    { id: '8.delivery.delivered.client', mode: 'async' },
  );
  domainEvents.on(
    'delivery.delivered',
    async (p) => {
      const adm = await admins();
      const short = D(p.shortfallUzs).greaterThan(0);
      const data = { ...p };
      if (short) {
        await notify({
          type: 'DELIVERY_DELIVERED_SHORT',
          clientId: p.clientId,
          userIds: [...new Set([p.createdById, ...adm])],
          data,
        });
      } else if (!adm.includes(p.createdById)) {
        await notify({
          type: 'DELIVERY_DELIVERED',
          clientId: p.clientId,
          userIds: [p.createdById],
          data,
        });
      }
    },
    { id: '8.delivery.delivered.notify', mode: 'async' },
  );
  domainEvents.on(
    'delivery.returned',
    async (p) => {
      const adm = await admins();
      await notify({
        type: 'DELIVERY_RETURNED',
        clientId: p.clientId,
        userIds: [...new Set([p.createdById, ...adm])],
        data: { ...p },
      });
    },
    { id: '8.delivery.returned.notify', mode: 'async' },
  );
  // Naqd: kuryerga xabar (8.4.8).
  for (const ev of ['courier.cash_received', 'courier.cash_handover_deleted'] as const) {
    domainEvents.on(
      ev,
      async (p) => {
        await notifyUserExternal(
          p.courierId,
          {
            code: ev,
            params: {
              ...(p.amountUzs !== undefined
                ? { amountUzs: p.amountUzs, amountText: formatUzs(D(p.amountUzs)) }
                : {}),
              cashOnHandUzs: p.cashOnHandUzs,
            },
          },
          { dedupeKey: `${ev}:${p.handoverId}` },
        );
      },
      { id: `8.${ev}.courier`, mode: 'async' },
    );
  }
  // Usta: kutayotgan ish → `masterWorks.manage` egalariga (8.7.3 (2)).
  domainEvents.on(
    'master_work.created',
    async (p) => {
      if (p.status !== 'PENDING') return;
      const users = await listActiveWithPermission('masterWorks.manage');
      const w = await prisma.masterWork.findUnique({
        where: { id: p.workId },
        select: { title: true },
      });
      await notify({
        type: 'MASTER_WORK_PENDING',
        userIds: users.map((u) => u.id),
        data: { ...p, title: w?.title ?? null },
      });
    },
    { id: '8.master_work.pending', mode: 'async' },
  );
  // Kuryer faolsizlantirilsa va yo'ldagi yozuvi qolsa — adminlarga (8.4.8).
  const inactive = async (userId: string) => {
    const u = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, name: true },
    });
    if (!u || u.role !== 'COURIER') return;
    const n = await prisma.delivery.count({ where: { courierId: userId, status: 'ON_ROUTE' } });
    if (!n) return;
    await notify({
      type: 'COURIER_INACTIVE',
      userIds: await admins(),
      data: { courierId: userId, name: u.name, onRouteCount: n },
    });
  };
  domainEvents.on(
    'user.updated',
    async (p) => {
      if (p.changes.isActive === false) await inactive(p.userId);
    },
    { id: '8.courier.inactive.updated', mode: 'async' },
  );
  domainEvents.on('user.deleted', async (p) => inactive(p.userId), {
    id: '8.courier.inactive.deleted',
    mode: 'async',
  });
  // 4-modul buyurtmasi bekor qilinsa, yo'ldagi yetkazish ham bekor (S.4.1, 8.11).
  domainEvents.on(
    'order.cancelled',
    async (p) => {
      await cancelForOrder(p.orderId);
    },
    { id: '8.delivery.order_cancelled', mode: 'async' },
  );
}
