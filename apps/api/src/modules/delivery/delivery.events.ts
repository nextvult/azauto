import type { Segment } from '@azauto/shared';
import { domainEvents, type DomainEventName, type DomainEvents } from '../../lib/domainEvents.js';
import { rooms } from '../../lib/socket.js';
import type { Tx } from '../../lib/prisma.js';
import { socketTo } from '../sales/sales.events.js';

/**
 * 8-modul domen hodisalari (8.11, S.4.1). Pul — satr, vaqt — ISO satr. Socket: segment xonasi va
 * `admins` (A.9); kuryer naqdi va usta ishlari faqat `admins`ga.
 */
declare module '../../lib/domainEvents.js' {
  interface DomainEvents {
    'delivery.created': {
      deliveryId: string;
      orderId: string;
      clientId: string;
      courierId: string;
      createdById: string;
      notifyClient: boolean;
    };
    'delivery.delivered': {
      deliveryId: string;
      orderId: string;
      clientId: string;
      courierId: string;
      createdById: string;
      cashToCollectUzs: string;
      cashCollectedUzs: string;
      shortfallUzs: string;
      feeUzs: string;
      notifyClient: boolean;
    };
    'delivery.returned': {
      deliveryId: string;
      orderId: string;
      clientId: string;
      courierId: string;
      createdById: string;
      reasonCode: string | null;
      reasonText: string | null;
      feeUzs: string;
    };
    'delivery.cancelled': {
      deliveryId: string;
      orderId: string;
      courierId: string;
      cancelledById: string | null;
    };
    'delivery.updated': { deliveryId: string; fields: string[] };
    'courier.cash_received': {
      courierId: string;
      handoverId: string;
      amountUzs?: string;
      cashOnHandUzs: string;
    };
    'courier.cash_handover_deleted': {
      courierId: string;
      handoverId: string;
      amountUzs?: string;
      cashOnHandUzs: string;
    };
    'payroll.work_changed': { userId: string; month: string };
    'master_work.created': { workId: string; masterId: string; status: string; amountUzs: string };
    'master_work.approved': { workId: string; masterId: string; status: string; amountUzs: string };
    'master_work.deleted': { workId: string; masterId: string; status: string; amountUzs: string };
    'catalog.card_created': { cardId: string };
    'catalog.card_updated': { cardId: string };
    'catalog.card_deleted': { cardId: string };
    'catalog.oe_link_created': { linkId: string; oeNorm: string };
    'catalog.oe_link_deleted': { linkId: string; oeNorm: string };
    'catalog.import_finished': { jobId: string; status: string; created: number; updated: number };
    'shop.order_created': {
      shopOrderId: string;
      orderId: string;
      clientId: string;
      segment: Segment;
      isTest: boolean;
    };
    'shop.order_status_changed': { shopOrderId: string; from: string; to: string };
    'shop.order_cancelled': { shopOrderId: string; by: 'CUSTOMER' | 'STAFF' };
  }
}

export const segmentRooms = (segment: Segment) => [rooms.admins, rooms.segment(segment)];
export const ALL_ROOMS = [rooms.admins, rooms.segment('RETAIL'), rooms.segment('WHOLESALE')];

/** Domen hodisasi (tx bilan — commit'dan keyin) va socket (shu payload bilan). */
export async function publish8<E extends DomainEventName>(
  tx: Tx | undefined,
  event: E,
  payload: DomainEvents[E],
  socket?: string[],
): Promise<void> {
  await domainEvents.emit(event, payload, tx ? { tx } : {});
  if (socket?.length) socketTo(tx, socket, event, payload);
}
