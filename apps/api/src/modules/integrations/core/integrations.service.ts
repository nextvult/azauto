import type { IntegrationKind, IntegrationStatus } from '@azauto/shared';
import { Prisma, type Integration } from '../../../generated/prisma/client.js';
import { isUserActor, metaOfAny, SYSTEM_META, type ServiceActor } from '../../../lib/actor.js';
import { domainEvents } from '../../../lib/domainEvents.js';
import { AppError } from '../../../lib/errors.js';
import { logger } from '../../../lib/logger.js';
import { afterCommit, prisma, transaction, withTx, type Db, type Tx } from '../../../lib/prisma.js';
import { redis } from '../../../lib/redis.js';
import { z } from 'zod';
import { emitTo, rooms } from '../../../lib/socket.js';
import { writeAudit } from '../../audit/audit.service.js';
import '../integrations.events.js';
import { aadOf, decryptSecrets, encryptSecrets, isCurrentKey } from './secrets.js';

/** `Integration` (9.2.1): ulanishlar, maxfiy kalitlar (9.2.2), holat, xato. */

type Opts = { tx?: Tx };

export type IntegrationRow = Integration;

type SecretMeta = { isSet: true; last4?: string; updatedAt: string };

/** `last4` ko'rsatilmaydigan kalitlar (AI kaliti — manba: «brauzerga hech qachon qaytarilmaydi»). */
const NO_LAST4 = new Set([
  'apiKey',
  'password',
  'pin',
  'session',
  'appSecret',
  'secretKey',
  'key',
  'testKey',
]);
const NO_LAST4_KINDS = new Set<IntegrationKind>(['AI_CLAUDE']);

export function config<T extends Record<string, unknown> = Record<string, unknown>>(
  row: Pick<IntegrationRow, 'config'>,
): T {
  return (row.config ?? {}) as T;
}

/** API ko'rinishi: maxfiy qiymatlarsiz (faqat `isSet`, `last4`, `updatedAt`). */
export function toView(row: IntegrationRow) {
  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    externalId: row.externalId,
    parentId: row.parentId,
    status: row.status,
    config: config(row),
    secrets: (row.secretsMeta ?? {}) as Record<string, SecretMeta>,
    testMode: row.testMode,
    lastEventAt: row.lastEventAt,
    lastInboundAt: row.lastInboundAt,
    lastErrorAt: row.lastErrorAt,
    lastErrorCode: row.lastErrorCode,
    lastErrorText: row.lastErrorText,
    connectedAt: row.connectedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    version: row.version,
  };
}
export type IntegrationView = ReturnType<typeof toView>;

// --- O'qish ---

export async function findIntegration(id: string, db: Db = prisma): Promise<IntegrationRow | null> {
  return await db.integration.findFirst({ where: { id, deletedAt: null } });
}

export async function getIntegration(id: string, db: Db = prisma): Promise<IntegrationRow> {
  const row = await findIntegration(id, db);
  if (!row) throw new AppError('INTEGRATION_NOT_FOUND');
  return row;
}

/** Turi bo'yicha birinchi faol ulanish (global ulanishlar: bot, Eskiz, AI…). */
export async function findActiveByKind(
  kind: IntegrationKind,
  db: Db = prisma,
): Promise<IntegrationRow | null> {
  return await db.integration.findFirst({
    where: { kind, deletedAt: null, status: { not: 'DISABLED' } },
    orderBy: { createdAt: 'asc' },
  });
}

export async function listByKind(
  kind: IntegrationKind,
  db: Db = prisma,
): Promise<IntegrationRow[]> {
  return await db.integration.findMany({
    where: { kind, deletedAt: null },
    orderBy: { createdAt: 'asc' },
  });
}

export async function listIntegrations(kind?: IntegrationKind) {
  const rows = await prisma.integration.findMany({
    where: { deletedAt: null, ...(kind ? { kind } : {}) },
    orderBy: [{ kind: 'asc' }, { createdAt: 'asc' }],
  });
  return { items: rows.map(toView) };
}

// --- Kesh: webhook yo'lida ulanish (Redis 60 s, 9.2.3) ---

const CACHE_TTL_SEC = 60;
const DATE_FIELDS = [
  'lastEventAt',
  'lastInboundAt',
  'lastErrorAt',
  'connectedAt',
  'createdAt',
  'updatedAt',
  'deletedAt',
] as const;
const cacheKey = (id: string) => `integ:row:${id}`;

/** Webhook uchun: maxfiy qiymatsiz qator (Redis'ga ochiq kalit yozilmaydi). */
export async function getIntegrationCached(id: string): Promise<IntegrationRow | null> {
  // Ochiq webhook yo'lidagi `:id` — UUID bo'lmasa (masalan 36 ta `-`) bazaga bormaydi (aks holda
  // P2023 → 500).
  if (!z.uuid().safeParse(id).success) return null;
  const hit = await redis.get(cacheKey(id));
  if (hit) {
    if (hit === '-') return null;
    const r = JSON.parse(hit) as Record<string, unknown>;
    for (const k of DATE_FIELDS) if (typeof r[k] === 'string') r[k] = new Date(r[k]);
    return { ...(r as unknown as IntegrationRow), secretsEnc: null };
  }
  const row = await findIntegration(id);
  if (!row) {
    await redis.set(cacheKey(id), '-', 'EX', CACHE_TTL_SEC);
    return null;
  }
  await redis.set(cacheKey(id), JSON.stringify({ ...row, secretsEnc: null }), 'EX', CACHE_TTL_SEC);
  return { ...row, secretsEnc: null };
}

export async function invalidateIntegration(id: string): Promise<void> {
  await redis.del(cacheKey(id));
  secretCache.delete(id);
}

// --- Maxfiy kalitlar: ochilgani worker xotirasida 5 daqiqa (9.2.2) ---

const SECRET_TTL_MS = 5 * 60_000;
const secretCache = new Map<string, { at: number; enc: string; value: Record<string, string> }>();

/** Ochilgan maxfiy qiymatlar. AAD mos kelmasa (boshqa qatordan ko'chirilgan) — xato. */
export async function loadSecrets(
  idOrRow: string | Pick<IntegrationRow, 'id' | 'kind' | 'secretsEnc'>,
  db: Db = prisma,
): Promise<Record<string, string>> {
  const row =
    typeof idOrRow === 'string'
      ? await db.integration.findUnique({
          where: { id: idOrRow },
          select: { id: true, kind: true, secretsEnc: true },
        })
      : idOrRow.secretsEnc === null && typeof idOrRow === 'object'
        ? await db.integration.findUnique({
            where: { id: idOrRow.id },
            select: { id: true, kind: true, secretsEnc: true },
          })
        : idOrRow;
  if (!row?.secretsEnc) return {};
  const c = secretCache.get(row.id);
  if (c && c.enc === row.secretsEnc && Date.now() - c.at < SECRET_TTL_MS) return c.value;
  const value = decryptSecrets(row.secretsEnc, aadOf(row.id, row.kind));
  secretCache.set(row.id, { at: Date.now(), enc: row.secretsEnc, value });
  return value;
}

/** Bitta maxfiy qiymat; yo'q bo'lsa `INTEGRATION_SECRET_MISSING`. */
export async function requireSecret(
  row: Pick<IntegrationRow, 'id' | 'kind' | 'secretsEnc'>,
  name: string,
): Promise<string> {
  const v = (await loadSecrets(row))[name];
  if (!v) throw new AppError('INTEGRATION_SECRET_MISSING', { details: { name } });
  return v;
}

function metaFor(kind: IntegrationKind, name: string, value: string): SecretMeta {
  const hide = NO_LAST4.has(name) || NO_LAST4_KINDS.has(kind) || value.length < 12;
  return {
    isSet: true,
    ...(hide ? {} : { last4: value.slice(-4) }),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Maxfiy qiymatlarni yozish (tx ichida). `patch[name] = ''` — o'zgartirmaslik; `null` — o'chirish.
 * Auditga faqat `"[o'zgardi]"` yoziladi (0.8.2).
 */
export async function writeSecrets(
  tx: Tx,
  row: Pick<IntegrationRow, 'id' | 'kind' | 'secretsEnc' | 'secretsMeta'>,
  patch: Record<string, string | null>,
  actor: ServiceActor | null,
): Promise<string[]> {
  const current = row.secretsEnc ? decryptSecrets(row.secretsEnc, aadOf(row.id, row.kind)) : {};
  const meta = { ...((row.secretsMeta ?? {}) as Record<string, SecretMeta>) };
  const changed: string[] = [];
  for (const [name, value] of Object.entries(patch)) {
    if (value === '') continue;
    if (value === null) {
      if (name in current) {
        delete current[name];
        delete meta[name];
        changed.push(name);
      }
      continue;
    }
    if (current[name] === value) continue;
    current[name] = value;
    meta[name] = metaFor(row.kind, name, value);
    changed.push(name);
  }
  if (!changed.length) return [];
  const enc = Object.keys(current).length ? encryptSecrets(current, aadOf(row.id, row.kind)) : null;
  await tx.integration.update({
    where: { id: row.id },
    data: { secretsEnc: enc, secretsMeta: meta, version: { increment: 1 } },
  });
  secretCache.delete(row.id);
  await writeAudit(tx, actor ? metaOfAny(actor) : SYSTEM_META, {
    action: 'integration.secrets_updated',
    entityType: 'Integration',
    entityId: row.id,
    after: Object.fromEntries(changed.map((n) => [n, "[o'zgardi]"])),
  });
  return changed;
}

// --- Yaratish va o'zgartirish ---

export interface CreateIntegrationInput {
  kind: IntegrationKind;
  name: string;
  externalId?: string | null;
  parentId?: string | null;
  status?: IntegrationStatus;
  config?: Record<string, unknown>;
  secrets?: Record<string, string>;
  testMode?: boolean;
}

/** Ulanish qatori (tx ichida). `(kind, externalId)` band bo'lsa `INTEGRATION_EXISTS`. */
export async function createIntegration(
  input: CreateIntegrationInput,
  actor: ServiceActor,
  opts: Opts = {},
): Promise<IntegrationRow> {
  const run = async (tx: Tx) => {
    const created = await tx.integration.create({
      data: {
        kind: input.kind,
        name: input.name,
        externalId: input.externalId ?? null,
        parentId: input.parentId ?? null,
        status: input.status ?? 'CONNECTING',
        config: (input.config ?? {}) as Prisma.InputJsonValue,
        testMode: input.testMode ?? false,
        connectedAt: input.status === 'CONNECTED' ? new Date() : null,
        createdById: isUserActor(actor) ? actor.userId : null,
      },
    });
    await writeAudit(tx, metaOfAny(actor), {
      action: 'integration.connect',
      entityType: 'Integration',
      entityId: created.id,
      after: { kind: created.kind, name: created.name, externalId: created.externalId },
    });
    if (input.secrets && Object.keys(input.secrets).length) {
      await writeSecrets(tx, created, input.secrets, actor);
    }
    return await tx.integration.findUniqueOrThrow({ where: { id: created.id } });
  };
  try {
    return await withTx(opts.tx, run);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError('INTEGRATION_EXISTS');
    }
    throw err;
  }
}

export async function updateIntegration(
  id: string,
  patch: { name?: string; config?: Record<string, unknown>; testMode?: boolean; version: number },
  actor: ServiceActor,
) {
  return transaction(async (tx) => {
    const row = await getIntegration(id, tx);
    if (row.version !== patch.version) throw new AppError('CONFLICT');
    const nextConfig = patch.config ? { ...config(row), ...patch.config } : config(row);
    const updated = await tx.integration.update({
      where: { id },
      data: {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.testMode !== undefined ? { testMode: patch.testMode } : {}),
        config: nextConfig as Prisma.InputJsonValue,
        version: { increment: 1 },
      },
    });
    await writeAudit(tx, metaOfAny(actor), {
      action: 'integration.update',
      entityType: 'Integration',
      entityId: id,
      before: { name: row.name, testMode: row.testMode, config: config(row) },
      after: { name: updated.name, testMode: updated.testMode, config: nextConfig },
    });
    await invalidateIntegration(id);
    return toView(updated);
  });
}

/** Ochiq yo'l: maxfiy qiymatlarni almashtirish (`PUT …/secrets`). */
export async function putSecrets(
  id: string,
  patch: Record<string, string | null>,
  actor: ServiceActor,
) {
  return transaction(async (tx) => {
    const row = await getIntegration(id, tx);
    await writeSecrets(tx, row, patch, actor);
    await invalidateIntegration(id);
    return toView(await getIntegration(id, tx));
  });
}

/** `config` ni qisman yangilash (ichki, auditsiz — masalan token muddati). */
export async function patchConfig(
  id: string,
  patch: Record<string, unknown>,
  opts: Opts = {},
): Promise<void> {
  await withTx(opts.tx, async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Integration" WHERE id = ${id}::uuid FOR UPDATE`;
    const row = await getIntegration(id, tx);
    await tx.integration.update({
      where: { id },
      data: { config: { ...config(row), ...patch } as Prisma.InputJsonValue },
    });
  });
  await invalidateIntegration(id);
}

/**
 * Holatni o'zgartirish: `integration.status_changed` hodisasi va `admins` xonasiga
 * `integration.status` (9.2.1). Xato bo'lsa `lastError*` yoziladi (maxfiy qiymatsiz).
 */
export async function setStatus(
  id: string,
  to: IntegrationStatus,
  err?: { code: string; text?: string } | null,
  opts: Opts = {},
): Promise<void> {
  await withTx(opts.tx, async (tx) => {
    const row = await findIntegration(id, tx);
    if (!row) return;
    const data: Prisma.IntegrationUpdateInput = { status: to };
    if (to === 'CONNECTED' && !row.connectedAt) data.connectedAt = new Date();
    if (err) {
      data.lastErrorAt = new Date();
      data.lastErrorCode = err.code.slice(0, 100);
      data.lastErrorText = (err.text ?? err.code).slice(0, 500);
    }
    await tx.integration.update({ where: { id }, data });
    if (row.status !== to) {
      await domainEvents.emit(
        'integration.status_changed',
        { integrationId: id, kind: row.kind, from: row.status, to, errorCode: err?.code ?? null },
        { tx },
      );
      const payload = {
        integrationId: id,
        kind: row.kind,
        status: to,
        errorCode: err?.code ?? null,
      };
      afterOrNow(tx, () => emitTo(rooms.admins, 'integration.status', payload));
    }
  });
  await invalidateIntegration(id);
}

/** Xatoni qayd etish (holat o'zgarmaydi). */
export async function recordError(id: string, code: string, text?: string): Promise<void> {
  await prisma.integration
    .update({
      where: { id },
      data: {
        lastErrorAt: new Date(),
        lastErrorCode: code.slice(0, 100),
        lastErrorText: (text ?? code).slice(0, 500),
      },
    })
    .catch((e: unknown) => logger.warn({ err: e, id }, 'integratsiya xatosi yozilmadi'));
}

export async function touchEvent(id: string, inbound = false): Promise<void> {
  const now = new Date();
  await prisma.integration
    .update({
      where: { id },
      data: { lastEventAt: now, ...(inbound ? { lastInboundAt: now } : {}) },
    })
    .catch(() => undefined);
}

/** `transaction()` orqali ochilgan tx bo'lsa commit'dan keyin, aks holda darhol. */
function afterOrNow(tx: Tx, fn: () => void) {
  try {
    afterCommit(tx, fn);
  } catch {
    fn();
  }
}

/** Yumshoq o'chirish (uzish). Provayderdagi uzishni chaqiruvchi oldin bajaradi. */
export async function softDeleteIntegration(id: string, actor: ServiceActor, opts: Opts = {}) {
  await withTx(opts.tx, async (tx) => {
    const row = await getIntegration(id, tx);
    await tx.integration.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        status: 'DISABLED',
        secretsEnc: null,
        secretsMeta: {},
        version: { increment: 1 },
      },
    });
    // Bog'langan 2-modul akkauntlari o'chiriladi: yuborish → `INTEGRATION_DISABLED` (9.2.1).
    await tx.channelAccount.updateMany({
      where: { integrationId: id, deletedAt: null },
      data: { isActive: false },
    });
    await writeAudit(tx, metaOfAny(actor), {
      action: 'integration.disconnect',
      entityType: 'Integration',
      entityId: id,
      before: { kind: row.kind, name: row.name },
    });
  });
  await invalidateIntegration(id);
}

/** `pnpm secrets:rotate`: hamma qatorni joriy kalit bilan qayta shifrlaydi. */
export async function rotateAllSecrets(): Promise<{ rotated: number; total: number }> {
  const rows = await prisma.integration.findMany({
    where: { secretsEnc: { not: null } },
    select: { id: true, kind: true, secretsEnc: true },
  });
  let rotated = 0;
  for (const r of rows) {
    if (!r.secretsEnc || isCurrentKey(r.secretsEnc)) continue;
    const value = decryptSecrets(r.secretsEnc, aadOf(r.id, r.kind));
    await prisma.integration.update({
      where: { id: r.id },
      data: { secretsEnc: encryptSecrets(value, aadOf(r.id, r.kind)) },
    });
    secretCache.delete(r.id);
    rotated++;
  }
  return { rotated, total: rows.length };
}
