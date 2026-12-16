import type { AttendanceKind, AttendanceMethod, DayOffSource } from '@azauto/shared';
import { domainEvents, type DomainEventName, type DomainEvents } from '../../lib/domainEvents.js';
import { logger } from '../../lib/logger.js';
import { afterCommit, type Tx } from '../../lib/prisma.js';
import { emitTo, rooms } from '../../lib/socket.js';

/**
 * 5-modul domen hodisalari (5.19.1, S.4.1) va socket qoidalari (S.4.2): davomat va oylik
 * hodisalari faqat `user:{userId}` va `admins` xonalariga (5.16), jadval va dam olish kunlari
 * segment xonalariga (oklad yuborilmaydi).
 */
declare module '../../lib/domainEvents.js' {
  interface DomainEvents {
    'schedule.changed': { userId: string; validFrom: string };
    'dayoff.changed': {
      userId: string;
      date: string;
      action: 'SET' | 'CANCEL';
      source: DayOffSource;
    };
    'attendance.marked': {
      userId: string;
      markId: string;
      kind: AttendanceKind;
      method: AttendanceMethod;
      at: string;
    };
    'attendance.mark_deleted': { userId: string; markId: string };
    'attendance.office_learned': { date: string; ip: string; reason: string };
    'payroll.input_changed': { userId: string; month: string; kind: 'FINE' | 'ADJUSTMENT' };
    'payroll.closed': { userId: string; month: string; version: number; closureId: string };
    'payroll.closure_deleted': { closureId: string; userId: string; month: string };
    /** 8-modul chiqaradi (S.4.1): usta ishi yoki kuryer yetkazishi o'zgardi. */
    'payroll.work_changed': { userId: string; month: string };
  }
}

/** Commit'dan keyin (tx yo'q bo'lsa darhol). */
export function later(tx: Tx | undefined, fn: () => unknown): void {
  if (tx) afterCommit(tx, fn);
  else
    void Promise.resolve()
      .then(fn)
      .catch((err: unknown) => logger.error({ err }, '5-modul: commit keyingi amal xato berdi'));
}

export async function publish<E extends DomainEventName>(
  tx: Tx | undefined,
  event: E,
  payload: DomainEvents[E],
): Promise<void> {
  await domainEvents.emit(event, payload, tx ? { tx } : {});
}

/** Shaxsiy ma'lumot (davomat, oylik): faqat egasi va adminlar (5.16). */
export const personalRooms = (userId: string) => [rooms.user(userId), rooms.admins];

/** Jadval va dam olish kunlari: hamma ko'radi (`schedule.read`), oklad yuborilmaydi. */
export const scheduleRooms = [rooms.admins, rooms.segment('RETAIL'), rooms.segment('WHOLESALE')];

export function socketLater(tx: Tx | undefined, to: string[], event: string, payload: unknown) {
  later(tx, () => emitTo(to, event, payload));
}
