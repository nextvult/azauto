import {
  isTrackedRole,
  type ActivityKind,
  type AttendanceMethod,
  type DeviceType,
  type ZoneReason,
} from '@azauto/shared';
import type { RequestHandler } from 'express';
import { logger } from '../../lib/logger.js';
import { prisma, transaction } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { emitTo, rooms } from '../../lib/socket.js';
import type { ActivityInput } from '../../lib/staff.js';
import { getCompanyTimezone, getSetting } from '../settings/settings.service.js';
import { clock, dayStart, DAY_MINUTES, hhmmMinutes, localMinute, MINUTE_MS } from './common.js';
import {
  AUTO_IN_METHODS,
  afterMarksChanged,
  createMark,
  lockDay,
  MANUAL_METHODS,
} from './marks.js';
import { scheduleCache } from './schedule.cache.js';
import { publish } from './staff.events.js';
import { inConfiguredNetwork, normalizeIp, zoneConfig, type ZoneConfig } from './zone.js';

/**
 * Faollik (5.7): API har so'rovda Redis bitmap'ga arzon yozadi (bazaga murojaat yo'q), worker har
 * 60 soniyada `ActivityBucket`ga o'tkazadi, zona tasnifi, ofis tarmog'ini o'rganish (5.8.2) va
 * avtomatik «keldi» (5.8.1) shu yerda.
 */

export const DIRTY_SET = 'act:dirty';
const KEY_TTL_SEC = 3 * 86_400;
const LRU_MAX = 10_000;
const FLUSH_BATCH = 500;

export const activityKey = (date: string, userId: string, kind: ActivityKind, sourceKey: string) =>
  `act:${date}:${userId}:${kind}:${sourceKey}`;

export function parseActivityKey(key: string) {
  const [, date, userId, kind, ...rest] = key.split(':');
  return { date: date!, userId: userId!, kind: kind as ActivityKind, sourceKey: rest.join(':') };
}

/** Bir daqiqada bir xodimdan bir manbaga ko'pi bilan 1 marta Redis'ga yoziladi (5.7.3). */
const lru = new Map<string, 1>();
export function resetActivityLru(): void {
  lru.clear();
}

export interface RawActivity {
  userId: string;
  at: Date;
  kind: ActivityKind;
  sourceKey: string;
  deviceType?: DeviceType | null;
  inZone?: boolean;
}

/** Redis bitmap'ga yozish. Xato so'rovni buzmaydi: faqat log (5.7.3). */
export async function writeActivity(a: RawActivity, tz?: string): Promise<void> {
  let lk: string | null = null;
  try {
    const zone = tz ?? (await getCompanyTimezone());
    const { date, minute } = localMinute(a.at, zone);
    lk = `${a.userId}|${a.kind}|${a.sourceKey}|${date}|${minute}|${a.inZone ? 1 : 0}`;
    if (lru.has(lk)) return;
    lru.set(lk, 1);
    if (lru.size > LRU_MAX) lru.delete(lru.keys().next().value!);
    const key = activityKey(date, a.userId, a.kind, a.sourceKey);
    const meta = `actmeta:${key}`;
    const p = redis.pipeline().setbit(key, minute, 1).expire(key, KEY_TTL_SEC).sadd(DIRTY_SET, key);
    if (a.deviceType) p.hsetnx(meta, 'deviceType', a.deviceType);
    if (a.deviceType === 'WEB') p.hset(meta, 'web', '1');
    if (a.inZone) p.hset(meta, 'inZone', '1');
    if (a.deviceType || a.inZone) p.expire(meta, KEY_TTL_SEC);
    const res = await p.exec();
    const failed = res?.find(([e]) => e);
    if (failed) throw failed[0] instanceof Error ? failed[0] : new Error('redis pipeline xato');
  } catch (err) {
    if (lk) lru.delete(lk);
    logger.error({ err, userId: a.userId, kind: a.kind }, 'faollik yozilmadi');
  }
}

// --- So'rov faolligi (5.7.2) ---

const EXCLUDED_PATHS = ['/api/v1/auth/refresh', '/api/v1/attendance/ping', '/api/v1/health'];
const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function isUserAction(method: string, header: string | undefined, path: string): boolean {
  if (EXCLUDED_PATHS.some((p) => path === p || path.startsWith(`${p}/`))) return false;
  if (header === '1') return true;
  if (header === '0') return false;
  return MUTATING.has(method.toUpperCase());
}

/**
 * `trackActivity` (5.7.3): autentifikatsiyalangan va kuzatiladigan roldagi xodim harakati.
 * Bazaga murojaat yo'q; Redis yozuvi javob ketgandan keyin bajariladi va so'rovni kutdirmaydi.
 */
export const trackActivity: RequestHandler = (req, res, next) => {
  const at = new Date();
  res.once('finish', () => {
    const actor = req.ctx;
    if (!actor || !isTrackedRole(actor.role)) return;
    const path = (req.originalUrl || req.url).split('?')[0]!;
    if (!isUserAction(req.method, req.get('x-user-action'), path)) return;
    const ip = normalizeIp(actor.ip) ?? 'unknown';
    void writeActivity({
      userId: actor.userId,
      at,
      kind: 'REQUEST',
      sourceKey: ip,
      deviceType: actor.deviceType,
    });
  });
  next();
};

/**
 * `recordActivity` (5.7.6, S.3.6): tashqi faollik (xabar, qo'ng'iroq, 8/9-modul). Kuzatilmaydigan
 * xodim (admin) uchun yozilmaydi.
 */
export async function recordActivity(input: ActivityInput): Promise<void> {
  const snap = await scheduleCache.get();
  const u = snap.users.get(input.userId);
  if (!u || !isTrackedRole(u.role)) return;
  const sourceKey =
    input.kind === 'MESSAGE'
      ? 'msg'
      : input.kind === 'CALL'
        ? 'call'
        : `ext:${input.source ?? 'other'}`;
  await writeActivity(
    {
      userId: input.userId,
      at: input.at,
      kind: input.kind,
      sourceKey,
      ...(input.kind === 'EXTERNAL' && input.inZone ? { inZone: true } : {}),
    },
    snap.tz,
  );
}

/**
 * Qo'ng'iroq (5.7.1, 5.24): boshlanish va tugash orasidagi **har daqiqa** nuqta. Faqat ikki chet
 * nuqta olinsa, 50 daqiqalik suhbat 40 daqiqadan uzun «pauza» bo'lib, ish vaqtiga kirmay qoladi.
 * Bitta pipeline; 24 soatdan uzun oraliq kesiladi.
 */
export async function recordCall(userId: string, startedAt: Date, endedAt: Date): Promise<void> {
  try {
    const snap = await scheduleCache.get();
    const u = snap.users.get(userId);
    if (!u || !isTrackedRole(u.role)) return;
    const from = Math.floor(startedAt.getTime() / MINUTE_MS) * MINUTE_MS;
    const to = Math.min(Math.max(endedAt.getTime(), from), from + 86_400_000);
    const p = redis.pipeline();
    for (let t = from; t <= to; t += MINUTE_MS) {
      const { date, minute } = localMinute(new Date(t), snap.tz);
      const key = activityKey(date, userId, 'CALL', 'call');
      p.setbit(key, minute, 1).expire(key, KEY_TTL_SEC).sadd(DIRTY_SET, key);
    }
    const res = await p.exec();
    const failed = res?.find(([e]) => e);
    if (failed) throw failed[0] instanceof Error ? failed[0] : new Error('redis pipeline xato');
  } catch (err) {
    logger.error({ err, userId }, "qo'ng'iroq faolligi yozilmadi");
  }
}

// --- Bazaga o'tkazish (5.7.4) ---

export function bufferToBits(buf: Buffer | null): string {
  let s = '';
  if (buf) for (const byte of buf) s += byte.toString(2).padStart(8, '0');
  return s.slice(0, DAY_MINUTES).padEnd(DAY_MINUTES, '0');
}

/** `HH:mm`–`HH:mm` oynasi niqobi (`[from, to)`). */
export function windowMask(from: string, to: string): string {
  const a = hhmmMinutes(from);
  const b = hhmmMinutes(to);
  let s = '';
  for (let i = 0; i < DAY_MINUTES; i++) s += i >= a && i < b ? '1' : '0';
  return s;
}

export interface FlushResult {
  keys: number;
  learned: Array<{ date: string; ip: string }>;
  autoIn: number;
}

async function flushBatch(keys: string[], touched: Map<string, Set<string>>): Promise<void> {
  const p = redis.pipeline();
  for (const k of keys) {
    p.getBuffer(k);
    p.hgetall(`actmeta:${k}`);
  }
  const res = (await p.exec()) ?? [];
  const cols = {
    u: [] as string[],
    d: [] as string[],
    k: [] as string[],
    s: [] as string[],
    dt: [] as Array<string | null>,
    b: [] as string[],
    z: [] as Array<boolean | null>,
    r: [] as Array<string | null>,
  };
  keys.forEach((key, i) => {
    const buf = res[i * 2]?.[1] as Buffer | null;
    if (!buf) return; // muddati o'tgan
    const meta = (res[i * 2 + 1]?.[1] ?? {}) as Record<string, string>;
    const k = parseActivityKey(key);
    const z = k.kind === 'GPS' ? true : k.kind === 'EXTERNAL' ? meta.inZone === '1' : null;
    cols.u.push(k.userId);
    cols.d.push(k.date);
    cols.k.push(k.kind);
    cols.s.push(k.sourceKey);
    cols.dt.push(meta.web === '1' ? 'WEB' : (meta.deviceType ?? null));
    cols.b.push(bufferToBits(buf));
    cols.z.push(z);
    cols.r.push(k.kind === 'GPS' ? 'GPS' : z ? 'EXTERNAL' : null);
    const set = touched.get(k.date) ?? new Set<string>();
    set.add(k.userId);
    touched.set(k.date, set);
  });
  if (!cols.u.length) return;
  // Redis bitmap va PostgreSQL bit satri bir xil tartibda (0-bit = 00:00). Qotirilgan kun o'zgarmaydi.
  await prisma.$executeRaw`
    INSERT INTO "ActivityBucket" ("userId", date, kind, "sourceKey", "deviceType", minutes, "inZone", "zoneReason", "updatedAt")
    SELECT t.u, t.d, t.k::"ActivityKind", t.s, t.dt::"DeviceType", t.b, t.z, t.r::"ZoneReason", now()
    FROM unnest(${cols.u}::uuid[], ${cols.d}::date[], ${cols.k}::text[], ${cols.s}::text[],
                ${cols.dt}::text[], ${cols.b}::bit(1440)[], ${cols.z}::boolean[], ${cols.r}::text[])
      AS t(u, d, k, s, dt, b, z, r)
    ON CONFLICT ("userId", date, kind, "sourceKey") DO UPDATE SET
      minutes = "ActivityBucket".minutes | EXCLUDED.minutes,
      "deviceType" = CASE WHEN EXCLUDED."deviceType" = 'WEB' THEN 'WEB'::"DeviceType"
                          ELSE COALESCE("ActivityBucket"."deviceType", EXCLUDED."deviceType") END,
      "inZone" = CASE WHEN EXCLUDED.kind IN ('GPS', 'EXTERNAL')
                      THEN COALESCE("ActivityBucket"."inZone", false) OR COALESCE(EXCLUDED."inZone", false)
                      ELSE "ActivityBucket"."inZone" END,
      "zoneReason" = CASE WHEN EXCLUDED.kind IN ('GPS', 'EXTERNAL')
                          THEN COALESCE(EXCLUDED."zoneReason", "ActivityBucket"."zoneReason")
                          ELSE "ActivityBucket"."zoneReason" END,
      "updatedAt" = now()
    WHERE NOT "ActivityBucket".frozen`;
}

/**
 * `attendance.flushActivity` (5.7.4): `act:dirty` dan kalitlar olinadi, `ActivityBucket`ga OR bilan
 * yoziladi, so'ng o'zgargan kunlar uchun o'rganish, tasnif va avtomatik «keldi».
 */
export async function flushActivity(o: { now?: Date } = {}): Promise<FlushResult> {
  const touched = new Map<string, Set<string>>();
  let total = 0;
  for (;;) {
    const keys = await redis.spop(DIRTY_SET, FLUSH_BATCH);
    if (!keys.length) break;
    try {
      await flushBatch(keys, touched);
    } catch (err) {
      await redis.sadd(DIRTY_SET, ...keys).catch(() => undefined);
      throw err;
    }
    total += keys.length;
    if (keys.length < FLUSH_BATCH) break;
  }
  const result: FlushResult = { keys: total, learned: [], autoIn: 0 };
  if (!touched.size) return result;
  const c = await clock(o.now);
  const cfg = await zoneConfig();
  for (const [date, users] of touched) {
    const learned = await learnTwoComputers(date);
    result.learned.push(...learned.map((ip) => ({ date, ip })));
    await classifyDate(date, cfg);
    if (date !== c.today) continue;
    const ids = new Set(users);
    if (learned.length) {
      const extra = await prisma.$queryRaw<Array<{ userId: string }>>`
        SELECT DISTINCT "userId" FROM "ActivityBucket"
        WHERE date = ${date}::date AND kind = 'REQUEST' AND "sourceKey" = ANY(${learned}::text[])`;
      for (const r of extra) ids.add(r.userId);
    }
    result.autoIn += await autoCheckIn(date, [...ids], c.tz);
  }
  return result;
}

/** 5.8.2 (a): bitta SQL — oynada shu aniq IP'dan ≥ N xodim `WEB` dan faollik qilgan. */
async function learnTwoComputers(date: string): Promise<string[]> {
  const l = await getSetting('attendance.learning');
  if (!l.enabled) return [];
  const mask = windowMask(l.from, l.to);
  const zero = '0'.repeat(DAY_MINUTES);
  const rows = await prisma.$queryRaw<Array<{ ip: string }>>`
    INSERT INTO "LearnedOfficeNetwork" (date, ip, reason, "learnedAt")
    SELECT ${date}::date, b."sourceKey", 'TWO_COMPUTERS'::"LearnReason", now()
    FROM "ActivityBucket" b
    WHERE b.date = ${date}::date AND b.kind = 'REQUEST' AND b."deviceType" = 'WEB' AND NOT b.frozen
      AND (b.minutes & ${mask}::bit(1440)) <> ${zero}::bit(1440)
    GROUP BY b."sourceKey"
    HAVING COUNT(DISTINCT b."userId") >= ${l.minComputers}
    ON CONFLICT (date, ip) DO NOTHING
    RETURNING ip`;
  for (const r of rows) await announceLearned(date, r.ip, 'TWO_COMPUTERS');
  return rows.map((r) => r.ip);
}

async function announceLearned(date: string, ip: string, reason: string): Promise<void> {
  await publish(undefined, 'attendance.office_learned', { date, ip, reason });
  emitTo(rooms.admins, 'attendance.office_learned', { date, ip, reason });
}

/** 5.8.2 (b): `WEB` qurilmadan kelgan GPS ping do'kon radiusida — so'rov IP'si bugun uchun. */
export async function learnFromGps(date: string, ip: string): Promise<boolean> {
  const l = await getSetting('attendance.learning');
  if (!l.enabled) return false;
  const rows = await prisma.$queryRaw<Array<{ ip: string }>>`
    INSERT INTO "LearnedOfficeNetwork" (date, ip, reason, "learnedAt")
    VALUES (${date}::date, ${ip}, 'GPS_CONFIRMED'::"LearnReason", now())
    ON CONFLICT (date, ip) DO NOTHING RETURNING ip`;
  if (rows.length) await announceLearned(date, ip, 'GPS_CONFIRMED');
  return rows.length > 0;
}

export async function isLearned(date: string, ip: string | null): Promise<boolean> {
  if (!ip) return false;
  const n = await prisma.learnedOfficeNetwork.count({
    where: { date: new Date(`${date}T00:00:00Z`), ip },
  });
  return n > 0;
}

/** 5.7.5: `REQUEST` qatorlari tasnifi (qotirilmagan kunlar, har flush'da qayta). */
export async function classifyDate(date: string, cfg: ZoneConfig): Promise<number> {
  const [rows, learned] = await Promise.all([
    prisma.$queryRaw<
      Array<{
        userId: string;
        sourceKey: string;
        inZone: boolean | null;
        zoneReason: ZoneReason | null;
      }>
    >`
      SELECT "userId", "sourceKey", "inZone", "zoneReason" FROM "ActivityBucket"
      WHERE date = ${date}::date AND kind = 'REQUEST' AND NOT frozen`,
    prisma.$queryRaw<Array<{ ip: string }>>`
      SELECT ip FROM "LearnedOfficeNetwork" WHERE date = ${date}::date`,
  ]);
  const learnedSet = new Set(learned.map((r) => r.ip));
  const u: string[] = [];
  const s: string[] = [];
  const z: boolean[] = [];
  const r: Array<string | null> = [];
  for (const row of rows) {
    const reason: ZoneReason | null = inConfiguredNetwork(cfg, row.sourceKey)
      ? 'CONFIGURED_NETWORK'
      : learnedSet.has(row.sourceKey)
        ? 'LEARNED_NETWORK'
        : !cfg.configured
          ? 'NO_ZONE'
          : null;
    const inZone = reason !== null;
    if (row.inZone === inZone && row.zoneReason === reason) continue;
    u.push(row.userId);
    s.push(row.sourceKey);
    z.push(inZone);
    r.push(reason);
  }
  if (!u.length) return 0;
  await prisma.$executeRaw`
    UPDATE "ActivityBucket" b SET "inZone" = t.z, "zoneReason" = t.r::"ZoneReason", "updatedAt" = now()
    FROM unnest(${u}::uuid[], ${s}::text[], ${z}::boolean[], ${r}::text[]) AS t(u, s, z, r)
    WHERE b."userId" = t.u AND b.date = ${date}::date AND b.kind = 'REQUEST' AND b."sourceKey" = t.s
      AND NOT b.frozen`;
  return u.length;
}

const REASON_PRIORITY: ZoneReason[] = [
  'CONFIGURED_NETWORK',
  'LEARNED_NETWORK',
  'GPS',
  'EXTERNAL',
  'NO_ZONE',
];
const REASON_METHOD: Record<ZoneReason, AttendanceMethod> = {
  CONFIGURED_NETWORK: 'AUTO_NETWORK',
  LEARNED_NETWORK: 'AUTO_LEARNED',
  GPS: 'AUTO_GPS',
  EXTERNAL: 'AUTO_GPS',
  NO_ZONE: 'AUTO_ANY',
};

interface Earliest {
  minute: number;
  reason: ZoneReason;
  ip: string | null;
  deviceType: DeviceType | null;
}

/** Zonadagi (`inZone = true`) faollikning eng erta daqiqasi va sababi, xodim bo'yicha. */
export async function earliestInZone(
  date: string,
  userIds: string[],
): Promise<Map<string, Earliest>> {
  const out = new Map<string, Earliest>();
  if (!userIds.length) return out;
  const rows = await prisma.$queryRaw<
    Array<{
      userId: string;
      kind: ActivityKind;
      sourceKey: string;
      deviceType: DeviceType | null;
      bits: string;
      zoneReason: ZoneReason;
    }>
  >`
    SELECT "userId", kind::text AS kind, "sourceKey", "deviceType", minutes::text AS bits, "zoneReason"
    FROM "ActivityBucket"
    WHERE date = ${date}::date AND "userId" = ANY(${userIds}::uuid[]) AND "inZone" = true`;
  for (const r of rows) {
    const m = r.bits.indexOf('1');
    if (m < 0 || !r.zoneReason) continue;
    const cur = out.get(r.userId);
    const better =
      !cur ||
      m < cur.minute ||
      (m === cur.minute &&
        REASON_PRIORITY.indexOf(r.zoneReason) < REASON_PRIORITY.indexOf(cur.reason));
    if (better) {
      out.set(r.userId, {
        minute: m,
        reason: r.zoneReason,
        ip: r.kind === 'REQUEST' ? r.sourceKey : null,
        deviceType: r.deviceType,
      });
    }
  }
  return out;
}

type MarkLite = {
  id: string;
  kind: 'IN' | 'OUT';
  method: AttendanceMethod;
  at: Date;
  deletedAt: Date | null;
};

function decideAuto(
  marks: MarkLite[],
  at: Date,
): { action: 'CREATE' } | { action: 'MOVE'; id: string } | null {
  const ins = marks.filter((m) => m.kind === 'IN');
  const manual = marks.some((m) => !m.deletedAt && MANUAL_METHODS.includes(m.method));
  // O'chirilgan belgi ham hisobga olinadi: admin o'chirgan avtomatik «keldi» qayta paydo bo'lmaydi.
  if (!ins.length) return manual ? null : { action: 'CREATE' };
  const auto = ins
    .filter((m) => !m.deletedAt && AUTO_IN_METHODS.includes(m.method))
    .sort((a, b) => a.at.getTime() - b.at.getTime())[0];
  if (auto && auto.at.getTime() > at.getTime()) return { action: 'MOVE', id: auto.id };
  return null;
}

/** 5.8.1: avtomatik «keldi» (bugun uchun). Qaytadi: yozilgan yoki surilgan belgilar soni. */
export async function autoCheckIn(date: string, userIds: string[], tz: string): Promise<number> {
  if (!userIds.length) return 0;
  const earliest = await earliestInZone(date, userIds);
  if (!earliest.size) return 0;
  const ids = [...earliest.keys()];
  const marks = await prisma.attendanceMark.findMany({
    where: { userId: { in: ids }, date: new Date(`${date}T00:00:00Z`) },
    select: { id: true, userId: true, kind: true, method: true, at: true, deletedAt: true },
  });
  const byUser = new Map<string, MarkLite[]>();
  for (const m of marks) byUser.set(m.userId, [...(byUser.get(m.userId) ?? []), m]);
  const base = dayStart(date, tz).getTime();
  let n = 0;
  for (const [userId, e] of earliest) {
    const at = new Date(base + e.minute * MINUTE_MS);
    if (!decideAuto(byUser.get(userId) ?? [], at)) continue;
    const done = await transaction(async (tx) => {
      await lockDay(tx, userId, date);
      const fresh = await tx.attendanceMark.findMany({
        where: { userId, date: new Date(`${date}T00:00:00Z`) },
        select: { id: true, kind: true, method: true, at: true, deletedAt: true },
      });
      const d = decideAuto(fresh, at);
      if (!d) return false;
      if (d.action === 'CREATE') {
        await createMark(tx, {
          userId,
          date,
          at,
          kind: 'IN',
          method: REASON_METHOD[e.reason],
          deviceType: e.deviceType,
          ip: e.ip,
        });
      } else {
        await tx.attendanceMark.update({
          where: { id: d.id },
          data: { at, method: REASON_METHOD[e.reason], ip: e.ip, deviceType: e.deviceType },
        });
        await afterMarksChanged(tx, userId, date);
      }
      return true;
    });
    if (done) n += 1;
  }
  return n;
}
