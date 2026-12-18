import { randomBytes, randomInt } from 'node:crypto';
import {
  commandWaitQuery,
  deviceAckBody,
  deviceCallsBody,
  deviceHeartbeatBody,
  devicePairBody,
  integrationIdParams,
  pairingCodeBody,
  type Segment,
} from '@azauto/shared';
import express, {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';
import { metaOf, SYSTEM_META, type SystemActor } from '../../../lib/actor.js';
import { domainEvents } from '../../../lib/domainEvents.js';
import { AppError } from '../../../lib/errors.js';
import { prisma } from '../../../lib/prisma.js';
import { redis } from '../../../lib/redis.js';
import { actorOf } from '../../../middleware/auth.js';
import { requirePermission } from '../../../middleware/requirePermission.js';
import { validate, validated } from '../../../middleware/validate.js';
import { writeAudit } from '../../audit/audit.service.js';
import { sha256Hex } from '../core/signature.js';
import { processCompletedCall } from './calls.service.js';
import { pushCommand, setCommandStatus, takeCommand } from './commands.js';
import { attachRecording } from './recording.js';

/** Android SIM ilovasi (9.10.4): ulash, qurilma tokeni, qo'ng'iroqlar, buyruqlar. */

const CODE_TTL_MS = 15 * 60_000;
const IP_FAIL_LIMIT = 10;
const GLOBAL_FAIL_LIMIT = 100;
const BLOCK_SEC = 15 * 60;
const AUTH_CACHE_SEC = 60;
const DEVICE_CMD_TTL_SEC = 45;
const ALIVE_SEC = 120;

const h = (fn: RequestHandler): RequestHandler => fn;
const authKey = (tokenHash: string) => `dev:auth:${tokenHash}`;
const aliveKey = (deviceId: string) => `dev:alive:${deviceId}`;
export const deviceCmdKey = (deviceId: string) => `dev:cmd:${deviceId}`;

export interface DeviceCtx {
  id: string;
  userId: string;
  line: string;
  segment: Segment;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      device?: DeviceCtx;
    }
  }
}

// --- Admin: ulash kodi, ro'yxat, ajratish ---

export const devicesAdminRouter = Router();
const pairingReq = { body: pairingCodeBody };
devicesAdminRouter.post(
  '/devices/pairing-codes',
  requirePermission('telephony.devices.manage'),
  validate(pairingReq),
  h(async (req, res) => {
    const actor = actorOf(req);
    const { body } = validated(req, pairingReq);
    const user = await prisma.user.findUnique({
      where: { id: body.userId },
      select: { isActive: true, deletedAt: true },
    });
    if (!user?.isActive || user.deletedAt) throw new AppError('TEL_USER_INACTIVE');
    const expiresAt = new Date(Date.now() + CODE_TTL_MS);
    for (let i = 0; i < 5; i++) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      const codeHash = sha256Hex(code);
      // Eskirgan/ishlatilgan kodning xeshi yangi kodga xalaqit bermaydi.
      await prisma.phonePairingCode.deleteMany({
        where: {
          codeHash,
          OR: [
            { usedAt: { not: null } },
            { revokedAt: { not: null } },
            { expiresAt: { lt: new Date() } },
          ],
        },
      });
      const created = await prisma.phonePairingCode
        .create({
          data: {
            codeHash,
            userId: body.userId,
            line: body.line,
            segment: body.segment,
            createdById: actor.userId,
            expiresAt,
          },
        })
        .catch((err: unknown) => {
          if ((err as { code?: string }).code === 'P2002') return null;
          throw err;
        });
      if (created) {
        res.status(201).json({ code, expiresAt });
        return;
      }
    }
    throw new AppError('CONFLICT');
  }),
);

devicesAdminRouter.get(
  '/devices',
  requirePermission('telephony.devices.manage'),
  h(async (_req, res) => {
    const rows = await prisma.phoneDevice.findMany({
      where: { revokedAt: null },
      orderBy: { pairedAt: 'desc' },
    });
    const users = await prisma.user.findMany({
      where: { id: { in: rows.map((r) => r.userId) } },
      select: { id: true, name: true },
    });
    const names = new Map(users.map((u) => [u.id, u.name]));
    res.json({
      items: rows.map((r) => ({
        id: r.id,
        userId: r.userId,
        userName: names.get(r.userId) ?? null,
        line: r.line,
        segment: r.segment,
        model: r.model,
        appVersion: r.appVersion,
        pairedAt: r.pairedAt,
        lastSeenAt: r.lastSeenAt,
      })),
    });
  }),
);

const idReq = { params: integrationIdParams };
devicesAdminRouter.delete(
  '/devices/:id',
  requirePermission('telephony.devices.manage'),
  validate(idReq),
  h(async (req, res) => {
    const { params } = validated(req, idReq);
    const actor = actorOf(req);
    const dev = await prisma.phoneDevice.findUnique({ where: { id: params.id } });
    if (!dev || dev.revokedAt) throw new AppError('DEVICE_NOT_FOUND');
    await revokeDevice(dev.id, dev.tokenHash);
    await writeAudit(prisma, metaOf(actor), {
      action: 'telephony.device_revoked',
      entityType: 'PhoneDevice',
      entityId: dev.id,
      after: { userId: dev.userId, line: dev.line },
    });
    res.status(204).end();
  }),
);

async function revokeDevice(id: string, tokenHash: string) {
  await prisma.phoneDevice.updateMany({
    where: { id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await redis.del(authKey(tokenHash), aliveKey(id), deviceCmdKey(id));
}

// --- Ilova yo'llari: `/api/device/v1` ---

export const deviceRouter = Router();
deviceRouter.use(express.json({ limit: '1mb' }));

/** Kod tanlab topishdan himoya (9.10.4): IP bo'yicha 10, jami 100 xato / 15 daqiqa. */
async function pairingFailure(ip: string): Promise<never> {
  const ipKey = `tel:pair:fail:ip:${ip}`;
  const [[, ipN], [, allN]] = (await redis
    .multi()
    .incr(ipKey)
    .incr('tel:pair:fail:all')
    .exec()) as [[null, number], [null, number]];
  if (ipN === 1) await redis.expire(ipKey, BLOCK_SEC);
  if (allN === 1) await redis.expire('tel:pair:fail:all', BLOCK_SEC);
  if (allN >= GLOBAL_FAIL_LIMIT) {
    await redis.set('tel:pair:locked', '1', 'EX', BLOCK_SEC);
    await prisma.phonePairingCode.updateMany({
      where: { usedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    throw new AppError('TEL_PAIRING_LOCKED');
  }
  if (ipN >= IP_FAIL_LIMIT) throw new AppError('TEL_PAIRING_BLOCKED');
  throw new AppError('TEL_PAIRING_CODE_INVALID');
}

const pairReq = { body: devicePairBody };
deviceRouter.post(
  '/pair',
  validate(pairReq),
  h(async (req, res) => {
    const ip = req.ip ?? 'unknown';
    if (await redis.exists('tel:pair:locked')) throw new AppError('TEL_PAIRING_LOCKED');
    if (Number((await redis.get(`tel:pair:fail:ip:${ip}`)) ?? 0) >= IP_FAIL_LIMIT)
      throw new AppError('TEL_PAIRING_BLOCKED');
    const { body } = validated(req, pairReq);
    const code = await prisma.phonePairingCode.findUnique({
      where: { codeHash: sha256Hex(body.code) },
    });
    if (!code || code.usedAt || code.revokedAt || code.expiresAt < new Date())
      return pairingFailure(ip);
    // Bir marta: parallel so'rovdan faqat bittasi kodni oladi.
    const taken = await prisma.phonePairingCode.updateMany({
      where: { id: code.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (taken.count !== 1) return pairingFailure(ip);
    const user = await prisma.user.findUnique({
      where: { id: code.userId },
      select: { name: true, isActive: true, deletedAt: true },
    });
    if (!user?.isActive || user.deletedAt) throw new AppError('TEL_USER_INACTIVE');
    const token = randomBytes(32).toString('base64url');
    const dev = await prisma.phoneDevice.create({
      data: {
        userId: code.userId,
        line: code.line,
        segment: code.segment,
        model: body.deviceModel ?? null,
        appVersion: body.appVersion ?? null,
        tokenHash: sha256Hex(token),
        pairedById: code.createdById,
        lastSeenAt: new Date(),
      },
    });
    await redis.set(aliveKey(dev.id), '1', 'EX', ALIVE_SEC);
    await writeAudit(prisma, SYSTEM_META, {
      action: 'telephony.device_paired',
      entityType: 'PhoneDevice',
      entityId: dev.id,
      after: { userId: dev.userId, line: dev.line, model: dev.model },
    });
    res.status(201).json({
      deviceToken: token,
      user: { name: user.name },
      line: dev.line,
      segment: dev.segment,
    });
  }),
);

/** `Authorization: Device <token>`; qurilma va egasi faol (Redis keshi 60 s). */
async function deviceAuth(req: Request, _res: Response, next: NextFunction) {
  const m = /^Device\s+(\S+)$/.exec(req.get('authorization') ?? '');
  if (!m?.[1]) throw new AppError('DEVICE_REVOKED');
  const tokenHash = sha256Hex(m[1]);
  const cached = await redis.get(authKey(tokenHash));
  let ctx: DeviceCtx | null;
  if (cached) {
    ctx = cached === '-' ? null : (JSON.parse(cached) as DeviceCtx);
  } else {
    const dev = await prisma.phoneDevice.findUnique({ where: { tokenHash } });
    const user = dev
      ? await prisma.user.findUnique({
          where: { id: dev.userId },
          select: { isActive: true, deletedAt: true },
        })
      : null;
    ctx =
      dev && !dev.revokedAt && user?.isActive && !user.deletedAt
        ? { id: dev.id, userId: dev.userId, line: dev.line, segment: dev.segment }
        : null;
    await redis.set(authKey(tokenHash), ctx ? JSON.stringify(ctx) : '-', 'EX', AUTH_CACHE_SEC);
  }
  if (!ctx) throw new AppError('DEVICE_REVOKED');
  await redis.set(aliveKey(ctx.id), '1', 'EX', ALIVE_SEC);
  req.device = ctx;
  next();
}

const deviceOf = (req: Request): DeviceCtx => {
  if (!req.device) throw new AppError('DEVICE_REVOKED');
  return req.device;
};

const authed = Router();
deviceRouter.use(h(deviceAuth), authed);

const callsReq = { body: deviceCallsBody };
authed.post(
  '/calls',
  validate(callsReq),
  h(async (req, res) => {
    const dev = deviceOf(req);
    const { body } = validated(req, callsReq);
    const items: Array<{ deviceCallId: string; status: 'accepted' | 'duplicate' }> = [];
    for (const it of body.items) {
      const talked = it.durationSec > 0 && (it.type === 'IN' || it.type === 'OUT');
      const direction = it.type === 'OUT' ? 'OUT' : 'IN';
      const r = await processCompletedCall({
        source: 'SIM_APP',
        externalId: `${dev.id}:${it.deviceCallId}`,
        direction,
        result: talked ? 'ANSWERED' : direction === 'OUT' ? 'NO_ANSWER' : 'MISSED',
        phone: it.phone,
        segment: dev.segment,
        isWholesaleLine: dev.segment === 'WHOLESALE',
        userId: dev.userId,
        deviceId: dev.id,
        line: dev.line,
        startedAt: it.startedAt,
        answeredAt: talked ? it.startedAt : null,
        endedAt: new Date(it.startedAt.getTime() + it.durationSec * 1000),
        talkSec: talked ? it.durationSec : 0,
      });
      items.push({
        deviceCallId: it.deviceCallId,
        status: r.status === 'duplicate' ? 'duplicate' : 'accepted',
      });
    }
    res.json({ items });
  }),
);

authed.put(
  '/calls/:deviceCallId/recording',
  h(async (req, res) => {
    const dev = deviceOf(req);
    const deviceCallId = String(req.params.deviceCallId).slice(0, 100);
    const call = await prisma.call.findUnique({
      where: {
        source_externalId: { source: 'SIM_APP', externalId: `${dev.id}:${deviceCallId}` },
      },
      select: { id: true, clientId: true },
    });
    if (!call) {
      const foreign = await prisma.call.findFirst({
        where: { source: 'SIM_APP', externalId: { endsWith: `:${deviceCallId}` } },
        select: { id: true },
      });
      throw new AppError(foreign ? 'DEVICE_CALL_FOREIGN' : 'CALL_NOT_FOUND');
    }
    if (!call.clientId) throw new AppError('CALL_NOT_FOUND');
    const actor: SystemActor = { type: 'SYSTEM', userId: dev.userId };
    res.status(201).json(await attachRecording(req, call, actor));
  }),
);

const waitReq = { query: commandWaitQuery };
authed.get(
  '/commands',
  validate(waitReq),
  h(async (req, res) => {
    const dev = deviceOf(req);
    const { query } = validated(req, waitReq);
    const cmd = await takeCommand(deviceCmdKey(dev.id), query.wait);
    if (!cmd) {
      res.status(204).end();
      return;
    }
    res.json(cmd);
  }),
);

const ackReq = { body: deviceAckBody };
authed.post(
  '/commands/:id/ack',
  validate(ackReq),
  h(async (req, res) => {
    const { body } = validated(req, ackReq);
    const ok = await setCommandStatus(String(req.params.id), body.status, body.error);
    if (!ok) throw new AppError('NOT_FOUND');
    res.json({ ok: true });
  }),
);

const hbReq = { body: deviceHeartbeatBody };
authed.post(
  '/heartbeat',
  validate(hbReq),
  h(async (req, res) => {
    const dev = deviceOf(req);
    const { body } = validated(req, hbReq);
    // `lastSeenAt` daqiqada ko'pi bilan bir marta yoziladi.
    if (await redis.set(`dev:seen:${dev.id}`, '1', 'EX', 60, 'NX')) {
      await prisma.phoneDevice.update({ where: { id: dev.id }, data: { lastSeenAt: new Date() } });
    }
    await redis.set(`dev:hb:${dev.id}`, JSON.stringify(body), 'EX', 24 * 3600);
    res.json({ ok: true });
  }),
);

authed.delete(
  '/self',
  h(async (req, res) => {
    const dev = deviceOf(req);
    const row = await prisma.phoneDevice.findUnique({ where: { id: dev.id } });
    if (row) await revokeDevice(row.id, row.tokenHash);
    await writeAudit(prisma, SYSTEM_META, {
      action: 'telephony.device_revoked',
      entityType: 'PhoneDevice',
      entityId: dev.id,
      after: { by: 'device' },
    });
    res.status(204).end();
  }),
);

// --- Boshqa servislar uchun ---

export async function activeDeviceOf(userId: string) {
  const dev = await prisma.phoneDevice.findFirst({
    where: { userId, revokedAt: null },
    orderBy: { pairedAt: 'desc' },
  });
  if (!dev) return null;
  return { ...dev, online: (await redis.exists(aliveKey(dev.id))) === 1 };
}

export function pushDeviceDial(
  deviceId: string,
  input: { userId: string; phone: string; clientId?: string | null },
) {
  return pushCommand(deviceCmdKey(deviceId), input, DEVICE_CMD_TTL_SEC);
}

/** Xodim o'zgarsa yoki o'chirilsa — qurilma keshi bekor (9.10.4). */
export function registerDeviceListeners(): void {
  const drop = async (userId: string) => {
    const devs = await prisma.phoneDevice.findMany({
      where: { userId },
      select: { tokenHash: true },
    });
    if (devs.length) await redis.del(...devs.map((d) => authKey(d.tokenHash)));
  };
  domainEvents.on('user.updated', (p) => drop(p.userId), { id: '9.telephony.device_user_updated' });
  domainEvents.on('user.deleted', (p) => drop(p.userId), { id: '9.telephony.device_user_deleted' });
}

/** Holat: ish vaqtida qurilma 30 daqiqadan beri aloqada emas → 🟡 (9.10.4). */
export async function devicesHealth(now: Date, offlineMinutes: number) {
  const rows = await prisma.phoneDevice.findMany({
    where: { revokedAt: null },
    select: { id: true, userId: true, line: true, lastSeenAt: true },
  });
  return rows
    .filter(
      (r) => !r.lastSeenAt || now.getTime() - r.lastSeenAt.getTime() > offlineMinutes * 60_000,
    )
    .map((r) => ({
      subject: r.line,
      status: 'WARN' as const,
      code: 'DEVICE_OFFLINE',
      params: { userId: r.userId, deviceId: r.id },
    }));
}
