import { Router, type RequestHandler } from 'express';
import { actorOf, authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { getDashboard, getTeam } from './dashboard.service.js';

/** `/api/v1/dashboard` (7.5.1). */

const h = (fn: RequestHandler): RequestHandler => fn;

export const dashboardRouter = Router();
dashboardRouter.use(authenticate);

dashboardRouter.get(
  '/',
  requirePermission('dashboard.read'),
  h(async (req, res) => {
    res.json(await getDashboard(actorOf(req)));
  }),
);

dashboardRouter.get(
  '/team',
  requirePermission('dashboard.team'),
  h(async (req, res) => {
    res.json(await getTeam(actorOf(req)));
  }),
);
