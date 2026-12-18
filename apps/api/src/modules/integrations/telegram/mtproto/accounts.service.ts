import { normalizePhone, type Segment } from '@azauto/shared';
import type { ServiceActor } from '../../../../lib/actor.js';
import { AppError } from '../../../../lib/errors.js';
import { logger } from '../../../../lib/logger.js';
import { prisma, transaction } from '../../../../lib/prisma.js';
import { redis } from '../../../../lib/redis.js';
import { ensureChannelAccount } from '../../core/channelAccounts.js';
import {
  config,
  createIntegration,
  findActiveByKind,
  getIntegration,
  invalidateIntegration,
  loadSecrets,
  setStatus,
  softDeleteIntegration,
  toView,
  updateIntegration,
  writeSecrets,
  type IntegrationRow,
} from '../../core/integrations.service.js';
import { decryptSecrets, encryptSecrets } from '../../core/secrets.js';
import {
  createMtprotoClient,
  LOGGED_OUT_CODES,
  MtprotoError,
  type MtprotoClient,
  type TgUserInfo,
} from './client.js';
import { intakeTgUpdate, ownTelegramIds } from './inbound.js';
import { loadApiApp, rpc, tgConfig } from './shared.js';

/**
 * Telegram akkauntlarini ulash (9.5.3): API ilovasi, kod, 2 bosqichli parol, uzish, qayta
 * tekshirish. Vaqtinchalik sessiya va `phoneCodeHash` Redis'da 10 daqiqa, shifrlangan
 * (AAD = `tgauth:{integrationId}`). Parol saqlanmaydi va logga tushmaydi.
 */

export interface TelegramAccountConfig {
  phone: string;
  segment: Segment;
  userId?: string;
  username?: string | null;
  [k: string]: unknown;
}

const AUTH_TTL_SEC = 600;
const authKey = (id: string) => `tgauth:${id}`;
const authAad = (id: string) => `tgauth:${id}`;

async function saveAuth(id: string, v: { phoneCodeHash: string; session: string }) {
  await redis.set(authKey(id), encryptSecrets(v, authAad(id)), 'EX', AUTH_TTL_SEC);
}
async function loadAuth(id: string): Promise<{ phoneCodeHash: string; session: string }> {
  const raw = await redis.get(authKey(id));
  if (!raw) throw new AppError('TG_CODE_INVALID', { details: { reason: 'EXPIRED' } });
  const v = decryptSecrets(raw, authAad(id));
  return { phoneCodeHash: v.phoneCodeHash ?? '', session: v.session ?? '' };
}

/** Telegram RPC xatosi → API xatosi (9.5.3). */
export function toAppError(err: unknown): never {
  if (err instanceof AppError) throw err;
  const e = MtprotoError.from(err);
  if (!e) throw err;
  switch (e.code) {
    case 'EXTERNAL_BLOCKED':
      throw new AppError('INTEGRATION_VERIFY_FAILED', { details: { reason: 'BLOCKED' } });
    case 'PHONE_NUMBER_INVALID':
    case 'PHONE_NUMBER_BANNED':
    case 'PHONE_NUMBER_FLOOD':
      throw new AppError('TG_PHONE_INVALID', { details: { reason: e.code } });
    case 'PHONE_CODE_INVALID':
    case 'PHONE_CODE_EXPIRED':
    case 'PHONE_CODE_EMPTY':
      throw new AppError('TG_CODE_INVALID', { details: { reason: e.code } });
    case 'PASSWORD_HASH_INVALID':
      throw new AppError('TG_PASSWORD_INVALID');
    case 'FLOOD_WAIT':
      throw new AppError('TG_FLOOD_WAIT', {
        headers: { 'Retry-After': String(e.seconds ?? 60) },
        details: { retryAfter: e.seconds ?? 60 },
      });
    default:
      if (LOGGED_OUT_CODES.has(e.code)) throw new AppError('TG_ACCOUNT_LOGGED_OUT');
      throw new AppError('INTEGRATION_VERIFY_FAILED', { details: { reason: e.code } });
  }
}

async function withClient<T>(session: string, fn: (c: MtprotoClient) => Promise<T>): Promise<T> {
  const app = await loadApiApp();
  let c: MtprotoClient | null = null;
  try {
    c = await createMtprotoClient({ ...app, session });
    await c.connect();
    return await fn(c);
  } catch (err) {
    return toAppError(err);
  } finally {
    await c?.disconnect().catch(() => undefined);
  }
}

// --- 1-qadam: API ilovasi ---

export async function putApiApp(body: { apiId: number; apiHash: string }, actor: ServiceActor) {
  const existing = await findActiveByKind('TELEGRAM_API_APP');
  if (!existing) {
    const row = await createIntegration(
      {
        kind: 'TELEGRAM_API_APP',
        name: 'Telegram API',
        status: 'CONNECTED',
        secrets: { apiId: String(body.apiId), apiHash: body.apiHash },
      },
      actor,
    );
    return toView(row);
  }
  await transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Integration" WHERE id = ${existing.id}::uuid FOR UPDATE`;
    const row = await getIntegration(existing.id, tx);
    await writeSecrets(tx, row, { apiId: String(body.apiId), apiHash: body.apiHash }, actor);
  });
  await invalidateIntegration(existing.id);
  return toView(await getIntegration(existing.id));
}

// --- 2-qadam: raqam → kod ---

export async function startAccount(body: { phone: string; segment: Segment }, actor: ServiceActor) {
  const phone = normalizePhone(body.phone)?.e164;
  if (!phone) throw new AppError('TG_PHONE_INVALID');
  await loadApiApp();
  const rows = await prisma.integration.findMany({
    where: { kind: 'TELEGRAM_ACCOUNT', deletedAt: null },
  });
  const same = rows.find((r) => config<TelegramAccountConfig>(r).phone === phone);
  if (same && same.status === 'CONNECTED') throw new AppError('INTEGRATION_EXISTS');
  const row =
    same ??
    (await createIntegration(
      {
        kind: 'TELEGRAM_ACCOUNT',
        name: phone,
        status: 'CONNECTING',
        config: { phone, segment: body.segment } satisfies TelegramAccountConfig,
      },
      actor,
    ));
  if (same && config<TelegramAccountConfig>(same).segment !== body.segment) {
    await prisma.integration.update({
      where: { id: same.id },
      data: { config: { ...config(same), segment: body.segment } },
    });
    await invalidateIntegration(same.id);
  }
  const r = await withClient('', async (c) => {
    const sent = await c.sendCode(phone);
    return { ...sent, session: c.exportSession() };
  });
  await saveAuth(row.id, { phoneCodeHash: r.phoneCodeHash, session: r.session });
  if (row.status !== 'CONNECTING') await setStatus(row.id, 'CONNECTING');
  return { integration: toView(await getIntegration(row.id)), codeSent: true };
}

async function connectingRow(id: string): Promise<IntegrationRow> {
  const row = await getIntegration(id);
  if (row.kind !== 'TELEGRAM_ACCOUNT') throw new AppError('INTEGRATION_NOT_FOUND');
  return row;
}

// --- 3-qadam: kod; 4-qadam: parol ---

export async function submitCode(id: string, code: string, actor: ServiceActor) {
  const row = await connectingRow(id);
  const auth = await loadAuth(id);
  const phone = config<TelegramAccountConfig>(row).phone;
  const r = await withClient(auth.session, async (c) => {
    const res = await c.signIn({ phone, phoneCodeHash: auth.phoneCodeHash, code });
    return { res, session: c.exportSession() };
  });
  if ('needPassword' in r.res) {
    await saveAuth(id, { phoneCodeHash: auth.phoneCodeHash, session: r.session });
    return { needPassword: true as const, hint: r.res.hint };
  }
  return finalize(row, r.res.user, r.session, actor);
}

export async function submitPassword(id: string, password: string, actor: ServiceActor) {
  const row = await connectingRow(id);
  const auth = await loadAuth(id);
  const r = await withClient(auth.session, async (c) => {
    const res = await c.checkPassword(password);
    return { user: res.user, session: c.exportSession() };
  });
  return finalize(row, r.user, r.session, actor);
}

/** 5-qadam: sessiya shifrlanib saqlanadi, `CONNECTED`, `externalId`, 2-modul `ChannelAccount`. */
async function finalize(
  row: IntegrationRow,
  user: TgUserInfo,
  session: string,
  actor: ServiceActor,
) {
  const cfg = config<TelegramAccountConfig>(row);
  const other = await prisma.integration.findFirst({
    where: { kind: 'TELEGRAM_ACCOUNT', externalId: user.id, deletedAt: null, id: { not: row.id } },
    select: { id: true },
  });
  if (other) throw new AppError('INTEGRATION_EXISTS', { details: { integrationId: other.id } });
  const name = user.username ? `${cfg.phone} (@${user.username})` : cfg.phone;
  await transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Integration" WHERE id = ${row.id}::uuid FOR UPDATE`;
    const cur = await getIntegration(row.id, tx);
    await tx.integration.update({
      where: { id: row.id },
      data: {
        externalId: user.id,
        name,
        config: { ...cfg, userId: user.id, username: user.username ?? null },
      },
    });
    await writeSecrets(tx, cur, { session }, actor);
    await ensureChannelAccount(
      {
        channel: 'TELEGRAM',
        name,
        externalAccountId: user.id,
        segment: cfg.segment,
        integrationId: row.id,
        sourceName: `Telegram ${name}`,
      },
      actor,
      { tx },
    );
    await setStatus(row.id, 'CONNECTED', null, { tx });
  });
  await redis.del(authKey(row.id));
  await invalidateIntegration(row.id);
  return { needPassword: false as const, integration: toView(await getIntegration(row.id)) };
}

// --- Uzish, o'zgartirish, qayta tekshirish ---

/** Provayderda `auth.logOut` (xatosi uzishni to'xtatmaydi). */
export async function logOutAccount(row: IntegrationRow): Promise<void> {
  const session = (await loadSecrets(row.id)).session;
  await redis.del(authKey(row.id));
  if (!session) return;
  await withClient(session, (c) => c.logOut()).catch((err: unknown) =>
    logger.info({ err, integrationId: row.id }, 'Telegram logOut bajarilmadi'),
  );
}

export async function deleteAccount(id: string, actor: ServiceActor) {
  const row = await connectingRow(id);
  await logOutAccount(row);
  await softDeleteIntegration(row.id, actor);
}

export async function patchAccount(
  id: string,
  body: {
    name?: string | undefined;
    config?: Record<string, unknown> | undefined;
    version?: number | undefined;
  },
  actor: ServiceActor,
) {
  const row = await connectingRow(id);
  // `phone`, `userId` ulanishda belgilanadi; segment 2-modul `PATCH /channel-accounts/:id`da.
  const { phone: _p, userId: _u, segment: _s, ...rest } = body.config ?? {};
  return updateIntegration(
    id,
    {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.config ? { config: rest } : {}),
      version: body.version ?? row.version,
    },
    actor,
  );
}

/** «Suhbatni Telegram'dan qayta tekshirish» (9.5.4): oxirgi 100 xabar, takrorlar tashlanadi. */
export async function resyncClient(id: string, clientId: string) {
  const row = await connectingRow(id);
  if (row.status !== 'CONNECTED') throw new AppError('TG_ACCOUNT_LOGGED_OUT');
  const account = await prisma.channelAccount.findFirst({
    where: { channel: 'TELEGRAM', integrationId: row.id, deletedAt: null },
    select: { id: true },
  });
  if (!account) throw new AppError('CHANNEL_ACCOUNT_NOT_FOUND');
  const identity = await prisma.clientIdentity.findFirst({
    where: { clientId, channel: 'TELEGRAM', accountId: account.id },
    select: { externalId: true, username: true },
  });
  if (!identity) throw new AppError('CLIENT_NOT_FOUND', { details: { reason: 'NO_TELEGRAM' } });
  const r = await rpc(
    row.id,
    {
      op: 'history',
      peer: { userId: identity.externalId, username: identity.username },
      limit: 100,
    },
    tgConfig.rpcTimeoutMs,
  );
  if (r === 'OFFLINE' || r === 'TIMEOUT') {
    throw new AppError('INTEGRATION_NOT_CONNECTED', { details: { reason: `TG_WORKER_${r}` } });
  }
  const ctx = {
    integrationId: row.id,
    accountId: account.id,
    selfId: row.externalId ?? '',
    ownIds: await ownTelegramIds(),
  };
  let queued = 0;
  // Eskisidan yangisiga — chatdagi tartib saqlanadi.
  for (const m of [...r.messages].sort((a, b) => a.id - b.id)) {
    const x = await intakeTgUpdate(ctx, { kind: 'message', message: m });
    queued += x.inserted.length;
  }
  return { fetched: r.messages.length, queued };
}

/** «Ulanishni tekshirish»: sessiya bilan `getMe`. */
export async function verifyAccount(row: IntegrationRow) {
  const session = (await loadSecrets(row.id)).session;
  if (!session) return { ok: false as const, code: 'TG_ACCOUNT_LOGGED_OUT' };
  try {
    const me = await withClient(session, (c) => c.getMe());
    return { ok: true as const, details: { userId: me.id, username: me.username ?? null } };
  } catch (err) {
    return {
      ok: false as const,
      code: err instanceof AppError ? err.code : 'INTEGRATION_VERIFY_FAILED',
    };
  }
}
