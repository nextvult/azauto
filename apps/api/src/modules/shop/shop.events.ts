import type { Segment } from '@azauto/shared';
import { domainEvents, type DomainEventName, type DomainEvents } from '../../lib/domainEvents.js';
import { rooms } from '../../lib/socket.js';
import type { Tx } from '../../lib/prisma.js';
import { socketTo } from '../sales/sales.events.js';

/** 8-modul domen hodisalari (8.4, S.4.1). Socket: segment xonasi va `admins` (A.9). */
declare module '../../lib/domainEvents.js' {
  interface DomainEvents {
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
