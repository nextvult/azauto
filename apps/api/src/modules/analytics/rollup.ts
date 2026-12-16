import { randomUUID } from 'node:crypto';
import './analytics.events.js';
import { SEGMENTS, type Segment } from '@azauto/shared';
import { domainEvents } from '../../lib/domainEvents.js';
import { logger } from '../../lib/logger.js';
import { Prisma, prisma } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { addDays, localDate, zonedTimeToUtc } from '../../lib/time.js';
import { getCompanyTimezone } from '../settings/settings.service.js';
import {
  dealIdsCreatedBetween,
  fillDealDay,
  markDirtyFromClientEvents,
  newDealIdsSince,
  oldestActivityAt,
} from './sources/deals.js';
import { dealsWithNewMessages, upsertFirstResponses } from './sources/messages.js';
import { fillOrderDay, markDirtyFromOrders } from './sources/orders.js';

/**
 * Agregat jadvallarni yangilash (7.4). Hamma o'zgarish «iflos kun» (`AnDirty`) orqali o'tadi:
 * `rollup:scan` belgilaydi, `rollup:flush` qayta hisoblaydi. Qayta hisoblashni bir vaqtda faqat
 * bitta jarayon bajaradi: Redis `lock:rollup:flush` + PostgreSQL advisory lock (7002; Redis TTL
 * tugab qolsa ham ikkinchi nusxa kirmaydi). Har kun o'z `REPEATABLE READ` tranzaksiyasida: avval
 * shu kun belgisi o'chiriladi, keyin satrlar qayta yoziladi — tranzaksiya qulasa belgi qaytadi,
 * hisoblash vaqtida kelgan yangi belgi esa (o'chirilgan qator commit'idan keyin) saqlanadi.
 */

export const rollupConfig = {
  /** Bir o'tishda ko'pi bilan nechta kun (7.4.6). */
  batch: 200,
  /** Birinchi javob nomzodlari partiyasi. */
  frBatch: 500,
  /** Xabar kelgan mijozning necha kunlik murojaatlari tekshiriladi (7.4.5). */
  frDays: 30,
  /** Watermark orqaga surilishi (uzoq tranzaksiya kech commit bo'lishi mumkin). */
  overlapMs: 2 * 60_000,
  lockTtlMs: 120_000,
};

const FLUSH_LOCK = 'lock:rollup:flush';
const PG_FLUSH_LOCK = 7002;

export const STATE = { watermark: 'scan.watermark', flushedAt: 'flush.lastAt' } as const;

export async function getState<T>(key: string): Promise<T | null> {
  const r = await prisma.anState.findUnique({ where: { key } });
  return (r?.value as T | undefined) ?? null;
}

export async function setState(key: string, value: unknown): Promise<void> {
  const v = value as Prisma.InputJsonValue;
  await prisma.anState.upsert({ where: { key }, create: { key, value: v }, update: { value: v } });
}

/** Kun chegaralari kompaniya vaqt zonasida: `[a, b)`. */
export function dayBounds(day: string, tz: string): { from: Date; to: Date } {
  return {
    from: zonedTimeToUtc(day, '00:00', tz),
    to: zonedTimeToUtc(addDays(day, 1), '00:00', tz),
  };
}

// --- rollup:scan (7.4.4, 7.4.5) ---

export async function rollupScan(): Promise<{ firstResponses: number }> {
  const startedAt = Date.now();
  const tz = await getCompanyTimezone();
  const wm = await getState<string>(STATE.watermark);
  const since = wm ? new Date(wm) : new Date(0);
  await markDirtyFromClientEvents(since, tz);
  await markDirtyFromOrders(since, tz);
  const ids = [
    ...new Set([
      ...(await newDealIdsSince(since)),
      ...(await dealsWithNewMessages(since, rollupConfig.frDays)),
    ]),
  ];
  for (let i = 0; i < ids.length; i += rollupConfig.frBatch) {
    await upsertFirstResponses(ids.slice(i, i + rollupConfig.frBatch), tz);
  }
  const next = new Date(startedAt - rollupConfig.overlapMs);
  if (next > since) await setState(STATE.watermark, next.toISOString());
  return { firstResponses: ids.length };
}

// --- rollup:flush (7.4.6) ---

type DirtyKind = 'DEAL_DAY' | 'ORDER_DAY';

async function recomputeDay(
  key: string,
  kind: DirtyKind,
  segment: Segment,
  day: string,
  tz: string,
): Promise<boolean> {
  const { from, to } = dayBounds(day, tz);
  return prisma.$transaction(
    async (tx) => {
      const n = await tx.$executeRaw`DELETE FROM "AnDirty" WHERE key = ${key}`;
      if (n === 0) return false;
      if (kind === 'DEAL_DAY') await fillDealDay(tx, segment, day, from, to);
      else await fillOrderDay(tx, segment, day, from, to);
      return true;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 120_000 },
  );
}

async function releaseLock(token: string): Promise<void> {
  await redis.eval(
    "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
    1,
    FLUSH_LOCK,
    token,
  );
}

async function extendLock(token: string): Promise<boolean> {
  const r = await redis.eval(
    "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('pexpire', KEYS[1], ARGV[2]) else return 0 end",
    1,
    FLUSH_LOCK,
    token,
    String(rollupConfig.lockTtlMs),
  );
  return Number(r) === 1;
}

export interface FlushResult {
  days: number;
  skipped?: true;
}

/**
 * Iflos kunlarni qayta hisoblash. `untilEmpty` — navbat bo'shaguncha (qayta hisoblash va tungi
 * tekshiruv), aks holda bitta o'tish (≤ `batch` kun).
 */
export async function rollupFlush(o: { untilEmpty?: boolean } = {}): Promise<FlushResult> {
  const token = randomUUID();
  const got = await redis.set(FLUSH_LOCK, token, 'PX', rollupConfig.lockTtlMs, 'NX');
  if (got !== 'OK') return { days: 0, skipped: true };
  try {
    const tz = await getCompanyTimezone();
    return await prisma.$transaction(
      async (t0) => {
        const [l] = await t0.$queryRaw<Array<{ ok: boolean }>>`
          SELECT pg_try_advisory_xact_lock(${PG_FLUSH_LOCK}::bigint) AS ok`;
        if (!l?.ok) return { days: 0, skipped: true };
        const touched = new Map<Segment, Set<string>>();
        let total = 0;
        for (;;) {
          if (!(await extendLock(token))) break;
          const rows = await prisma.$queryRaw<
            Array<{ key: string; kind: DirtyKind; segment: Segment; day: string }>
          >`
            SELECT key, kind, segment::text AS segment, day::text AS day FROM "AnDirty"
            ORDER BY "createdAt", key LIMIT ${rollupConfig.batch}`;
          if (!rows.length) break;
          for (const r of rows) {
            if (await recomputeDay(r.key, r.kind, r.segment, r.day, tz)) {
              total += 1;
              const set = touched.get(r.segment) ?? new Set<string>();
              set.add(r.day);
              touched.set(r.segment, set);
            }
          }
          if (!o.untilEmpty) break;
        }
        await setState(STATE.flushedAt, new Date().toISOString());
        for (const [segment, days] of touched) {
          await redis.incr(`an:ver:${segment}`);
          await domainEvents.emit('analytics.rolled_up', { segment, days: [...days].sort() });
        }
        return { days: total };
      },
      { timeout: 60 * 60_000, maxWait: 10_000 },
    );
  } finally {
    await releaseLock(token).catch(() => undefined);
  }
}

/** Belgilar tugaguncha qayta hisoblash (boshqa nusxa qulfni ushlab tursa kutadi). */
export async function flushUntilEmpty(timeoutMs = 30 * 60_000): Promise<number> {
  const until = Date.now() + timeoutMs;
  let days = 0;
  while (Date.now() < until) {
    const r = await rollupFlush({ untilEmpty: true });
    days += r.days;
    const left = await prisma.anDirty.count();
    if (!left) return days;
    if (r.skipped) await new Promise((res) => setTimeout(res, 500));
  }
  logger.warn('rollup: belgilar vaqtida tugamadi');
  return days;
}

/** `[from, to]` oralig'idagi hamma `(segment, kun)` ni iflos deb belgilash. */
async function markRange(from: string, to: string): Promise<void> {
  await prisma.$executeRaw`
    INSERT INTO "AnDirty" (key, kind, segment, day)
    SELECT k || ':' || s || ':' || d::date::text, k, s::"Segment", d::date
    FROM generate_series(${from}::date, ${to}::date, interval '1 day') d,
      unnest(${[...SEGMENTS]}::text[]) s, unnest(ARRAY['DEAL_DAY', 'ORDER_DAY']) k
    ON CONFLICT DO NOTHING`;
}

/** 7.4.4/2: tungi tekshiruv — oxirgi `days` kun to'liq qayta hisoblanadi. */
export async function rollupReconcile(days: number): Promise<number> {
  const tz = await getCompanyTimezone();
  const today = localDate(new Date(), tz);
  await markRange(addDays(today, -(days - 1)), today);
  return flushUntilEmpty();
}

/**
 * `rollup:rebuild` (7.4.4): oraliq berilmasa — butun tarix (zona o'zgarganda kun chegaralari
 * siljiydi: oraliqdan tashqaridagi eski qatorlar o'chiriladi, birinchi javob kunlari yangilanadi).
 */
export async function rollupRebuild(o: { from?: string; to?: string } = {}): Promise<{
  days: number;
  from: string;
  to: string;
}> {
  const tz = await getCompanyTimezone();
  const today = localDate(new Date(), tz);
  const oldest = await oldestActivityAt();
  const from = o.from ?? (oldest ? localDate(oldest, tz) : today);
  const to = o.to ?? today;
  if (!o.from && !o.to) {
    for (const table of ['AnDealDay', 'AnOrderDay', 'AnPaymentDay']) {
      await prisma.$executeRawUnsafe(
        `DELETE FROM "${table}" WHERE day < $1::date OR day > $2::date`,
        from,
        to,
      );
    }
    await prisma.$executeRaw`
      UPDATE "AnFirstResponse" f SET "createdDay" = (d."createdAt" AT TIME ZONE ${tz})::date
      FROM "Deal" d WHERE d.id = f."dealId" AND f."createdDay" <> (d."createdAt" AT TIME ZONE ${tz})::date`;
  }
  await markRange(from, to);
  // Birinchi javob faktlari: oraliqdagi javobsiz murojaatlar.
  const a = dayBounds(from, tz).from;
  const b = dayBounds(to, tz).to;
  let after: string | null = null;
  for (;;) {
    const ids = await dealIdsCreatedBetween(a, b, after, rollupConfig.frBatch);
    if (!ids.length) break;
    await upsertFirstResponses(ids, tz);
    after = ids.at(-1)!;
  }
  const days = await flushUntilEmpty();
  return { days, from, to };
}
