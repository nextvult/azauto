import {
  isTrackedRole,
  type ActivityKind,
  type AttendanceMethod,
  type DeviceType,
  type ZoneReason,
} from '@azauto/shared';
import type { RequestHandler } from 'express';
import { logger } from '../../lib/logger.js';
import { advisoryLock, prisma, transaction, type Db } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { emitTo, rooms } from '../../lib/socket.js';
import type { ActivityInput } from '../../lib/staff.js';
import { getCompanyTimezone, getSetting } from '../settings/settings.service.js';
import {
  clock,
  DAY_MINUTES,
  hhmmMinutes,
  localMinute,
  localMinuteUtc,
  MINUTE_MS,
} from './common.js';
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
/**
 * Flush olgan, lekin bazaga hali yozilmagan kalitlar. `SPOP` dan keyin jarayon o'lsa kalit
 * yo'qolmasin: kalit atomar ravishda shu to'plamga ko'chadi va faqat bazaga yozilgach o'chadi.
 */
export const PROCESSING_SET = 'act:processing';
/** Qotirish (5.7.5) va flush yozuvi bir-birini kutadi: qotirilayotgan kunga qator qo'shilmaydi. */
export const FREEZE_LOCK = 'act:freeze';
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
}

/** Redis bitmap'ga yozish. Xato so'rovni buzmaydi: faqat log (5.7.3). */
export async function writeActivity(a: RawActivity, tz?: string): Promise<void> {
  let lk: string | null = null;
  try {
    const zone = tz ?? (await getCompanyTimezone());
    const { date, minute } = localMinute(a.at, zone);
    lk = `${a.userId}|${a.kind}|${a.sourceKey}|${date}|${minute}`;
    if (lru.has(lk)) return;
    lru.set(lk, 1);
    if (lru.size > LRU_MAX) lru.delete(lru.keys().next().value!);
    const key = activityKey(date, a.userId, a.kind, a.sourceKey);
    const meta = `actmeta:${key}`;
    const p = redis.pipeline().setbit(key, minute, 1).expire(key, KEY_TTL_SEC).sadd(DIRTY_SET, key);
    if (a.deviceType) p.hsetnx(meta, 'deviceType', a.deviceType);
    if (a.deviceType === 'WEB') p.hset(meta, 'web', '1');
    if (a.deviceType) p.expire(meta, KEY_TTL_SEC);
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
 * `EXTERNAL` manba kaliti: zonadagi va zonasiz daqiqalar **alohida** qatorda (5.7.5). Bitta kalitda
 * bo'lsa, kuryer kuni bir marta zonada bo'lishi o'sha manbaning hamma daqiqasini «zonada» qilardi.
 */
export const externalSourceKey = (source: string | undefined, inZone: boolean | undefined) =>
  `${inZone ? 'extz' : 'ext'}:${source ?? 'other'}`;
const isZoneExternal = (sourceKey: string) => sourceKey.startsWith('extz:');

/**
 * Xodim kuzatiladimi. Jadval keshida yo'q bo'lsa (yangi xodim, kesh 60 soniyagacha eski) bazadan
 * o'qiladi: aks holda yangi xodimning birinchi daqiqalardagi faolligi tashlab yuborilardi.
 */
async function trackedNow(userId: string): Promise<{ tz: string } | null> {
  const snap = await scheduleCache.get();
  const u = snap.users.get(userId);
  if (u) return isTrackedRole(u.role) ? { tz: snap.tz } : null;
  const row = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  return row && isTrackedRole(row.role) ? { tz: snap.tz } : null;
}

/**
 * `recordActivity` (5.7.6, S.3.6): tashqi faollik (xabar, qo'ng'iroq, 8/9-modul). Kuzatilmaydigan
 * xodim (admin) uchun yozilmaydi.
 */
export async function recordActivity(input: ActivityInput): Promise<void> {
  const t = await trackedNow(input.userId);
  if (!t) return;
  const sourceKey =
    input.kind === 'MESSAGE'
      ? 'msg'
      : input.kind === 'CALL'
        ? 'call'
        : externalSourceKey(input.source, input.inZone);
  await writeActivity({ userId: input.userId, at: input.at, kind: input.kind, sourceKey }, t.tz);
}

/**
 * Qo'ng'iroq (5.7.1, 5.24): boshlanish va tugash orasidagi **har daqiqa** nuqta. Faqat ikki chet
 * nuqta olinsa, 50 daqiqalik suhbat 40 daqiqadan uzun «pauza» bo'lib, ish vaqtiga kirmay qoladi.
 * Bitta pipeline; 24 soatdan uzun oraliq kesiladi.
 */
export async function recordCall(userId: string, startedAt: Date, endedAt: Date): Promise<void> {
  try {
    const t = await trackedNow(userId);
    if (!t) return;
    const from = Math.floor(startedAt.getTime() / MINUTE_MS) * MINUTE_MS;
    const to = Math.min(Math.max(endedAt.getTime(), from), from + 86_400_000);
    const p = redis.pipeline();
    for (let ms = from; ms <= to; ms += MINUTE_MS) {
      const { date, minute } = localMinute(new Date(ms), t.tz);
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

/**
 * `act:dirty` dan `n` tagacha kalit **atomar** ravishda `act:processing` ga ko'chiriladi (Lua):
 * `SPOP` va `SADD` orasida jarayon o'lsa ham kalit yo'qolmaydi.
 */
const CLAIM_LUA = `
local ks = redis.call('SPOP', KEYS[1], ARGV[1])
if #ks > 0 then redis.call('SADD', KEYS[2], unpack(ks)) end
return ks`;

async function claimKeys(n: number): Promise<string[]> {
  return (await redis.eval(CLAIM_LUA, 2, DIRTY_SET, PROCESSING_SET, n)) as string[];
}

/** Oxirgi qotirilgan kun (5.7.5): undan oldingi va o'zi o'zgarmaydi. Qotirilgan qator yo'q → `null`. */
async function frozenThrough(db: Db): Promise<string | null> {
  const rows = await db.$queryRaw<Array<{ d: string | null }>>`
    SELECT max(date)::text AS d FROM "ActivityBucket" WHERE frozen`;
  return rows[0]?.d ?? null;
}

async function flushBatch(keys: string[], touched: Map<string, Set<string>>): Promise<void> {
  const p = redis.pipeline();
  for (const k of keys) {
    p.getBuffer(k);
    p.hgetall(`actmeta:${k}`);
  }
  const res = (await p.exec()) ?? [];
  const rows: Array<{
    u: string;
    d: string;
    k: string;
    s: string;
    dt: string | null;
    b: string;
    z: boolean | null;
    r: string | null;
  }> = [];
  keys.forEach((key, i) => {
    const buf = res[i * 2]?.[1] as Buffer | null;
    if (!buf) return; // muddati o'tgan
    const meta = (res[i * 2 + 1]?.[1] ?? {}) as Record<string, string>;
    const k = parseActivityKey(key);
    const z = k.kind === 'GPS' ? true : k.kind === 'EXTERNAL' ? isZoneExternal(k.sourceKey) : null;
    rows.push({
      u: k.userId,
      d: k.date,
      k: k.kind,
      s: k.sourceKey,
      dt: meta.web === '1' ? 'WEB' : (meta.deviceType ?? null),
      b: bufferToBits(buf),
      z,
      r: k.kind === 'GPS' ? 'GPS' : z ? 'EXTERNAL' : null,
    });
  });
  if (!rows.length) return;
  await transaction(async (tx) => {
    // Qotirish (autoClose) bilan navbat: qotirilgan kunga yangi qator ham, yangi bit ham qo'shilmaydi
    // (5.7.5: «keyin o'tgan kunlar o'zgarmaydi»; tuzatish faqat admin belgisi bilan).
    await advisoryLock(tx, FREEZE_LOCK);
    const through = await frozenThrough(tx);
    const live = through ? rows.filter((r) => r.d > through) : rows;
    if (live.length < rows.length) {
      logger.info(
        { skipped: rows.length - live.length, through },
        'qotirilgan kunga kech kelgan faollik yozilmadi',
      );
    }
    if (!live.length) return;
    const col = <K extends keyof (typeof rows)[number]>(key: K) => live.map((r) => r[key]);
    // Redis bitmap va PostgreSQL bit satri bir xil tartibda (0-bit = 00:00). OR — idempotent: bir
    // kalit ikki marta yozilsa (qayta ishlash, ikki worker) natija o'zgarmaydi.
    await tx.$executeRaw`
      INSERT INTO "ActivityBucket" ("userId", date, kind, "sourceKey", "deviceType", minutes, "inZone", "zoneReason", "updatedAt")
      SELECT t.u, t.d, t.k::"ActivityKind", t.s, t.dt::"DeviceType", t.b, t.z, t.r::"ZoneReason", now()
      FROM unnest(${col('u')}::uuid[], ${col('d')}::date[], ${col('k')}::text[], ${col('s')}::text[],
                  ${col('dt')}::text[], ${col('b')}::bit(1440)[], ${col('z')}::boolean[], ${col('r')}::text[])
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
    for (const r of live) {
      const set = touched.get(r.d) ?? new Set<string>();
      set.add(r.u);
      touched.set(r.d, set);
    }
  });
}

/** Bazaga yozilgan kalitlar `act:processing` dan o'chiriladi. Yozish xato bersa kalitlar qoladi. */
async function flushAndRelease(keys: string[], touched: Map<string, Set<string>>): Promise<void> {
  await flushBatch(keys, touched);
  await redis.srem(PROCESSING_SET, ...keys);
}

/**
 * `attendance.flushActivity` (5.7.4): `act:dirty` dan kalitlar olinadi, `ActivityBucket`ga OR bilan
 * yoziladi, so'ng o'zgargan kunlar uchun o'rganish, tasnif va avtomatik «keldi».
 *
 * Avval `act:processing` da qolib ketgan kalitlar (oldingi flush yozishdan oldin o'lgan yoki xato
 * bergan) qayta ishlanadi. Ikki worker bir kalitni ikki marta yozsa ham natija bir xil (OR).
 */
export async function flushActivity(o: { now?: Date } = {}): Promise<FlushResult> {
  const touched = new Map<string, Set<string>>();
  let total = 0;
  const stale = await redis.smembers(PROCESSING_SET);
  for (let i = 0; i < stale.length; i += FLUSH_BATCH) {
    const keys = stale.slice(i, i + FLUSH_BATCH);
    await flushAndRelease(keys, touched);
    total += keys.length;
  }
  for (;;) {
    const keys = await claimKeys(FLUSH_BATCH);
    if (!keys.length) break;
    await flushAndRelease(keys, touched);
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
export async function classifyDate(
  date: string,
  cfg: ZoneConfig,
  db: Db = prisma,
): Promise<number> {
  const [rows, learned] = await Promise.all([
    db.$queryRaw<
      Array<{
        userId: string;
        sourceKey: string;
        inZone: boolean | null;
        zoneReason: ZoneReason | null;
      }>
    >`
      SELECT "userId", "sourceKey", "inZone", "zoneReason" FROM "ActivityBucket"
      WHERE date = ${date}::date AND kind = 'REQUEST' AND NOT frozen`,
    db.$queryRaw<Array<{ ip: string }>>`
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
  await db.$executeRaw`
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
  let n = 0;
  for (const [userId, e] of earliest) {
    // Bit indeksi — mahalliy daqiqa: DST kunida ham to'g'ri UTC lahza (`dayStart + n` emas).
    const at = localMinuteUtc(date, e.minute, tz);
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
