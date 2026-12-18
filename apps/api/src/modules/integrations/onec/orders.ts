import type { Segment } from '@azauto/shared';
import type { ServiceActor } from '../../../lib/actor.js';
import { AppError } from '../../../lib/errors.js';
import { logger } from '../../../lib/logger.js';
import { prisma } from '../../../lib/prisma.js';
import { findClientByPhone } from '../../clients/clients.service.js';
import { orders } from '../../sales/sales.contract.js';

/**
 * 1C buyurtmalari (9.18, «buyurtmalar (yoqiq bo'lsa)»): 4-modul `orders.createExternal`
 * (`source = ONE_C`, `externalKey` bo'yicha idempotent) va 1C'da tasdiqlangan bo'lsa
 * `orders.confirmExternal`. 1C'ga hech narsa yozilmaydi. Tovarlar sinxronidan keyin chaqiriladi
 * (tovar `Product.externalId` bo'yicha topiladi).
 *
 * Javob shakli (CRM belgilaydi, 1C tomoni shunga keltiradi; `Integration.config.endpoints.orders`):
 * `{ items: [{ id, number?, phone, segment?, confirmed?, rate?, comment?,
 *    items: [{ productExternalId, qty, priceUzs, priceUsd? }] }] }`.
 * Mijoz telefon bo'yicha (`findClientByPhone`); topilmagan buyurtma o'tkazib yuboriladi va sanaladi.
 */

const ACTOR: ServiceActor = { type: 'SYSTEM', ruleKey: 'onec.orders' };

export interface OneCOrderRow {
  id: string | number;
  number?: string | number | null;
  phone?: string | null;
  segment?: Segment | null;
  confirmed?: boolean | null;
  rate?: string | number | null;
  comment?: string | null;
  items?: Array<{
    productExternalId: string;
    qty: string | number;
    priceUzs: string | number;
    priceUsd?: string | number | null;
  }>;
}

export const onecOrderKey = (id: string | number) => `onec:${id}`;

async function clientOf(row: OneCOrderRow) {
  if (!row.phone) return null;
  if (row.segment) return findClientByPhone(row.segment, row.phone);
  // Segment berilmasa: avval optom, keyin chakana (qarzlar bilan bir xil tartib).
  return (
    (await findClientByPhone('WHOLESALE', row.phone)) ??
    (await findClientByPhone('RETAIL', row.phone))
  );
}

export async function importOneCOrders(
  rows: OneCOrderRow[],
  add: (key: string, n?: number) => void,
): Promise<void> {
  for (const row of rows) {
    if (row?.id === undefined || row.id === null || row.id === '') {
      add('ordersInvalid');
      continue;
    }
    try {
      const client = await clientOf(row);
      if (!client || client.deletedAt) {
        add('ordersUnmatchedClient');
        continue;
      }
      const lines = row.items ?? [];
      const ids = [...new Set(lines.map((l) => String(l.productExternalId)))];
      const products = await prisma.product.findMany({
        where: { source: 'ONE_C', externalId: { in: ids }, deletedAt: null },
        select: { id: true, externalId: true },
      });
      const byExt = new Map(products.map((p) => [p.externalId!, p.id]));
      if (!lines.length || ids.some((id) => !byExt.has(id))) {
        add('ordersUnmatchedProduct');
        continue;
      }
      const externalKey = onecOrderKey(row.id);
      const prior = await prisma.order.findUnique({
        where: { externalKey },
        select: { id: true, status: true },
      });
      const { orderId } = prior
        ? { orderId: prior.id }
        : await orders.createExternal(
            {
              source: 'ONE_C',
              externalKey,
              externalNumber:
                row.number !== undefined && row.number !== null ? String(row.number) : null,
              clientId: client.id,
              segment: client.segment,
              items: lines.map((l) => ({
                productId: byExt.get(String(l.productExternalId))!,
                qty: String(l.qty),
                unitPriceUzs: String(l.priceUzs),
                unitPriceUsd:
                  l.priceUsd !== undefined && l.priceUsd !== null ? String(l.priceUsd) : null,
              })),
              rate: row.rate !== undefined && row.rate !== null ? String(row.rate) : null,
              isTest: false,
              comment: row.comment ?? null,
            },
            ACTOR,
          );
      add(prior ? 'ordersExisting' : 'ordersCreated');
      if (row.confirmed) {
        const status =
          prior?.status ??
          (await prisma.order.findUnique({ where: { id: orderId }, select: { status: true } }))
            ?.status;
        if (status === 'NEW') {
          // Tasdiqlash xatosi (masalan qoldiq yetmaydi) buyurtmani saqlaydi: keyingi sinxronda yana.
          try {
            await orders.confirmExternal(orderId, ACTOR);
            add('ordersConfirmed');
          } catch (err) {
            add('ordersConfirmFailed');
            if (!(err instanceof AppError)) {
              logger.warn({ err, onecOrderId: row.id }, '1C buyurtmasi tasdiqlanmadi');
            }
          }
        }
      }
    } catch (err) {
      add('ordersFailed');
      if (!(err instanceof AppError))
        logger.warn({ err, onecOrderId: row.id }, '1C buyurtmasi yozilmadi');
    }
  }
}
