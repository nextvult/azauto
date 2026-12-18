import { Router, type RequestHandler } from 'express';
import { monitorIgnoreBody } from '@azauto/shared';
import { actorOf, authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validate, validated } from '../../middleware/validate.js';
import { enqueueMonitorNow } from './monitor.jobs.js';
import { getStatus, getSummary, listCleanup, setIgnored } from './monitor.service.js';

/** `/api/v1/system` (7.7.8, 7.11.3). */

const h = (fn: RequestHandler): RequestHandler => fn;
const ignoreRequest = { body: monitorIgnoreBody };

export const systemRouter = Router();
systemRouter.use(authenticate);

systemRouter.get(
  '/status',
  requirePermission('monitor.read'),
  h(async (_req, res) => {
    res.json(await getStatus());
  }),
);

systemRouter.get(
  '/status/summary',
  requirePermission('monitor.read'),
  h(async (_req, res) => {
    res.json(await getSummary());
  }),
);

systemRouter.post(
  '/status/check',
  requirePermission('monitor.manage'),
  h(async (_req, res) => {
    await enqueueMonitorNow();
    res.status(202).json({ queued: true });
  }),
);

systemRouter.put(
  '/status/ignore',
  requirePermission('monitor.manage'),
  validate(ignoreRequest),
  h(async (req, res) => {
    const { body } = validated(req, ignoreRequest);
    res.json(await setIgnored(actorOf(req), body));
  }),
);

systemRouter.get(
  '/cleanup',
  requirePermission('monitor.read'),
  h(async (_req, res) => {
    res.json(await listCleanup());
  }),
);
