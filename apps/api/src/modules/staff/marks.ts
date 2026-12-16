import type { AttendanceKind, AttendanceMethod, DeviceType } from '@azauto/shared';
import { advisoryLock, prisma, type Db, type Tx } from '../../lib/prisma.js';
import { emitTo } from '../../lib/socket.js';
import { dbDate } from './common.js';
import { bumpUser } from './payroll.cache.js';
import { later, personalRooms, publish } from './staff.events.js';

/**
 * Davomat belgilari (`AttendanceMark`, 5.8). Bir xodimning bir kunidagi belgilar bilan ishlovchi
 * har amal avval `att:{userId}:{date}` qulfini oladi: avtomatik «keldi», qo'lda «keldim/ketdim»,
 * admin belgisi va avtomatik «ketdi» bir-biri bilan poyga qilmaydi.
 */

export const AUTO_IN_METHODS: AttendanceMethod[] = [
  'AUTO_NETWORK',
  'AUTO_LEARNED',
  'AUTO_GPS',
  'AUTO_ANY',
];
export const MANUAL_METHODS: AttendanceMethod[] = [
  'MANUAL_NETWORK',
  'MANUAL_GPS',
  'BOT_GPS',
  'ADMIN',
];

export async function lockDay(tx: Tx, userId: string, date: string): Promise<void> {
  await advisoryLock(tx, `att:${userId}:${date}`);
}

export interface OpenState {
  open: boolean;
  since: Date | null;
  lastOutAt: Date | null;
  left: boolean;
}

/** 5.8.4: ochiq «keldi» = bugungi o'chirilmagan belgilardan oxirgisi `IN`. */
export async function openState(db: Db, userId: string, date: string): Promise<OpenState> {
  const marks = await db.attendanceMark.findMany({
    where: { userId, date: dbDate(date), deletedAt: null },
    orderBy: [{ at: 'desc' }, { id: 'desc' }],
    select: { kind: true, at: true },
  });
  const last = marks[0];
  const lastOut = marks.find((m) => m.kind === 'OUT');
  return {
    open: last?.kind === 'IN',
    since: last?.kind === 'IN' ? last.at : null,
    lastOutAt: lastOut?.at ?? null,
    left: last?.kind === 'OUT',
  };
}

export interface MarkInput {
  userId: string;
  date: string;
  at: Date;
  kind: AttendanceKind;
  method: AttendanceMethod;
  deviceType?: DeviceType | null;
  ip?: string | null;
  lat?: number | null;
  lng?: number | null;
  accuracyM?: number | null;
  distanceM?: number | null;
  locationId?: string | null;
  locationName?: string | null;
  comment?: string | null;
  createdById?: string | null;
}

/** Belgi yozish + `attendance.marked` hodisasi + socket `attendance.state` (commit'dan keyin). */
export async function createMark(tx: Tx, m: MarkInput) {
  const row = await tx.attendanceMark.create({
    data: {
      userId: m.userId,
      date: dbDate(m.date),
      at: m.at,
      kind: m.kind,
      method: m.method,
      deviceType: m.deviceType ?? null,
      ip: m.ip ?? null,
      lat: m.lat ?? null,
      lng: m.lng ?? null,
      accuracyM: m.accuracyM === undefined || m.accuracyM === null ? null : Math.round(m.accuracyM),
      distanceM: m.distanceM ?? null,
      locationId: m.locationId ?? null,
      locationName: m.locationName ?? null,
      comment: m.comment ?? null,
      createdById: m.createdById ?? null,
    },
  });
  await publish(tx, 'attendance.marked', {
    userId: m.userId,
    markId: row.id,
    kind: m.kind,
    method: m.method,
    at: m.at.toISOString(),
  });
  await afterMarksChanged(tx, m.userId, m.date);
  return row;
}

/** Holat o'zgargach: socket `attendance.state` va oylik keshi (commit'dan keyin). */
export async function afterMarksChanged(tx: Tx | undefined, userId: string, date: string) {
  const db = tx ?? prisma;
  const state = await openState(db, userId, date);
  later(tx, async () => {
    emitTo(personalRooms(userId), 'attendance.state', {
      userId,
      open: state.open,
      ...(state.since ? { since: state.since.toISOString() } : {}),
    });
    await bumpUser(userId, date.slice(0, 7));
  });
}

export const markView = (m: {
  id: string;
  userId: string;
  date: Date;
  at: Date;
  kind: AttendanceKind;
  method: AttendanceMethod;
  deviceType: DeviceType | null;
  ip: string | null;
  lat: { toString(): string } | null;
  lng: { toString(): string } | null;
  accuracyM: number | null;
  distanceM: number | null;
  locationId: string | null;
  locationName: string | null;
  comment: string | null;
  createdById: string | null;
  createdAt: Date;
  deletedAt: Date | null;
  deletedById: string | null;
}) => ({
  id: m.id,
  userId: m.userId,
  date: m.date.toISOString().slice(0, 10),
  at: m.at,
  kind: m.kind,
  method: m.method,
  deviceType: m.deviceType,
  ip: m.ip,
  lat: m.lat === null ? null : Number(m.lat.toString()),
  lng: m.lng === null ? null : Number(m.lng.toString()),
  accuracyM: m.accuracyM,
  distanceM: m.distanceM,
  locationId: m.locationId,
  locationName: m.locationName,
  comment: m.comment,
  createdById: m.createdById,
  createdAt: m.createdAt,
  deletedAt: m.deletedAt,
  deletedById: m.deletedById,
});
