import { Router, type RequestHandler } from 'express';
import { backupsQuery } from '@azauto/shared';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { actorOf, authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validate, validated } from '../../middleware/validate.js';
import { metaOf } from '../../lib/actor.js';
import {
  backupStatus,
  createDownloadLink,
  listBackups,
  openDownload,
  requestManualBackup,
  consumeDownloadToken,
} from './backup.service.js';

/** `/api/v1/backups` (7.8.8). */

const h = (fn: RequestHandler): RequestHandler => fn;
const idRequest = { params: z.object({ id: z.uuid() }) };
const downloadRequest = {
  params: z.object({ id: z.uuid() }),
  query: z.object({ t: z.string().max(500).optional() }),
};

export const backupsRouter = Router();

/**
 * Yuklab olish: `Authorization` bilan (`backup.download`) yoki `POST …/download-link` bergan
 * 5 daqiqalik, bir martalik imzolangan havola bilan (brauzer `<a href>` sarlavha yubora olmaydi).
 * Havolada xodim faolligi va ruxsati qayta tekshiriladi. Har yuklash auditda.
 */
backupsRouter.get(
  '/:id/download',
  (req, _res, next) => (typeof req.query.t === 'string' ? next() : next('route')),
  validate(downloadRequest),
  h(async (req, res) => {
    const { params, query } = validated(req, downloadRequest);
    const userId = await consumeDownloadToken(params.id, query.t ?? '');
    if (!userId) throw new AppError('FORBIDDEN');
    const f = await openDownload(params.id, {
      actorId: userId,
      ip: req.ip ?? null,
      requestId: req.requestId ?? null,
    });
    send(res, f);
  }),
);

backupsRouter.use(authenticate);

function send(
  res: Parameters<RequestHandler>[1],
  f: { stream: NodeJS.ReadableStream; fileName: string; size: number },
) {
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Length', String(f.size));
  res.setHeader('Content-Disposition', `attachment; filename="${f.fileName}"`);
  res.setHeader('Cache-Control', 'no-store');
  f.stream.pipe(res);
}

backupsRouter.get(
  '/:id/download',
  requirePermission('backup.download'),
  validate(idRequest),
  h(async (req, res) => {
    const { params } = validated(req, idRequest);
    const actor = actorOf(req);
    const f = await openDownload(params.id, { ...metaOf(actor), actorId: actor.userId });
    send(res, f);
  }),
);

backupsRouter.post(
  '/:id/download-link',
  requirePermission('backup.download'),
  validate(idRequest),
  h(async (req, res) => {
    const { params } = validated(req, idRequest);
    res.json(await createDownloadLink(actorOf(req), params.id));
  }),
);

backupsRouter.get(
  '/status',
  requirePermission('backup.read'),
  h(async (_req, res) => {
    res.json(await backupStatus());
  }),
);

backupsRouter.get(
  '/',
  requirePermission('backup.read'),
  validate({ query: backupsQuery }),
  h(async (req, res) => {
    const { query } = validated(req, { query: backupsQuery });
    res.json(await listBackups(query));
  }),
);

backupsRouter.post(
  '/run',
  requirePermission('backup.run'),
  h(async (req, res) => {
    res.status(202).json(await requestManualBackup(actorOf(req)));
  }),
);
