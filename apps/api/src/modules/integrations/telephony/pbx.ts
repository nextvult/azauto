import { randomBytes } from 'node:crypto';
import {
  commandResultBody,
  commandWaitQuery,
  hasPermission,
  normalizePhone,
  pbxCallIdBody,
  pbxCompletedBody,
  pbxConnectBody,
  pbxRingingBody,
  pbxRingListBody,
  pbxRouteBody,
  type Segment,
} from '@azauto/shared';
import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';
import { z } from 'zod';
import { SYSTEM_ACTOR, SYSTEM_META } from '../../../lib/actor.js';
import { AppError } from '../../../lib/errors.js';
import { prisma } from '../../../lib/prisma.js';
import { redis } from '../../../lib/redis.js';
import { emitTo, rooms } from '../../../lib/socket.js';
import { localDate } from '../../../lib/time.js';
import { actorOf } from '../../../middleware/auth.js';
import { requirePermission } from '../../../middleware/requirePermission.js';
import { validate, validated } from '../../../middleware/validate.js';
import { writeAudit } from '../../audit/audit.service.js';
import { findClientByPhone } from '../../clients/clients.service.js';
import { getCompanyTimezone, getSetting } from '../../settings/settings.service.js';
import { getWorkDay } from '../../staff/schedule.service.js';
import { enqueueIntegrationJob } from '../../../jobs/integrations.js';
import {
  config,
  createIntegration,
  getIntegrationCached,
  loadSecrets,
  toView,
  type IntegrationRow,
} from '../core/integrations.service.js';
import { registerIntegrationJob } from '../core/registry.js';
import { safeCompare, sha256Hex } from '../core/signature.js';
import { processCompletedCall, type CallReport } from './calls.service.js';
import { pushCommand, setCommandStatus, takeCommand } from './commands.js';
import { attachRecording } from './recording.js';

/** Ofis stansiyasi agenti (9.10.3). Hamma ulanishni agent boshlaydi. */

export interface PbxLine {
  number: string;
  segment: Segment;
  isWholesale: boolean;
}
export interface PbxConfig {
  allowedIps: string[];
  lines: PbxLine[];
  neverRingExtensions: string[];
}

export const PBX_CALL_JOB = '9.telephony.pbxCall';
const RING_TTL_SEC = 120;
const SEEN_KEY = (id: string) => `pbx:seen:${id}`;

const h = (fn: RequestHandler): RequestHandler => fn;

export function pbxConfig(row: IntegrationRow): PbxConfig {
  const c = config<Partial<PbxConfig>>(row);
  return {
    allowedIps: c.allowedIps ?? [],
    lines: c.lines ?? [],
    neverRingExtensions: c.neverRingExtensions ?? ['100'],
  };
}

function lineOf(cfg: PbxConfig, line?: string | null): { segment: Segment; isWholesale: boolean } {
  const l = line ? cfg.lines.find((x) => x.number === line) : undefined;
  return { segment: l?.segment ?? 'RETAIL', isWholesale: l?.isWholesale ?? false };
}

const normIp = (ip: string) => ip.replace(/^::ffff:/, '').trim();

// --- Admin: ulash ---

export const pbxAdminRouter = Router();
const connectReq = { body: pbxConnectBody };
pbxAdminRouter.post(
  '/pbx',
  requirePermission('integrations.manage'),
  validate(connectReq),
  h(async (req, res) => {
    const { body } = validated(req, connectReq);
    const agentKey = randomBytes(32).toString('base64url');
    const row = await createIntegration(
      {
        kind: 'PBX',
        name: body.name,
        status: 'CONNECTED',
        config: {
          allowedIps: body.allowedIps,
          lines: body.lines,
          neverRingExtensions: body.neverRingExtensions,
        },
        secrets: { agentKeyHash: sha256Hex(agentKey) },
      },
      actorOf(req),
    );
    // Kalit faqat shu javobda ko'rinadi (bazada xeshi).
    res.status(201).json({ ...toView(row), agentKey });
  }),
);

// --- Agent yo'llari: `/api/hooks/pbx/:id/*` ---

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      pbx?: { row: IntegrationRow; cfg: PbxConfig };
    }
  }
}

/** `X-Agent-Key` (SHA-256) va manba IP. Ulanish topilmasa — tanasiz 404; aks holda 401. */
async function agentAuth(req: Request, res: Response, next: NextFunction) {
  const id = String(req.params.id);
  const row = await getIntegrationCached(id);
  if (!row || row.kind !== 'PBX' || row.deletedAt || row.status === 'DISABLED') {
    res.status(404).end();
    return;
  }
  const cfg = pbxConfig(row);
  const key = req.get('x-agent-key') ?? '';
  const hash = (await loadSecrets(row)).agentKeyHash ?? '';
  const ipOk = cfg.allowedIps.map(normIp).includes(normIp(req.ip ?? ''));
  if (!key || !hash || !safeCompare(sha256Hex(key), hash) || !ipOk) {
    throw new AppError('WEBHOOK_SIGNATURE_INVALID');
  }
  await redis.set(SEEN_KEY(row.id), String(Date.now()), 'EX', 7 * 24 * 3600);
  req.pbx = { row, cfg };
  next();
}

const pbxOf = (req: Request) => {
  if (!req.pbx) throw new AppError('WEBHOOK_SIGNATURE_INVALID');
  return req.pbx;
};

async function usersByExtension(extensions: string[]) {
  if (!extensions.length) return [];
  return prisma.user.findMany({
    where: { extension: { in: extensions } },
    select: { id: true, extension: true, isActive: true, deletedAt: true, role: true, name: true },
  });
}

export const pbxHooksRouter = Router({ mergeParams: true });
const agent = Router({ mergeParams: true });
pbxHooksRouter.use('/:id', h(agentAuth), agent);

const ringingReq = { body: pbxRingingBody };
agent.post(
  '/ringing',
  validate(ringingReq),
  h(async (req, res) => {
    const { cfg } = pbxOf(req);
    const { body } = validated(req, ringingReq);
    const { segment } = lineOf(cfg, body.line);
    const p = normalizePhone(body.phone);
    const client = p ? await findClientByPhone(segment, p.e164) : null;
    const users = (await usersByExtension(body.extensions)).filter(
      (u) => u.isActive && !u.deletedAt,
    );
    const payload = {
      callId: body.callId,
      phone: p?.e164 ?? body.phone,
      clientId: client?.id ?? null,
      clientName: client?.name ?? null,
      line: body.line ?? null,
    };
    await redis.set(
      `pbx:ring:${body.callId}`,
      JSON.stringify({ ...payload, userIds: users.map((u) => u.id) }),
      'EX',
      RING_TTL_SEC,
    );
    if (users.length)
      emitTo(
        users.map((u) => rooms.user(u.id)),
        'telephony.ringing',
        payload,
      );
    res.json({ ok: true, notified: users.length });
  }),
);

const callIdReq = { body: pbxCallIdBody };
agent.post(
  '/ring-ended',
  validate(callIdReq),
  h(async (req, res) => {
    const { body } = validated(req, callIdReq);
    const raw = await redis.getdel(`pbx:ring:${body.callId}`);
    const userIds = raw ? (JSON.parse(raw) as { userIds: string[] }).userIds : [];
    if (userIds.length) {
      emitTo(
        userIds.map((u) => rooms.user(u)),
        'telephony.ring_ended',
        { callId: body.callId },
      );
    }
    res.json({ ok: true });
  }),
);

/** «Mas'ul avval jiringlaydi» (manba 1.7, 11.11). */
async function preferredExtension(
  segment: Segment,
  phone: string,
): Promise<{ preferExtension: string; preferSeconds: number } | null> {
  const p = normalizePhone(phone);
  if (!p) return null;
  const client = await findClientByPhone(segment, p.e164);
  if (!client?.ownerId) return null;
  const owner = await prisma.user.findUnique({
    where: { id: client.ownerId },
    select: { isActive: true, deletedAt: true, role: true, extension: true },
  });
  if (!owner?.isActive || owner.deletedAt || !owner.extension) return null;
  if (hasPermission(owner.role, 'clients.readAll')) return null;
  const today = localDate(new Date(), await getCompanyTimezone());
  if ((await getWorkDay(client.ownerId, today)).isDayOff) return null;
  return {
    preferExtension: owner.extension,
    preferSeconds: await getSetting('telephony.ownerFirstRingSec'),
  };
}

const routeReq = { body: pbxRouteBody };
agent.post(
  '/route',
  validate(routeReq),
  h(async (req, res) => {
    const { cfg } = pbxOf(req);
    const { body } = validated(req, routeReq);
    res.json((await preferredExtension(lineOf(cfg, body.line).segment, body.phone)) ?? {});
  }),
);

/** Jiringlash ro'yxati (9.10.3.1): faqat ishdagi xodimlar. */
export async function filterRingList(cfg: PbxConfig, extensions: string[]): Promise<string[]> {
  const users = await usersByExtension(extensions);
  const byExt = new Map(users.map((u) => [u.extension, u]));
  const today = localDate(new Date(), await getCompanyTimezone());
  const out: string[] = [];
  let staffLeft = 0;
  for (const ext of extensions) {
    if (cfg.neverRingExtensions.includes(ext)) continue;
    const u = byExt.get(ext);
    if (!u) {
      out.push(ext);
      continue;
    }
    if (!u.isActive || u.deletedAt) continue;
    if ((await getWorkDay(u.id, today)).isDayOff) continue;
    out.push(ext);
    staffLeft++;
  }
  return staffLeft ? out : extensions;
}

const ringListReq = { body: pbxRingListBody };
agent.post(
  '/ring-list',
  validate(ringListReq),
  h(async (req, res) => {
    const { row, cfg } = pbxOf(req);
    const { body } = validated(req, ringListReq);
    const result = await filterRingList(cfg, body.extensions);
    const key = `pbx:ringlist:${row.id}`;
    const prev = await redis.getset(key, JSON.stringify(result));
    if (prev !== null && prev !== JSON.stringify(result)) {
      await writeAudit(prisma, SYSTEM_META, {
        action: 'pbx.ring_list_changed',
        entityType: 'Integration',
        entityId: row.id,
        before: { extensions: JSON.parse(prev) as string[] },
        after: { extensions: result },
      });
    }
    res.json({ extensions: result });
  }),
);

/** Navbat ishi ma'lumoti (Date'lar satr ko'rinishida keladi). */
interface PbxCallJob {
  integrationId: string;
  report: Omit<CallReport, 'startedAt' | 'endedAt' | 'answeredAt'> & {
    startedAt: string;
    endedAt: string;
    answeredAt: string | null;
  };
}

export function registerPbxJobs(): void {
  registerIntegrationJob({
    name: PBX_CALL_JOB,
    attempts: 5,
    handler: async (data) => {
      const { report } = data as unknown as PbxCallJob;
      await processCompletedCall({
        ...report,
        startedAt: new Date(report.startedAt),
        endedAt: new Date(report.endedAt),
        answeredAt: report.answeredAt ? new Date(report.answeredAt) : null,
      });
    },
  });
}

const completedReq = { body: pbxCompletedBody };
agent.post(
  '/completed',
  validate(completedReq),
  h(async (req, res) => {
    const { row, cfg } = pbxOf(req);
    const { body } = validated(req, completedReq);
    const line = lineOf(cfg, body.line);
    const user = body.extension
      ? await prisma.user.findFirst({
          where: { extension: body.extension, deletedAt: null },
          select: { id: true },
        })
      : null;
    const answered = body.answered && body.talkSec > 0;
    const data: PbxCallJob = {
      integrationId: row.id,
      report: {
        source: 'PBX',
        externalId: body.callId,
        direction: body.direction,
        result: answered ? 'ANSWERED' : body.direction === 'IN' ? 'MISSED' : 'NO_ANSWER',
        phone: body.phone,
        segment: line.segment,
        isWholesaleLine: line.isWholesale,
        userId: user?.id ?? null,
        extension: body.extension ?? null,
        line: body.line ?? null,
        startedAt: body.startedAt.toISOString(),
        answeredAt: answered
          ? new Date(body.endedAt.getTime() - body.talkSec * 1000).toISOString()
          : null,
        endedAt: body.endedAt.toISOString(),
        talkSec: answered ? body.talkSec : 0,
        hasRecording: body.hasRecording,
      },
    };
    await enqueueIntegrationJob(PBX_CALL_JOB, data as unknown as Record<string, unknown>, {
      jobId: `pbx-${sha256Hex(`${row.id}|${body.callId}`).slice(0, 32)}`,
    });
    res.status(202).json({ accepted: true });
  }),
);

agent.put(
  '/recordings/:callId',
  h(async (req, res) => {
    const callId = z.string().min(1).max(100).parse(req.params.callId);
    const call = await prisma.call.findUnique({
      where: { source_externalId: { source: 'PBX', externalId: callId } },
      select: { id: true, clientId: true },
    });
    if (!call?.clientId) throw new AppError('CALL_NOT_FOUND');
    res.status(201).json(await attachRecording(req, call, SYSTEM_ACTOR));
  }),
);

const waitReq = { query: commandWaitQuery };
agent.get(
  '/commands',
  validate(waitReq),
  h(async (req, res) => {
    const { row } = pbxOf(req);
    const { query } = validated(req, waitReq);
    const cmd = await takeCommand(`pbx:cmd:${row.id}`, query.wait);
    if (!cmd) {
      res.status(204).end();
      return;
    }
    res.json(cmd);
  }),
);

const resultReq = { body: commandResultBody };
agent.post(
  '/commands/:cmdId/result',
  validate(resultReq),
  h(async (req, res) => {
    const { body } = validated(req, resultReq);
    const ok = await setCommandStatus(String(req.params.cmdId), body.status, body.error);
    if (!ok) throw new AppError('NOT_FOUND');
    res.json({ ok: true });
  }),
);

/** CRM'dan qo'ng'iroq (9.10.5, 3-yo'l): agent navbatiga, 30 s amal qiladi. */
export async function pushPbxDial(input: {
  userId: string;
  extension: string;
  phone: string;
  clientId?: string | null;
}) {
  const row = await prisma.integration.findFirst({
    where: { kind: 'PBX', deletedAt: null, status: { not: 'DISABLED' } },
    orderBy: { createdAt: 'asc' },
  });
  if (!row) throw new AppError('INTEGRATION_NOT_FOUND');
  return pushCommand(`pbx:cmd:${row.id}`, input, 30);
}

/** Holat: agent 5 daqiqadan beri so'rov yubormasa 🔴 (9.10.3). */
export async function pbxAgentHealth(now: Date) {
  const rows = await prisma.integration.findMany({
    where: { kind: 'PBX', deletedAt: null, status: { not: 'DISABLED' } },
    select: { id: true, name: true },
  });
  const out = [];
  for (const r of rows) {
    const seen = Number((await redis.get(SEEN_KEY(r.id))) ?? 0);
    const ok = seen > 0 && now.getTime() - seen < 5 * 60_000;
    out.push({
      subject: r.name,
      status: ok ? ('OK' as const) : ('CRIT' as const),
      code: ok ? 'PBX_AGENT_OK' : 'PBX_AGENT_OFFLINE',
    });
  }
  return out;
}
