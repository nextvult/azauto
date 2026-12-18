import type { ServiceActor } from '../../../lib/actor.js';
import { AppError } from '../../../lib/errors.js';
import { logger } from '../../../lib/logger.js';
import { prisma } from '../../../lib/prisma.js';
import { redis } from '../../../lib/redis.js';
import { findClientByPhone, upsertVehicleModels } from '../../clients/clients.service.js';
import type { ExternalProduct } from '../../sales/products.service.js';
import { clientBalances, fx, products } from '../../sales/sales.contract.js';
import { getSetting } from '../../settings/settings.service.js';
import { HttpError, httpJson } from '../core/http.js';
import { config, findActiveByKind, loadSecrets } from '../core/integrations.service.js';
import { importOneCOrders, type OneCOrderRow } from './orders.js'; // --- 9-modul (qo'shimcha) ---

/**
 * 1C sinxroni (9.18). Standart **o'chiq** (`onec.enabled = false`): taymer ham, qo'lda
 * sinxron ham tashqi so'rov qilmaydi. 1C'ga hech narsa yozilmaydi.
 *
 * Qaror: 1C HTTP-servisi kompaniyaga xos, shuning uchun yo'llar `Integration.config.endpoints`da;
 * javob shakli CRM tomonidan belgilanadi (1C tomonidagi qayta ishlash shu shaklga keltiradi):
 * `GET {baseUrl}{endpoints.products}?page=N&limit=500` → `{ items: ExternalProduct[], hasMore }`,
 * `endpoints.rate` → `{ rate }`, `endpoints.vehicles` → `{ items: { make, model, imageUrl?, externalId? }[] }`,
 * `endpoints.debts` → `{ items: { phone?, onecCode?, balanceUzs, balanceUsd? }[] }`.
 */

export type OneCKind = 'PRODUCTS' | 'VEHICLES';
export const ONEC_PAGE = 500;
const MAX_PAGES = 400;
const ACTOR: ServiceActor = { type: 'SYSTEM', ruleKey: 'onec.sync' };

interface OneCConfig {
  baseUrl?: string;
  endpoints?: { products?: string; rate?: string; vehicles?: string; debts?: string };
  [k: string]: unknown;
}

export async function onecEnabled(): Promise<boolean> {
  return getSetting('onec.enabled');
}

async function connection() {
  const row = await findActiveByKind('ONEC');
  if (!row) throw new AppError('INTEGRATION_NOT_FOUND');
  const cfg = config<OneCConfig>(row);
  if (!cfg.baseUrl) throw new AppError('ONEC_UNREACHABLE', { details: { reason: 'NO_BASE_URL' } });
  const s = await loadSecrets(row.id);
  const auth = s.login
    ? `Basic ${Buffer.from(`${s.login}:${s.password ?? ''}`).toString('base64')}`
    : null;
  return { row, cfg, auth };
}

async function get<T>(conn: Awaited<ReturnType<typeof connection>>, path: string): Promise<T> {
  let res;
  try {
    res = await httpJson('GET', `${conn.cfg.baseUrl!.replace(/\/$/, '')}${path}`, undefined, {
      provider: 'onec',
      timeoutMs: 60_000,
      headers: conn.auth ? { Authorization: conn.auth } : {},
    });
  } catch (err) {
    throw new AppError('ONEC_UNREACHABLE', {
      details: { reason: err instanceof HttpError ? err.kind : 'NETWORK' },
    });
  }
  if (res.status === 401 || res.status === 403) throw new AppError('ONEC_AUTH_FAILED');
  if (res.status >= 400)
    throw new AppError('ONEC_UNREACHABLE', { details: { status: res.status } });
  return res.json<T>();
}

/** «Sinash»: o'chiq bo'lsa `ONEC_DISABLED`, aks holda tovarlar yo'lining 1-sahifasi. */
export async function testOneC(): Promise<void> {
  if (!(await onecEnabled())) throw new AppError('ONEC_DISABLED');
  const conn = await connection();
  await get(conn, `${conn.cfg.endpoints?.products ?? '/products'}?page=1&limit=1`);
}

async function lastRun(kind: OneCKind, status?: 'OK') {
  return prisma.oneCSyncRun.findFirst({
    where: { kind, ...(status ? { status } : {}) },
    orderBy: { startedAt: 'desc' },
  });
}

/**
 * Bitta sinxron (`lock-onec-{kind}`, bir vaqtda bitta). Tovarlarda: hamma sahifa xatosiz
 * o'qilsa va hech bir partiya yiqilmasa — shundagina `removeMissingExternal`.
 */
export async function runOneCSync(
  kind: OneCKind,
): Promise<{ runId: string; status: 'OK' | 'FAILED' }> {
  if (!(await onecEnabled())) throw new AppError('ONEC_DISABLED');
  const lockKey = `lock-onec-${kind}`;
  if (!(await redis.set(lockKey, '1', 'EX', 3600, 'NX'))) throw new AppError('ONEC_SYNC_RUNNING');
  const run = await prisma.oneCSyncRun.create({ data: { kind, status: 'RUNNING', counts: {} } });
  const counts: Record<string, number> = {};
  const add = (k: string, n = 1) => (counts[k] = (counts[k] ?? 0) + n);
  try {
    const conn = await connection();
    if (kind === 'PRODUCTS') {
      const seen: string[] = [];
      let complete = false;
      for (let page = 1; page <= MAX_PAGES; page++) {
        const r = await get<{ items?: ExternalProduct[]; hasMore?: boolean }>(
          conn,
          `${conn.cfg.endpoints?.products ?? '/products'}?page=${page}&limit=${ONEC_PAGE}`,
        );
        const items = Array.isArray(r.items) ? r.items : [];
        const res = await products.upsertFromExternal(items, { actor: ACTOR });
        add('created', res.created);
        add('updated', res.updated);
        add('skipped', res.skipped.length);
        seen.push(...items.map((i) => i.externalId));
        if (!r.hasMore) {
          complete = true;
          break;
        }
      }
      if (conn.cfg.endpoints?.rate) {
        const r = await get<{ rate?: number | string }>(conn, conn.cfg.endpoints.rate);
        if (r.rate) {
          const x = await fx.setRate({ rate: String(r.rate), source: 'ONE_C' }, ACTOR);
          if (x.changed) add('rateChanged');
        }
      }
      if (conn.cfg.endpoints?.debts) {
        const r = await get<{
          items?: Array<{ phone?: string; balanceUzs: string; balanceUsd?: string | null }>;
        }>(conn, conn.cfg.endpoints.debts);
        const rows: Array<{ clientId: string; balanceUzs: string; balanceUsd?: string | null }> =
          [];
        for (const d of r.items ?? []) {
          // Qarz — optom mijozlar; topilmasa chakana bo'yicha.
          const c = d.phone
            ? ((await findClientByPhone('WHOLESALE', d.phone)) ??
              (await findClientByPhone('RETAIL', d.phone)))
            : null;
          if (!c) {
            add('debtsUnmatched');
            continue;
          }
          rows.push({
            clientId: c.id,
            balanceUzs: String(d.balanceUzs),
            balanceUsd: d.balanceUsd ?? null,
          });
        }
        await clientBalances.upsertExternal(rows);
        add('debts', rows.length);
      }
      // --- 9-modul (qo'shimcha) --- 1C buyurtmalari (9.18, `onec/orders.ts`).
      const ordersPath = (conn.cfg.endpoints as { orders?: string } | undefined)?.orders;
      if (ordersPath) {
        const r = await get<{ items?: OneCOrderRow[] }>(conn, ordersPath);
        await importOneCOrders(Array.isArray(r.items) ? r.items : [], add);
      }
      // O'chirish xavfsizligi: faqat to'liq va xatosiz tugaganda.
      if (complete) add('removed', (await products.removeMissingExternal(seen)).removed);
      else add('incomplete');
    } else {
      const r = await get<{
        items?: Array<{ make: string; model: string; imageUrl?: string; externalId?: string }>;
      }>(conn, conn.cfg.endpoints?.vehicles ?? '/vehicles');
      const res = await upsertVehicleModels(r.items ?? []);
      add('created', res.created);
      add('updated', res.updated);
    }
    await prisma.oneCSyncRun.update({
      where: { id: run.id },
      data: { status: 'OK', counts, finishedAt: new Date() },
    });
    return { runId: run.id, status: 'OK' };
  } catch (err) {
    const code = err instanceof AppError ? err.code : 'ONEC_UNREACHABLE';
    if (!(err instanceof AppError)) logger.warn({ err, kind }, '1C sinxroni yiqildi');
    await prisma.oneCSyncRun.update({
      where: { id: run.id },
      data: { status: 'FAILED', counts, error: code, finishedAt: new Date() },
    });
    return { runId: run.id, status: 'FAILED' };
  } finally {
    await redis.del(lockKey);
  }
}

/** Taymer (har daqiqa): o'chiq bo'lsa hech narsa; yoqiq bo'lsa interval o'tganda sinxron. */
export async function onecTick(now = new Date()): Promise<{ ran: OneCKind[] }> {
  if (!(await onecEnabled())) return { ran: [] };
  if (!(await findActiveByKind('ONEC'))) return { ran: [] };
  const ran: OneCKind[] = [];
  const intervals: Record<OneCKind, number> = {
    PRODUCTS: (await getSetting('onec.productsIntervalMin')) * 60_000,
    VEHICLES: (await getSetting('onec.vehiclesIntervalHours')) * 3_600_000,
  };
  for (const kind of ['PRODUCTS', 'VEHICLES'] as const) {
    const last = await lastRun(kind);
    if (last && now.getTime() - last.startedAt.getTime() < intervals[kind]) continue;
    try {
      await runOneCSync(kind);
      ran.push(kind);
    } catch (err) {
      if (!(err instanceof AppError && err.code === 'ONEC_SYNC_RUNNING')) throw err;
    }
  }
  return { ran };
}

export async function onecStatus() {
  const enabled = await onecEnabled();
  const row = await findActiveByKind('ONEC');
  const [lastProducts, lastVehicles, lastOkProducts, productsCount, vehicleModels] =
    await Promise.all([
      lastRun('PRODUCTS'),
      lastRun('VEHICLES'),
      lastRun('PRODUCTS', 'OK'),
      prisma.product.count({ where: { source: 'ONE_C', deletedAt: null } }),
      prisma.vehicleModel.count(),
    ]);
  const rate = await fx.getCurrentRate().catch(() => null);
  const view = (r: Awaited<ReturnType<typeof lastRun>>) =>
    r
      ? {
          id: r.id,
          status: r.status,
          startedAt: r.startedAt,
          finishedAt: r.finishedAt,
          counts: r.counts,
          error: r.error,
        }
      : null;
  return {
    enabled,
    connected: !!row,
    productsCount,
    vehicleModels,
    rate: rate
      ? { rate: rate.rate.toString(), source: rate.source, effectiveAt: rate.effectiveAt }
      : null,
    lastUpdatedAt: lastOkProducts?.finishedAt ?? null,
    runs: { products: view(lastProducts), vehicles: view(lastVehicles) },
    error: lastProducts?.status === 'FAILED' ? lastProducts.error : null,
  };
}

/** `catalog.1c` tekshiruvi: o'chiq → `OFF`; oxirgi muvaffaqiyatli sinxron 2 intervaldan eski → `WARN`. */
export async function onecHealth(now: Date) {
  if (!(await onecEnabled()) || !(await findActiveByKind('ONEC')))
    return { status: 'OFF' as const, code: 'DISABLED' };
  const interval = (await getSetting('onec.productsIntervalMin')) * 60_000;
  const ok = await lastRun('PRODUCTS', 'OK');
  if (!ok?.finishedAt || now.getTime() - ok.finishedAt.getTime() > 2 * interval)
    return { status: 'WARN' as const, code: 'ONEC_STALE' };
  return { status: 'OK' as const, code: 'OK' };
}
