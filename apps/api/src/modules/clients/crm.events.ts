import type {
  ActorType,
  DealStatus,
  LeadSourceType,
  PhoneSource,
  Segment,
  StageRole,
} from '@azauto/shared';
import type { ActorRef, ServiceActor } from '../../lib/actor.js';
import { domainEvents, type DomainEventName, type DomainEvents } from '../../lib/domainEvents.js';
import { afterCommit, type Prisma, type Tx } from '../../lib/prisma.js';
import { emitTo, rooms } from '../../lib/socket.js';

/**
 * 1-modul domen hodisalari (S.4.1) va socket qoidasi (S.4.2, A.9).
 * Vaqtlar ISO satr: async tinglovchilar payloadni JSON orqali oladi.
 */
export type AssignVia = 'MANUAL' | 'ROUND_ROBIN' | 'ACCEPT' | 'FIRST_REPLY';

declare module '../../lib/domainEvents.js' {
  interface DomainEvents {
    'client.created': {
      clientId: string;
      segment: Segment;
      leadSourceId?: string | null;
      bulk?: boolean;
    };
    'client.updated': { clientId: string; fields: string[] };
    'client.assigned': {
      clientIds: string[];
      from: string | null;
      to: string | null;
      reason?: string;
      via: AssignVia;
      /** Amalni bajargan xodim (S.2.2 konvertidagi `actor`): 3-modul `to ≠ actor` tekshiruvi. */
      actorId?: string | null;
    };
    'client.segment_moved': {
      clientId: string;
      from: Segment;
      to: Segment;
      ownerId: string | null;
    };
    'client.merged': { primaryId: string; secondaryId: string };
    'client.trashed': { clientIds: string[] };
    'client.restored': { clientIds: string[] };
    'client.vehicle_added': { clientId: string; vehicleId: string; model: string };
    'client.phone_added': { clientId: string; e164: string; source: PhoneSource };
    'deal.created': {
      dealId: string;
      clientId: string;
      segment: Segment;
      status: DealStatus;
      leadSourceId?: string | null;
    };
    'deal.stage_changed': {
      dealId: string;
      clientId: string;
      segment: Segment;
      from: string | null;
      to: string;
      toRole: StageRole | null;
      actorType: ActorType;
      at: string;
    };
    'deal.accepted': { dealId: string; clientId: string; userId: string };
    'deal.closed': {
      dealId: string;
      clientId: string;
      status: 'WON' | 'LOST' | 'SPAM';
      reasonCode?: string | null;
    };
    'deal.won': {
      dealId: string;
      clientId: string;
      amount?: string | null;
      manual: boolean;
      orderId?: string | null;
      closedAt: string;
    };
    'deal.reopened': { dealId: string; clientId: string };
    'form.submitted': {
      submissionId: string;
      leadSourceId: string;
      leadSourceName: string;
      leadSourceType: LeadSourceType;
      kind: 'FORM' | 'LEAD_ADS';
      clientId: string;
      dealId: string | null;
      submittedAt: string;
      fields: Array<{ label: string; value: string }>;
    };
    'complaint.created': {
      complaintId: string;
      clientId: string;
      orderId?: string | null;
      text: string;
      createdById: string | null;
    };
    'product_request.created': {
      productRequestId: string;
      clientId: string;
      dealId?: string | null;
      text: string;
      createdById: string | null;
    };
  }
}

/** Yozuv kimga ko'rinadi (1.5): mas'uli bor — o'ziga va adminlarga; mas'ulsiz — segmentga. */
export interface Visibility {
  segment: Segment;
  ownerId: string | null;
}

export function roomsFor(v: Visibility): string[] {
  return v.ownerId
    ? [rooms.user(v.ownerId), rooms.admins]
    : [rooms.segment(v.segment), rooms.admins];
}

/** Socket hodisasi commit'dan keyin (S.1.5). */
export function socketOut(tx: Tx | undefined, to: string[], event: string, payload: unknown) {
  const send = () => emitTo(to, event, payload);
  if (tx) afterCommit(tx, send);
  else send();
}

/**
 * Domen hodisasi + (kerak bo'lsa) socket. Socket payloadi — domen payloadi + `segment`
 * va qo'shimcha maydonlar (masalan `version`).
 */
export async function publish<E extends DomainEventName>(
  tx: Tx,
  event: E,
  payload: DomainEvents[E],
  socket?: { to: Visibility | string[]; extra?: Record<string, unknown> },
): Promise<void> {
  await domainEvents.emit(event, payload, { tx });
  if (!socket) return;
  const to = Array.isArray(socket.to) ? socket.to : roomsFor(socket.to);
  const segment = Array.isArray(socket.to) ? undefined : socket.to.segment;
  socketOut(tx, to, event, { ...payload, ...(segment ? { segment } : {}), ...socket.extra });
}

// --- Mijoz tarixi (ClientEvent, 1.14.6) ---

export interface ClientEventInput {
  clientId: string;
  dealId?: string | null;
  actor: ActorRef | ServiceActor;
  type: string;
  data?: Record<string, unknown>;
}

export function toActorRef(a: ActorRef | ServiceActor): ActorRef {
  if ('type' in a) return a.userId ? { type: a.type, userId: a.userId } : { type: a.type };
  return { type: 'USER', userId: a.userId };
}

/** `recordClientEvent` (S.3.2): biznes tarixi yozuvi. Asosiy amal tranzaksiyasida chaqiriladi. */
export async function writeClientEvent(tx: Tx, input: ClientEventInput): Promise<void> {
  const ref = toActorRef(input.actor);
  await tx.clientEvent.create({
    data: {
      clientId: input.clientId,
      dealId: input.dealId ?? null,
      actorType: ref.type,
      actorId: ref.userId ?? null,
      type: input.type,
      data: (input.data ?? {}) as Prisma.InputJsonValue,
    },
  });
}
