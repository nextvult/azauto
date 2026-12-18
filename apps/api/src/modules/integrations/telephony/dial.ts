import {
  callResultBody,
  callsListQuery,
  dialBody,
  hasPermission,
  integrationIdParams,
  normalizePhone,
} from '@azauto/shared';
import { Router, type RequestHandler } from 'express';
import type { Actor } from '../../../lib/actor.js';
import { metaOf } from '../../../lib/actor.js';
import { AppError, validationError } from '../../../lib/errors.js';
import { prisma, transaction } from '../../../lib/prisma.js';
import { actorOf, authenticate } from '../../../middleware/auth.js';
import { requirePermission } from '../../../middleware/requirePermission.js';
import { validate, validated } from '../../../middleware/validate.js';
import { writeAudit } from '../../audit/audit.service.js';
import { recordClientEvent } from '../../clients/clients.service.js';
import { requireVisibleClient } from '../../conversations/inbox.service.js';
import {
  checkIntervention,
  recordIntervention,
  validateReason,
} from '../../conversations/interventions.service.js';
import { markConversationReplied } from '../../conversations/replied.js';
import { claimOnFirstReply } from '../../deals/ingest.service.js';
import { signFileUrl } from '../../files/files.service.js';
import { createTask } from '../../tasks/tasks.service.js';
import { activeDeviceOf, pushDeviceDial } from './devices.js';
import { pushPbxDial } from './pbx.js';

const h = (fn: RequestHandler): RequestHandler => fn;

// --- 9.10.5 CRM'dan qo'ng'iroq ---

export type DialResult =
  | { mode: 'DEVICE'; commandId: string }
  | { mode: 'SOFTPHONE'; uri: string }
  | { mode: 'PBX'; commandId: string };

export async function dial(
  actor: Actor,
  input: {
    clientId?: string | undefined;
    phone: string;
    via: 'AUTO' | 'DEVICE' | 'SOFTPHONE' | 'PBX';
    interventionReason?: { code: string; comment?: string | undefined } | undefined;
  },
): Promise<DialResult> {
  const phone = normalizePhone(input.phone);
  if (!phone) throw new AppError('TEL_PHONE_INVALID');
  if (input.clientId) {
    await requireVisibleClient(actor, input.clientId);
    const iv = await checkIntervention(actor, input.clientId);
    if (iv.required) {
      if (!input.interventionReason && !iv.givenToday) {
        throw new AppError('INTERVENTION_REASON_REQUIRED', {
          details: { ownerId: iv.ownerId },
        });
      }
      const reason = input.interventionReason
        ? await validateReason(input.interventionReason)
        : undefined;
      await recordIntervention({
        actor,
        clientId: input.clientId,
        kind: 'CALL',
        ...(reason ? { reason: { code: reason.code, comment: reason.comment ?? undefined } } : {}),
      });
    }
  }
  const user = await prisma.user.findUnique({
    where: { id: actor.userId },
    select: { extension: true },
  });
  const ext = user?.extension ?? null;
  const clientId = input.clientId ?? null;
  let result: DialResult;

  const viaDevice = async (): Promise<DialResult | null> => {
    const dev = await activeDeviceOf(actor.userId);
    if (!dev) return null;
    if (!dev.online) {
      if (ext && input.via === 'AUTO') return null;
      throw new AppError('TEL_DEVICE_OFFLINE');
    }
    const cmd = await pushDeviceDial(dev.id, { userId: actor.userId, phone: phone.e164, clientId });
    return { mode: 'DEVICE', commandId: cmd.id };
  };
  const softphone = (): DialResult => {
    if (!ext) throw new AppError('TEL_NO_EXTENSION');
    return { mode: 'SOFTPHONE', uri: `sip:${phone.e164}` };
  };

  if (input.via === 'PBX') {
    if (!ext) throw new AppError('TEL_NO_EXTENSION');
    // Stansiyaga milliy (9 xonali) raqam: +998XXXXXXXXX.
    if (!/^\+998\d{9}$/.test(phone.e164)) throw new AppError('TEL_PHONE_INVALID');
    const cmd = await pushPbxDial({
      userId: actor.userId,
      extension: ext,
      phone: phone.e164,
      clientId,
    });
    result = { mode: 'PBX', commandId: cmd.id };
  } else if (input.via === 'DEVICE') {
    result = (await viaDevice()) ?? throwOffline();
  } else if (input.via === 'SOFTPHONE') {
    result = softphone();
  } else {
    const dev = await activeDeviceOf(actor.userId);
    const preferDevice = dev && (actor.deviceType === 'MOBILE' || !ext);
    result = (preferDevice ? await viaDevice() : null) ?? softphone();
  }
  await writeAudit(prisma, metaOf(actor), {
    action: 'telephony.dial',
    entityType: 'Client',
    entityId: clientId,
    after: { mode: result.mode, phone: phone.e164 },
  });
  return result;
}

function throwOffline(): never {
  throw new AppError('TEL_DEVICE_OFFLINE');
}

export const dialRouter = Router();
const dialReq = { body: dialBody };
dialRouter.post(
  '/dial',
  requirePermission('telephony.dial'),
  validate(dialReq),
  h(async (req, res) => {
    const { body } = validated(req, dialReq);
    res.json(await dial(actorOf(req), body));
  }),
);

// --- 9.10.6 Qo'lda qo'ng'iroq natijasi ---

export const clientTelephonyRouter = Router();
const callResultReq = { params: integrationIdParams, body: callResultBody };
clientTelephonyRouter.post(
  '/:id/call-result',
  authenticate,
  requirePermission('telephony.dial'),
  validate(callResultReq),
  h(async (req, res) => {
    const actor = actorOf(req);
    const { params, body } = validated(req, callResultReq);
    const client = await requireVisibleClient(actor, params.id);
    const at = new Date();
    if (body.outcome === 'TALKED') {
      await transaction(async (tx) => {
        await claimOnFirstReply(client.id, actor.userId, { tx });
        await markConversationReplied(
          { clientId: client.id, userId: actor.userId, via: 'CALL', at },
          { tx },
        );
        await recordClientEvent(
          {
            clientId: client.id,
            actor,
            type: 'CALL_TALKED',
            data: { comment: body.comment ?? null },
          },
          { tx },
        );
      });
      res.json({ ok: true });
      return;
    }
    if (!body.nextContactAt) throw validationError({ nextContactAt: ['REQUIRED'] });
    const label = { NO_ANSWER: 'Javob bermadi', BUSY: 'Band', OTHER: 'Boshqa' }[body.outcome];
    const { task } = await createTask(
      {
        clientId: client.id,
        type: 'FOLLOW_UP',
        dueAt: body.nextContactAt,
        text: body.comment ? `${label}: ${body.comment}` : label,
      },
      actor,
    );
    res.status(201).json({ ok: true, taskId: task.id });
  }),
);

// --- 9.10.7 Qo'ng'iroqlar jurnali ---

function encodeCursor(startedAt: Date, id: string) {
  return Buffer.from(`${startedAt.toISOString()}|${id}`).toString('base64url');
}
function decodeCursor(c: string): { at: Date; id: string } {
  const [at, id] = Buffer.from(c, 'base64url').toString('utf8').split('|');
  const d = new Date(at ?? '');
  if (!id || Number.isNaN(d.getTime())) throw validationError({ cursor: ['INVALID'] });
  return { at: d, id };
}

async function visibilityWhere(actor: Actor) {
  if (hasPermission(actor.role, 'calls.readAll')) return {};
  const owned = await prisma.client.findMany({
    where: { ownerId: actor.userId, deletedAt: null },
    select: { id: true },
  });
  return {
    segment: actor.segment,
    OR: [{ userId: actor.userId }, { clientId: { in: owned.map((c) => c.id) } }],
  };
}

export const callsRouter = Router();
callsRouter.use(authenticate);
const listReq = { query: callsListQuery };
callsRouter.get(
  '/',
  validate(listReq),
  h(async (req, res) => {
    const actor = actorOf(req);
    const { query } = validated(req, listReq);
    const cur = query.cursor ? decodeCursor(query.cursor) : null;
    const rows = await prisma.call.findMany({
      where: {
        AND: [
          await visibilityWhere(actor),
          {
            ...(query.clientId ? { clientId: query.clientId } : {}),
            ...(query.userId ? { userId: query.userId } : {}),
            ...(query.direction ? { direction: query.direction } : {}),
            ...(query.result ? { result: query.result } : {}),
            ...(query.from || query.to
              ? {
                  startedAt: {
                    ...(query.from ? { gte: query.from } : {}),
                    ...(query.to ? { lt: query.to } : {}),
                  },
                }
              : {}),
          },
          cur
            ? {
                OR: [{ startedAt: { lt: cur.at } }, { startedAt: cur.at, id: { lt: cur.id } }],
              }
            : {},
        ],
      },
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
    });
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    res.json({
      items: page.map((c) => ({
        id: c.id,
        source: c.source,
        direction: c.direction,
        result: c.result,
        phone: c.phoneE164 ?? c.phoneRaw,
        isHidden: c.isHidden,
        clientId: c.clientId,
        userId: c.userId,
        extension: c.extension,
        line: c.line,
        startedAt: c.startedAt,
        endedAt: c.endedAt,
        talkSec: c.talkSec,
        recordingStatus: c.recordingStatus,
        hasRecording: !!c.recordingFileId,
        transcriptId: c.transcriptId,
      })),
      nextCursor: rows.length > query.limit && last ? encodeCursor(last.startedAt, last.id) : null,
    });
  }),
);

const idReq = { params: integrationIdParams };
callsRouter.get(
  '/:id/recording',
  validate(idReq),
  h(async (req, res) => {
    const actor = actorOf(req);
    const { params } = validated(req, idReq);
    const call = await prisma.call.findFirst({
      where: { AND: [{ id: params.id }, await visibilityWhere(actor)] },
      select: { recordingFileId: true },
    });
    if (!call) throw new AppError('CALL_NOT_FOUND');
    if (!call.recordingFileId) throw new AppError('FILE_NOT_FOUND');
    res.json({ url: await signFileUrl(call.recordingFileId, actor, { ttlSec: 15 * 60 }) });
  }),
);
