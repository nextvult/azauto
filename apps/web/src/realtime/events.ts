// Socket hodisalari: faqat nom va payload turi (S.4.2, F.6.2, A.9).
// Qoidalar (kesh, toast, ovoz) bu yerda emas: ularni feature'lar `registerRealtimeHandlers` bilan beradi.
import type { DealStatus, Segment } from '@azauto/shared';

/** Server har domen payloadiga `segment` qo'shadi (crm.events.ts `publish`); deal hodisalariga `version` ham. */
type WithSegment = { segment?: Segment };

type ClientIds = { clientIds: string[] };

/** Kengaytirilmagan (keyingi modullar) hodisalar: aniq maydonlar o'sha modul feature'ida toraytiriladi. */
type Loose = Record<string, unknown>;

/** Server → mijoz (S.4.2). Kalit = hodisa nomi. */
export type ServerEvents = {
  // 0-modul
  'session.revoked': { reason: string };
  'settings.updated': { keys: string[] };

  // 1-modul: mijozlar
  'client.created': { clientId: string; leadSourceId?: string | null } & WithSegment;
  'client.updated': { clientId: string; fields: string[] } & WithSegment;
  'client.assigned': {
    clientIds: string[];
    from: string | null;
    to: string | null;
    via?: 'MANUAL' | 'ROUND_ROBIN' | 'ACCEPT' | 'FIRST_REPLY';
    reason?: string;
    /** Amalni bajargan xodim (backend `crm.events.ts`); tizim taqsimlasa `null`. */
    actorId?: string | null;
  } & WithSegment;
  'client.segment_moved': {
    clientId: string;
    from: Segment;
    to: Segment;
    ownerId: string | null;
  };
  'client.merged': { primaryId: string; secondaryId: string };
  'client.trashed': ClientIds & WithSegment;
  'client.restored': ClientIds & WithSegment;

  // 1-modul: murojaatlar (deal). `version` — F.6.2.5 (eski hodisani e'tiborsiz qoldirish)
  'deal.created': {
    dealId: string;
    clientId: string;
    status: DealStatus;
    leadSourceId?: string | null;
    version?: number;
  } & WithSegment;
  'deal.stage_changed': {
    dealId: string;
    clientId: string;
    from: string | null;
    to: string;
    at?: string;
    version?: number;
  } & WithSegment;
  'deal.accepted': {
    dealId: string;
    clientId: string;
    userId: string;
    version?: number;
  } & WithSegment;
  'deal.closed': {
    dealId: string;
    clientId: string;
    status: 'WON' | 'LOST' | 'SPAM';
    reasonCode?: string | null;
    version?: number;
  } & WithSegment;
  'deal.reopened': { dealId: string; clientId: string; version?: number } & WithSegment;
  'deal.primary_task_changed': { dealId: string; clientId: string; primaryTask: unknown };
  'form.submitted': { clientId: string; dealId: string | null } & Loose & WithSegment;

  // 2-modul: suhbatlar
  'message.created': { clientId: string; id?: string } & Loose;
  'message.updated': { clientId: string; messageId: string; changes?: Loose };
  'conversation.updated': { clientId: string; previousOwnerId?: string | null } & Loose;
  'conversation.removed': { clientId: string; mergedInto?: string };
  'presence.changed': {
    clientId: string;
    viewers: Array<{ userId: string } & Loose>;
    typers: Array<{ userId: string } & Loose>;
  };

  // 3-modul: vazifalar va bildirishnomalar
  'task.created': TaskPayload;
  'task.updated': TaskPayload;
  'task.completed': TaskPayload;
  'task.cancelled': TaskPayload;
  'task.due': { taskId: string; clientId: string };
  'notification.created': { id: string; type: string } & Loose;
  'notification.updated': { id: string; count: number; lastAt: string };
  'notifications.read': { ids: string[] } | { all: true };
  'badges.changed': { keys: string[] };

  // 4-modul
  'order.created': OrderPayload;
  'order.updated': OrderPayload;
  'order.delivered': OrderPayload;
  'order.cancelled': OrderPayload;
  'order.payment_changed': OrderPayload;
  'invoice.created': Loose;
  'invoice.paid': Loose;
  'invoice.refunded': Loose;
  'receipt.created': Loose;
  'receipt.confirmed': Loose;
  'quote.saved': { quoteId: string; clientId: string };
  'product.changed': { productIds: string[] };
  'stock.changed': { productIds: string[] };
  'exchange_rate.changed': { rate: string; source?: string; effectiveAt?: string };
  'pricelist.ready': { id: string; clientId: string };

  // 5-modul
  'attendance.state': Loose;
  'payroll.changed': Loose;
  'schedule.changed': Loose;
  'dayoff.changed': Loose;
  'attendance.office_learned': Loose;

  // 6-modul
  'automation.rule_changed': Loose;
  'automation.rule_status': Loose;
  'automation.fired': Loose;
  'follow_up_chain.changed': {
    dealId: string;
    clientId: string;
    status?: string;
    step?: number;
    nextStepAt?: string | null;
  };

  // 7-modul
  'monitor.updated': Loose;
  'backup.progress': Loose;
  'backup.finished': Loose;
  'data.job.progress': Loose;
  'data.job.updated': Loose;
  'print.job.updated': Loose;

  // 8-modul
  'delivery.created': Loose;
  'delivery.delivered': Loose;
  'delivery.returned': Loose;
  'delivery.cancelled': Loose;
  'delivery.updated': Loose;
  'courier.cash_received': Loose;
  'courier.cash_handover_deleted': Loose;
  'master_work.created': Loose;
  'master_work.approved': Loose;
  'master_work.deleted': Loose;
  'shop.order_created': Loose;
  'shop.order_status_changed': Loose;
  'shop.order_cancelled': Loose;

  // 9-modul
  'integration.status': Loose;
  'telephony.ringing': Loose;
  'telephony.ring_ended': Loose;
  'telephony.dial_status': Loose;
  'transcript.completed': Loose;
  'coach.call_evaluated': Loose;
  'telegram.staff_linked': { userId: string };
  'telegram.staff_unlinked': { userId: string };
};

type TaskPayload = {
  taskId: string;
  clientId: string;
  dealId?: string | null;
  ownerId?: string;
  status?: string;
  dueAt?: string;
};

type OrderPayload = { orderId: string } & Loose;

export type ServerEventName = keyof ServerEvents;

/** Hodisa nomlari ro'yxati (ish vaqtida kerak bo'lganda; tur bilan sinxron saqlanadi). */
export const SERVER_EVENT_NAMES = [
  'session.revoked',
  'settings.updated',
  'client.created',
  'client.updated',
  'client.assigned',
  'client.segment_moved',
  'client.merged',
  'client.trashed',
  'client.restored',
  'deal.created',
  'deal.stage_changed',
  'deal.accepted',
  'deal.closed',
  'deal.reopened',
  'deal.primary_task_changed',
  'form.submitted',
  'message.created',
  'message.updated',
  'conversation.updated',
  'conversation.removed',
  'presence.changed',
  'task.created',
  'task.updated',
  'task.completed',
  'task.cancelled',
  'task.due',
  'notification.created',
  'notification.updated',
  'notifications.read',
  'badges.changed',
  'order.created',
  'order.updated',
  'order.delivered',
  'order.cancelled',
  'order.payment_changed',
  'invoice.created',
  'invoice.paid',
  'invoice.refunded',
  'receipt.created',
  'receipt.confirmed',
  'quote.saved',
  'product.changed',
  'stock.changed',
  'exchange_rate.changed',
  'pricelist.ready',
  'attendance.state',
  'payroll.changed',
  'schedule.changed',
  'dayoff.changed',
  'attendance.office_learned',
  'automation.rule_changed',
  'automation.rule_status',
  'automation.fired',
  'follow_up_chain.changed',
  'monitor.updated',
  'backup.progress',
  'backup.finished',
  'data.job.progress',
  'data.job.updated',
  'print.job.updated',
  'delivery.created',
  'delivery.delivered',
  'delivery.returned',
  'delivery.cancelled',
  'delivery.updated',
  'courier.cash_received',
  'courier.cash_handover_deleted',
  'master_work.created',
  'master_work.approved',
  'master_work.deleted',
  'shop.order_created',
  'shop.order_status_changed',
  'shop.order_cancelled',
  'integration.status',
  'telephony.ringing',
  'telephony.ring_ended',
  'telephony.dial_status',
  'transcript.completed',
  'coach.call_evaluated',
  'telegram.staff_linked',
  'telegram.staff_unlinked',
] as const satisfies readonly ServerEventName[];

/** `segment.set` javobi (backend: `socket.ts` ack). */
export type SegmentSetAck = { ok: true; segment: Segment } | { ok: false; error: { code: string } };

/** Mijoz → server (S.2.13, A.9). */
export type ClientEvents = {
  'segment.set': { segment: Segment };
  'conversation.join': { clientId: string };
  'conversation.leave': { clientId: string };
  'presence.ping': { clientId: string };
  'presence.typing': { clientId: string; typing: boolean };
};

/** socket.io-client turlari uchun (`Socket<ListenEvents, EmitEvents>`). */
export type ListenEvents = { [E in ServerEventName]: (payload: ServerEvents[E]) => void };
export type EmitEvents = {
  [E in keyof ClientEvents]: E extends 'segment.set'
    ? (payload: ClientEvents[E], ack?: (r: SegmentSetAck) => void) => void
    : (payload: ClientEvents[E]) => void;
};
