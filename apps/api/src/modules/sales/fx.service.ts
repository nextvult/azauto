import type { RateSource } from '@azauto/shared';
import { metaOfAny, type ServiceActor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { advisoryLock, prisma, withTx, type Tx } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { writeAudit } from '../audit/audit.service.js';
import { getSetting } from '../settings/settings.service.js';
import { D, rateOut, type Dec } from './money.js';
import { CATALOG_ROOMS, later, publishSales } from './sales.events.js';
import { emitTo } from '../../lib/socket.js';

/**
 * Valyuta kursi `fx` (4.4, S.2.7; egasi 4-modul). Joriy kurs — `effectiveAt` bo'yicha eng oxirgi
 * yozuv; yozuv bo'lmasa `company.currency.fallbackRate` (`source = SETTING`). Redis `fx:current`.
 */

type Opts = { tx?: Tx };
export interface RateInfo {
  rate: Dec;
  source: RateSource;
  effectiveAt: Date | null;
}

const CACHE_KEY = 'fx:current';
/** Kesh versiyasi: eski qiymatni yozib qo'ygan parallel o'quvchi keshni buzmasligi uchun. */
const VER_KEY = 'fx:ver';
const CACHE_TTL_SEC = 3600;
const MIN = D(1);
const MAX = D(1_000_000);

async function readLatest(db: Tx | typeof prisma, at?: Date): Promise<RateInfo> {
  const row = await db.exchangeRate.findFirst({
    where: at ? { effectiveAt: { lte: at } } : {},
    orderBy: [{ effectiveAt: 'desc' }, { id: 'desc' }],
    select: { rate: true, source: true, effectiveAt: true },
  });
  if (row) return { rate: D(row.rate), source: row.source, effectiveAt: row.effectiveAt };
  const cur = await getSetting('company.currency');
  return { rate: D(cur.fallbackRate), source: 'SETTING', effectiveAt: null };
}

/** `fx.getCurrentRate` (S.2.7). `tx` berilsa kesh ishlatilmaydi (tranzaksiya ichida izchil). */
export async function getCurrentRate(opts: Opts = {}): Promise<RateInfo> {
  if (opts.tx) return readLatest(opts.tx);
  const [cached, ver] = await redis.mget(CACHE_KEY, VER_KEY);
  if (cached) {
    const c = JSON.parse(cached) as {
      rate: string;
      source: RateSource;
      effectiveAt: string | null;
      ver: string | null;
    };
    if (c.ver === ver) {
      return {
        rate: D(c.rate),
        source: c.source,
        effectiveAt: c.effectiveAt ? new Date(c.effectiveAt) : null,
      };
    }
  }
  const info = await readLatest(prisma);
  // `SETTING` keshlanmaydi: sozlama o'zgarsa darhol ko'rinsin (sozlamaning o'z keshi bor).
  if (info.source !== 'SETTING') {
    await redis.set(
      CACHE_KEY,
      JSON.stringify({
        rate: info.rate.toString(),
        source: info.source,
        effectiveAt: info.effectiveAt?.toISOString() ?? null,
        ver,
      }),
      'EX',
      CACHE_TTL_SEC,
    );
  }
  return info;
}

/** `fx.getRateAt` (S.2.7): shu paytdagi kurs (o'sha paytgacha eng oxirgi yozuv). */
export async function getRateAt(at: Date): Promise<RateInfo> {
  return readLatest(prisma, at);
}

export function validateRate(rate: Dec | string): Dec {
  const r = D(rate);
  if (r.isNaN() || r.lessThan(MIN) || r.greaterThan(MAX) || r.decimalPlaces() > 4) {
    throw new AppError('RATE_INVALID');
  }
  return r;
}

/**
 * `fx.setRate` (S.2.7, 4.4.4). Kurs o'zgarmagan bo'lsa yangi yozuv qo'shilmaydi (`changed = false`).
 * Bir vaqtdagi ikki yozuv advisory lock bilan ketma-ket bajariladi.
 */
export async function setRate(
  input: { rate: Dec | string; source: 'ONE_C' | 'MANUAL' },
  actor: ServiceActor,
  opts: Opts = {},
): Promise<{ changed: boolean; rate: RateInfo }> {
  const rate = validateRate(input.rate);
  return withTx(opts.tx, async (tx) => {
    await advisoryLock(tx, 'fx:set');
    const cur = await readLatest(tx);
    if (cur.source !== 'SETTING' && cur.rate.equals(rate)) return { changed: false, rate: cur };
    const meta = metaOfAny(actor);
    const row = await tx.exchangeRate.create({
      data: { rate, source: input.source, createdById: meta.actorId },
      select: { id: true, rate: true, source: true, effectiveAt: true },
    });
    await writeAudit(tx, meta, {
      action: 'exchange_rate.create',
      entityType: 'ExchangeRate',
      entityId: row.id,
      after: { rate: rateOut(row.rate), source: row.source },
    });
    const payload = {
      rate: rateOut(row.rate),
      source: row.source,
      effectiveAt: row.effectiveAt.toISOString(),
    };
    later(tx, async () => {
      await redis.multi().incr(VER_KEY).del(CACHE_KEY).exec();
      emitTo(CATALOG_ROOMS, 'exchange_rate.changed', payload);
    });
    await publishSales(tx, 'exchange_rate.changed', payload);
    return {
      changed: true,
      rate: { rate: D(row.rate), source: row.source, effectiveAt: row.effectiveAt },
    };
  });
}

export const rateView = (r: RateInfo) => ({
  rate: rateOut(r.rate),
  source: r.source,
  effectiveAt: r.effectiveAt,
});

/** `GET /exchange-rates` — tarix (yangidan eskiga). */
export async function listRates(q: { cursor?: string; limit: number }) {
  const rows = await prisma.exchangeRate.findMany({
    where: q.cursor ? { id: { lt: q.cursor } } : {},
    orderBy: { id: 'desc' },
    take: q.limit + 1,
  });
  const items = rows.slice(0, q.limit).map((r) => ({
    id: r.id,
    rate: rateOut(r.rate),
    source: r.source,
    effectiveAt: r.effectiveAt,
    createdById: r.createdById,
    createdAt: r.createdAt,
  }));
  return { items, nextCursor: rows.length > q.limit ? (items.at(-1)?.id ?? null) : null };
}

export const fx = { getCurrentRate, getRateAt, setRate };
