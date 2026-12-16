import { randomUUID } from 'node:crypto';
import { DELIVERY_CODE_ALPHABET, type Segment } from '@azauto/shared';
import type { Worker } from 'bullmq';
import { prisma } from '../src/lib/prisma.js';
import { registerStaffPort, resetStaffPort, type ActivityInput } from '../src/lib/staff.js';
import { registerDelivery } from '../src/modules/delivery/delivery.listeners.js';
import {
  registerExternalNotifier,
  type ExternalMessage,
} from '../src/modules/notifications/external.js';
import { api, bearer, createUser } from './helpers.js';
import { customer, postOrder, product, startSalesTestWorkers } from './sales.js';

/** 8-modul (kuryer va usta) testlari uchun yordamchilar. */

export function startDeliveryTestWorkers(): Worker[] {
  registerDelivery();
  return startSalesTestWorkers();
}

export async function zone(name = 'Chilonzor', priceUzs = '40000', position = 0) {
  return prisma.deliveryZone.create({ data: { name, priceUzs, position } });
}

export async function courier(name?: string) {
  return createUser({ role: 'COURIER', ...(name ? { name } : {}) });
}

/** Yetkaziladigan buyurtma (API orqali); `cash` — olinadigan naqd (`paidUzs − acceptedUzs`). */
export async function deliverableOrder(
  token: string,
  o: { cash?: string; segment?: Segment } = {},
) {
  const clientId = await customer({ segment: o.segment ?? 'RETAIL' });
  const p = await product({ stock: '5', retailPrice: '150000' });
  const r = await postOrder(token, { clientId, items: [{ productId: p.id, quantity: '1' }] });
  if (r.status !== 201) throw new Error(`order: ${r.status} ${JSON.stringify(r.body)}`);
  await prisma.order.update({ where: { id: r.body.id }, data: { paidUzs: o.cash ?? '0' } });
  return { orderId: r.body.id as string, clientId };
}

export function postDelivery(token: string, body: Record<string, unknown>) {
  return api()
    .post('/api/v1/deliveries')
    .set(bearer(token))
    .send({ addressText: 'Chilonzor 9', ...body });
}

let codeSeq = 0;
/** Ketma-ket noyob kod (alifbo 8.4.1). */
export function seqCode(n: number): string {
  let s = '';
  for (let i = 0; i < 5; i++) {
    s = DELIVERY_CODE_ALPHABET[n % DELIVERY_CODE_ALPHABET.length] + s;
    n = Math.floor(n / DELIVERY_CODE_ALPHABET.length);
  }
  return s;
}
/** To'g'ridan-to'g'ri yozuv (agregat va tezlik testlari uchun; buyurtmaga FK yo'q). */
export async function rawDelivery(d: {
  courierId: string;
  createdById: string;
  status?: 'ON_ROUTE' | 'DELIVERED' | 'RETURNED' | 'CANCELLED';
  segment?: Segment;
  zonePriceUzs?: string;
  cashToCollectUzs?: string;
  cashCollectedUzs?: string | null;
  feeUzs?: string | null;
  closedAt?: Date | null;
  createdAt?: Date;
  clientId?: string;
}) {
  codeSeq += 1;
  const zoneId =
    (await prisma.deliveryZone.findFirst({ select: { id: true } }))?.id ??
    (await zone('Z', '20000')).id;
  const status = d.status ?? 'ON_ROUTE';
  const closed = status === 'DELIVERED' || status === 'RETURNED';
  return prisma.delivery.create({
    data: {
      code: seqCode(codeSeq),
      orderId: randomUUID(),
      orderLabel: `#${codeSeq}`,
      clientId: d.clientId ?? randomUUID(),
      segment: d.segment ?? 'RETAIL',
      courierId: d.courierId,
      zoneId,
      zoneName: 'Z',
      zonePriceUzs: d.zonePriceUzs ?? '20000',
      phone: '+998901234567',
      addressText: 'Manzil',
      itemsSnapshot: [],
      cashToCollectUzs: d.cashToCollectUzs ?? '0',
      status,
      createdById: d.createdById,
      ...(d.createdAt ? { createdAt: d.createdAt } : {}),
      ...(closed
        ? {
            closedAt: d.closedAt ?? new Date(),
            closedVia: 'CRM',
            closedById: d.createdById,
            cashCollectedUzs: d.cashCollectedUzs ?? '0',
            feeUzs: d.feeUzs ?? d.zonePriceUzs ?? '20000',
          }
        : {}),
      ...(status === 'CANCELLED' ? { cancelledAt: new Date(), cancelledById: d.createdById } : {}),
    },
  });
}

/** 5-modul porti o'rniga soxta port: `recordActivity` chaqiruvlari yig'iladi. */
export function fakeStaffPort() {
  const activity: ActivityInput[] = [];
  registerStaffPort({
    getTodayAttendance: (ids) =>
      Promise.resolve(
        new Map(ids.map((id) => [id, { state: 'AT_WORK' as const, firstAt: new Date() }])),
      ),
    recordActivity: (i) => {
      activity.push(i);
      return Promise.resolve();
    },
  });
  return { activity, reset: resetStaffPort };
}

/** 3-modul tashqi xabar adapteri o'rniga soxta: yuborilgan xabarlar yig'iladi. */
export function fakeExternal(connected = true) {
  const sent: Array<{ userId: string; msg: ExternalMessage; dedupeKey?: string | undefined }> = [];
  registerExternalNotifier({
    send: (userId, msg, o) => {
      sent.push({ userId, msg, dedupeKey: o.dedupeKey });
      return Promise.resolve('SENT');
    },
    isConnected: () => Promise.resolve(connected),
  });
  return { sent, reset: () => registerExternalNotifier(null) };
}
