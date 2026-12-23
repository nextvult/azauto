import type { OrderKind, Segment, WholesaleStage } from '@azauto/shared';
import { domainEvents, type DomainEventName, type DomainEvents } from '../../lib/domainEvents.js';
import { afterCommit, type Tx } from '../../lib/prisma.js';
import { emitTo, rooms } from '../../lib/socket.js';

/**
 * 4-modul domen hodisalari (4.18, S.4.1) va socket qoidasi (S.4.2): buyurtma hodisalari `admins`,
 * `segment:WHOLESALE` (optom buyurtma) va `user:{sellerId}` xonalariga. Operator boshqa operator
 * buyurtmasi hodisasini olmaydi (4.3). Pul — satr, vaqt — ISO satr.
 */
declare module '../../lib/domainEvents.js' {
  interface DomainEvents {
    'order.created': {
      orderId: string;
      clientId: string;
      segment: Segment;
      kind: OrderKind;
      sellerId: string | null;
      totalUzs: string;
      isTest: boolean;
    };
    'order.updated': { orderId: string; fields: string[] };
    'order.delivered': {
      orderId: string;
      clientId: string;
      segment: Segment;
      kind: OrderKind;
      sellerId: string | null;
      totalUzs: string;
      acceptedUzs: string;
      createdAt: string;
      deliveredAt: string;
      isTest: boolean;
    };
    'order.cancelled': {
      orderId: string;
      clientId: string;
      segment: Segment;
      reason: string;
      isTest: boolean;
    };
    'order.payment_changed': { orderId: string; acceptedUzs: string; paidUzs: string };
    'order.wholesale_stage_changed': {
      orderId: string;
      from: WholesaleStage | null;
      to: WholesaleStage;
    };
    'invoice.created': {
      invoiceId: string;
      groupId: string;
      orderId: string;
      provider: string;
      amountUzs: string;
    };
    // `invoice.paid`, `invoice.refunded`, `receipt.confirmed` turlari 2-modulda e'lon qilingan
    // (conv.events.ts, S.4.1) — bu yerda qayta yozilmaydi.
    'receipt.created': {
      receiptId: string;
      clientId: string;
      matchStatus: string;
      orderId?: string | null;
    };
    'receipt.updated': { receiptId: string; clientId: string };
    'quote.saved': { quoteId: string; clientId: string };
    'product.changed': { productIds: string[] };
    'stock.changed': { productIds: string[] };
    'exchange_rate.changed': { rate: string; source: string; effectiveAt: string | null };
  }
}

/** Buyurtma ko'rinadigan xonalar (4.18). */
export function orderRooms(o: { segment: Segment; sellerId: string | null }): string[] {
  const out: string[] = [rooms.admins];
  if (o.segment === 'WHOLESALE') out.push(rooms.segment('WHOLESALE'));
  if (o.sellerId) out.push(rooms.user(o.sellerId));
  return out;
}

/** Commit'dan keyin (tx yo'q bo'lsa darhol). */
export function later(tx: Tx | undefined, fn: () => unknown): void {
  if (tx) afterCommit(tx, fn);
  else void Promise.resolve().then(fn);
}

export function socketTo(tx: Tx | undefined, to: string[], event: string, payload: unknown): void {
  later(tx, () => emitTo(to, event, payload));
}

/** Domen hodisasi (tx bilan — commit'dan keyin) va socket (shu payload bilan). */
export async function publishSales<E extends DomainEventName>(
  tx: Tx | undefined,
  event: E,
  payload: DomainEvents[E],
  socket?: string[],
): Promise<void> {
  await domainEvents.emit(event, payload, tx ? { tx } : {});
  if (socket?.length) socketTo(tx, socket, event, payload);
}

/** Katalog hodisalari (`product.changed`, `stock.changed`, `exchange_rate.changed`) hammaga. */
export const CATALOG_ROOMS = [rooms.admins, rooms.segment('RETAIL'), rooms.segment('WHOLESALE')];
