import { Router, type RequestHandler } from 'express';
import { AppError } from '../../lib/errors.js';
import { actorOf, authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validate, validated } from '../../middleware/validate.js';
import { writeAudit } from '../audit/audit.service.js';
import { metaOf } from '../../lib/actor.js';
import { prisma } from '../../lib/prisma.js';
import { enqueueRebuild } from './analytics.jobs.js';
import * as s from './analytics.schemas.js';
import { getAnalytics } from './analytics.service.js';

/** `GET /api/v1/analytics`, `POST /api/v1/analytics/rebuild` (7.16). */

const h = (fn: RequestHandler): RequestHandler => fn;

export const analyticsRouter = Router();
analyticsRouter.use(authenticate);

analyticsRouter.get(
  '/',
  requirePermission('analytics.read'),
  validate(s.analyticsRequest),
  h(async (req, res) => {
    const { query } = validated(req, s.analyticsRequest);
    res.json(await getAnalytics(actorOf(req), query));
  }),
);

analyticsRouter.post(
  '/rebuild',
  requirePermission('analytics.manage'),
  validate(s.rebuildRequest),
  h(async (req, res) => {
    const { body } = validated(req, s.rebuildRequest);
    if ((body.from && body.to && body.from > body.to) || !body.from !== !body.to) {
      throw new AppError('ANALYTICS_RANGE_INVALID');
    }
    await enqueueRebuild(body);
    await writeAudit(prisma, metaOf(actorOf(req)), {
      action: 'analytics.rebuild',
      entityType: 'Analytics',
      entityId: null,
      before: null,
      after: body,
    });
    res.status(202).json({ queued: true });
  }),
);
