import type { TaskCloseReason, TaskOrigin, TaskStatus, TaskType, Segment } from '@azauto/shared';
import type { DomainEventName, DomainEvents } from '../../lib/domainEvents.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { afterCommit, type Tx } from '../../lib/prisma.js';
import { emitTo, rooms } from '../../lib/socket.js';

/**
 * 3-modul domen hodisalari (3.22.1, S.4.1) va socket qoidalari (3.22.2).
 * `task.completed` turi 2-modulda e'lon qilingan (u tinglaydi) — shu yerda takrorlanmaydi.
 * 9-modul hodisalari (`call.completed`, `call.missed`) 3-modul tinglagani uchun shu yerda e'lon
 * qilinadi; 9-modul o'z faylida xuddi shu tur bilan e'lon qiladi (interfeys birlashadi).
 */
declare module '../../lib/domainEvents.js' {
  interface DomainEvents {
    'task.created': {
      taskId: string;
      clientId: string;
      dealId: string | null;
      ownerId: string;
      type: TaskType;
      origin: TaskOrigin;
      autoKind: string | null;
      dueAt: string;
    };
    'task.updated': {
      taskId: string;
      clientId: string;
      changes: { dueAt?: string; ownerId?: string; type?: TaskType; origin?: TaskOrigin };
      byUser: boolean;
    };
    'task.cancelled': {
      taskId: string;
      clientId: string;
      dealId: string | null;
      closeReason: TaskCloseReason | null;
    };
    'task.due': {
      taskId: string;
      clientId: string;
      ownerId: string;
      autoKind: string | null;
      dueAt: string;
      createdAt: string;
      meta: Record<string, unknown>;
    };
    'call.completed': {
      callId: string;
      clientId: string;
      segment: Segment;
      userId: string | null;
      direction: string;
      result: string;
      talkSec: number;
      startedAt: string;
      answeredAt?: string | null;
      endedAt: string;
      isNewClient?: boolean;
      isWholesaleLine?: boolean;
      isHidden?: boolean;
      affectsDeal?: boolean;
    };
    'call.missed': {
      callId: string;
      clientId: string;
      segment: Segment;
      phone: string | null;
      line: string | null;
      at: string;
    };
  }
}

export interface TaskSocketRow {
  id: string;
  clientId: string;
  dealId: string | null;
  ownerId: string;
  status: TaskStatus;
  dueAt: Date;
}

/** `user:{ownerId}` (egasi o'zgarsa eskisiga ham) va `admins` (3.22.2). */
export function taskRooms(ownerId: string, prevOwnerId?: string | null): string[] {
  const out = [rooms.user(ownerId), rooms.admins];
  if (prevOwnerId && prevOwnerId !== ownerId) out.push(rooms.user(prevOwnerId));
  return out;
}

/** Commit'dan keyin (tx yo'q bo'lsa darhol). */
export function later(tx: Tx | undefined, fn: () => unknown): void {
  if (tx) afterCommit(tx, fn);
  else void Promise.resolve().then(fn);
}

type TaskSocketEvent = 'task.created' | 'task.updated' | 'task.completed' | 'task.cancelled';

/**
 * Socket hodisasi va (muddati o'tganlar soni o'zgargan bo'lsa) `badges.changed { keys: ['tasks'] }`.
 * `prev` — o'zgarishdan oldingi holat (egasi va muddati).
 */
export function emitTaskSocket(
  tx: Tx | undefined,
  event: TaskSocketEvent,
  t: TaskSocketRow,
  prev?: { ownerId: string; dueAt: Date; status: TaskStatus },
): void {
  const to = taskRooms(t.ownerId, prev?.ownerId);
  const payload = {
    taskId: t.id,
    clientId: t.clientId,
    dealId: t.dealId,
    ownerId: t.ownerId,
    status: t.status,
    dueAt: t.dueAt.toISOString(),
  };
  later(tx, () => {
    emitTo(to, event, payload);
    const now = Date.now();
    const overdueNow = t.status === 'OPEN' && t.dueAt.getTime() < now;
    const overdueBefore = !!prev && prev.status === 'OPEN' && prev.dueAt.getTime() < now;
    if (overdueNow || overdueBefore) emitTo(to, 'badges.changed', { keys: ['tasks'] });
  });
}

export async function emitDomain<E extends DomainEventName>(
  tx: Tx | undefined,
  event: E,
  payload: DomainEvents[E],
): Promise<void> {
  await domainEvents.emit(event, payload, tx ? { tx } : {});
}
