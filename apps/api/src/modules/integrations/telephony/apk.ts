import { Router, type RequestHandler } from 'express';
import { APK_APPS } from '@azauto/shared';
import { z } from 'zod';
import { metaOf } from '../../../lib/actor.js';
import { AppError } from '../../../lib/errors.js';
import { prisma } from '../../../lib/prisma.js';
import { actorOf } from '../../../middleware/auth.js';
import { requirePermission } from '../../../middleware/requirePermission.js';
import { validate, validated } from '../../../middleware/validate.js';
import { writeAudit } from '../../audit/audit.service.js';
import { createFileFromStream, signFileUrl } from '../../files/files.service.js';
import { readMultipartFile } from './recording.js';

/**
 * Ilova APK fayllari (9.10.4, 9.19): `files` servisida `purpose = APK`, ochiq havola emas.
 * `:app` — ilova nomi (9.19, 9.23): `sim-phone` — SIM ilova, `crm-shell` — Android CRM qobig'i.
 */

const APK_MAX_BYTES = 200 * 1024 * 1024;
const appParams = z.object({ app: z.enum(APK_APPS) });
const h = (fn: RequestHandler): RequestHandler => fn;

async function latestApk(app: string) {
  return prisma.file.findFirst({
    where: { purpose: 'APK', deletedAt: null, meta: { path: ['app'], equals: app } },
    orderBy: { createdAt: 'desc' },
    select: { id: true, originalName: true, sizeBytes: true, createdAt: true },
  });
}

export const apkAdminRouter = Router();
const putReq = { params: appParams };
apkAdminRouter.put(
  '/apps/:app/apk',
  requirePermission('integrations.manage'),
  validate(putReq),
  h(async (req, res) => {
    const actor = actorOf(req);
    const { params } = validated(req, putReq);
    const file = await readMultipartFile(req, (stream, filename) =>
      createFileFromStream({
        stream: stream as never,
        name: filename.endsWith('.apk') ? filename : `${params.app}.apk`,
        purpose: 'APK',
        maxBytes: APK_MAX_BYTES,
        ownerType: 'App',
        actor,
      }),
    );
    await prisma.file.update({ where: { id: file.id }, data: { meta: { app: params.app } } });
    await writeAudit(prisma, metaOf(actor), {
      action: 'integration.apk_uploaded',
      entityType: 'File',
      entityId: file.id,
      after: { app: params.app, size: file.size },
    });
    res.status(201).json({ id: file.id, name: file.name, size: file.size });
  }),
);

export const apkRouter = Router();
apkRouter.get(
  '/app/apk',
  requirePermission('telephony.devices.manage'),
  h(async (req, res) => {
    const f = await latestApk('sim-phone');
    if (!f) throw new AppError('TEL_APK_NOT_BUILT');
    res.json({
      name: f.originalName,
      size: Number(f.sizeBytes),
      uploadedAt: f.createdAt,
      url: await signFileUrl(f.id, actorOf(req), { ttlSec: 15 * 60 }),
    });
  }),
);
