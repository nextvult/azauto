import { parseMoneyInput } from '@azauto/shared';
import { assertPermission, type BotActor, type StaffActor } from '../../lib/botActor.js';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { D, money, ZERO } from '../sales/money.js';
import { getSetting } from '../settings/settings.service.js';
import { cashOnHandMap } from './cash.service.js';
import { mapUrlOf, today } from './common.js';
import { closeDeliveryCore, type DeliveryRow } from './delivery.service.js';
import { getCourierDaySummary } from './earnings.service.js';

/**
 * Kuryer boti uchun yadro funksiyalari (8.6, S.3.9). Bot (9-modul) faqat shularni chaqiradi.
 * Hammasi birinchi argument sifatida `actor` oladi (`courier.self`), faqat o'z yozuvlari bilan
 * ishlaydi, matn emas — ma'lumot va xato kodi qaytaradi (8.2.4).
 */

export interface CourierCard {
  code: string;
  orderLabel: string;
  clientName: string | null;
  phone: string;
  addressText: string | null;
  mapUrl: string | null;
  items: Array<{ name: string; qty: string }>;
  cashToCollectUzs: string;
  zoneName: string;
  zonePriceUzs: string;
  note: string | null;
}

function cardOf(
  d: Pick<
    DeliveryRow,
    | 'code'
    | 'orderLabel'
    | 'phone'
    | 'addressText'
    | 'lat'
    | 'lng'
    | 'itemsSnapshot'
    | 'cashToCollectUzs'
    | 'zoneName'
    | 'zonePriceUzs'
    | 'note'
  >,
  clientName: string | null,
  tpl: string,
): CourierCard {
  return {
    code: d.code,
    orderLabel: d.orderLabel,
    clientName,
    phone: d.phone,
    addressText: d.addressText,
    mapUrl: mapUrlOf(tpl, d.lat, d.lng),
    items: (d.itemsSnapshot as Array<{ name: string; qty: string }>) ?? [],
    cashToCollectUzs: money(d.cashToCollectUzs),
    zoneName: d.zoneName,
    // 8.2.5: kuryerning o'ziga o'z zona narxi ko'rinadi.
    zonePriceUzs: money(d.zonePriceUzs),
    note: d.note,
  };
}

async function cardsOf(rows: Array<Parameters<typeof cardOf>[0] & { clientId: string }>) {
  const [clients, tpl] = await Promise.all([
    prisma.client.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.clientId))] } },
      select: { id: true, name: true },
    }),
    getSetting('delivery.mapUrlTemplate'),
  ]);
  const names = new Map(clients.map((c) => [c.id, c.name]));
  return rows.map((r) => cardOf(r, names.get(r.clientId) ?? null, tpl));
}

/** Kartochka (8.6): boshqa kuryerning kodi → `404 DELIVERY_NOT_FOUND`. */
export async function getCourierCard(actor: BotActor, code: string): Promise<CourierCard> {
  assertPermission(actor, 'courier.self');
  const d = await prisma.delivery.findUnique({ where: { code: code.trim().toUpperCase() } });
  if (!d || d.courierId !== actor.userId) throw new AppError('DELIVERY_NOT_FOUND');
  return (await cardsOf([d]))[0]!;
}

/** «📦 Buyurtmalarim»: faqat `ON_ROUTE`, eskisi birinchi, `limit ≤ 20`. */
export async function listMyDeliveries(actor: BotActor, o: { limit?: number } = {}) {
  assertPermission(actor, 'courier.self');
  const limit = Math.min(Math.max(o.limit ?? 8, 1), 20);
  const [rows, totalOnRoute] = await Promise.all([
    prisma.delivery.findMany({
      where: { courierId: actor.userId, status: 'ON_ROUTE' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: limit,
    }),
    prisma.delivery.count({ where: { courierId: actor.userId, status: 'ON_ROUTE' } }),
  ]);
  return { items: await cardsOf(rows), totalOnRoute };
}

/** Botga qaysi oqim kerakligini aytadi: summa so'raladimi (8.4.4). */
export async function prepareClose(actor: BotActor, code: string) {
  assertPermission(actor, 'courier.self');
  const d = await prisma.delivery.findUnique({ where: { code: code.trim().toUpperCase() } });
  if (!d || d.courierId !== actor.userId) throw new AppError('DELIVERY_NOT_FOUND');
  if (d.status === 'DELIVERED' || d.status === 'RETURNED')
    throw new AppError('DELIVERY_ALREADY_CLOSED');
  if (d.status === 'CANCELLED') throw new AppError('DELIVERY_CANCELLED');
  return {
    code: d.code,
    cashToCollectUzs: money(d.cashToCollectUzs),
    needsCash: D(d.cashToCollectUzs).greaterThan(0),
  };
}

/** ✅ Yetkazildi (8.4.4). Takror chaqiruv → `409 DELIVERY_ALREADY_CLOSED`, naqd bir marta. */
export async function completeDelivery(
  actor: StaffActor,
  deliveryRef: string,
  input: { cashCollectedUzs?: string | undefined } = {},
) {
  return closeDeliveryCore(actor, deliveryRef, {
    result: 'DELIVERED',
    cashCollectedUzs: input.cashCollectedUzs,
  });
}

/** ❌ Qaytdi (8.4.4). */
export async function returnDelivery(
  actor: StaffActor,
  deliveryRef: string,
  input: { reasonCode?: string | undefined; reasonText?: string | undefined } = {},
) {
  return closeDeliveryCore(actor, deliveryRef, {
    result: 'RETURNED',
    reasonCode: input.reasonCode,
    reasonText: input.reasonText,
  });
}

/** Qaytish sabablari (`delivery.returnReasons`); `OTHER` doim mavjud (ro'yxatga yozilmaydi). */
export async function getReturnReasons() {
  return getSetting('delivery.returnReasons');
}

/** 💵 Qo'limdagi pul (8.5.1): qoldiq va oxirgi 5 topshiriq. */
export async function getMyCash(actor: BotActor) {
  assertPermission(actor, 'courier.self');
  const [cash, last] = await Promise.all([
    cashOnHandMap([actor.userId]),
    prisma.courierCashHandover.findMany({
      where: { courierId: actor.userId, deletedAt: null },
      orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
      take: 5,
    }),
  ]);
  return {
    cashOnHandUzs: money(cash.get(actor.userId) ?? ZERO),
    lastHandovers: last.map((h) => ({
      id: h.id,
      amountUzs: money(h.amountUzs),
      receivedAt: h.receivedAt,
    })),
  };
}

/** 📊 Bugun (8.6): «Keldim» vaqtini bot 5-modul `getTodayAttendance` dan alohida oladi. */
export async function getMyToday(actor: BotActor) {
  assertPermission(actor, 'courier.self');
  const s = await getCourierDaySummary(actor.userId, await today());
  return {
    deliveredCount: s.deliveredCount,
    returnedCount: s.returnedCount,
    feeUzs: s.feeUzs,
    onRouteCount: s.onRouteCount,
    cashOnHandUzs: s.cashOnHandUzs,
  };
}

export { parseMoneyInput };
