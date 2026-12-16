import { Router, type RequestHandler } from 'express';
import { TASK_COLUMNS, type TaskColumn } from '@azauto/shared';
import { AppError } from '../../lib/errors.js';
import { actorOf, authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validate, validated } from '../../middleware/validate.js';
import { getBadges } from '../notifications/badges.js';
import * as notifications from '../notifications/notifications.service.js';
import * as push from '../notifications/push.service.js';
import * as board from './board.service.js';
import * as s from './tasks.schemas.js';
import * as tasks from './tasks.service.js';

/** 3-modul API yo'llari (3.21). */

const h = (fn: RequestHandler): RequestHandler => fn;

// --- /api/v1/tasks ---
export const tasksRouter = Router();
tasksRouter.use(authenticate);

tasksRouter.get(
  '/board',
  validate(s.boardRequest),
  h(async (req, res) => {
    const { query } = validated(req, s.boardRequest);
    res.json(await board.getBoard(actorOf(req), query));
  }),
);
tasksRouter.get(
  '/board/:column',
  validate(s.columnRequest),
  h(async (req, res) => {
    const { params, query } = validated(req, s.columnRequest);
    if (!(TASK_COLUMNS as readonly string[]).includes(params.column)) {
      throw new AppError('TASK_COLUMN_INVALID');
    }
    res.json(await board.getBoardColumn(actorOf(req), params.column as TaskColumn, query));
  }),
);
tasksRouter.get(
  '/done',
  validate(s.doneRequest),
  h(async (req, res) => {
    const { query } = validated(req, s.doneRequest);
    res.json(await board.getDone(actorOf(req), query));
  }),
);
tasksRouter.get(
  '/counts',
  validate(s.countsRequest),
  h(async (req, res) => {
    const { query } = validated(req, s.countsRequest);
    res.json(await board.getCounts(actorOf(req), query));
  }),
);
tasksRouter.post(
  '/bulk',
  requirePermission('tasks.bulk'),
  validate(s.bulkRequest),
  h(async (req, res) => {
    const { body } = validated(req, s.bulkRequest);
    res.json(await tasks.bulkTasks(actorOf(req), body));
  }),
);
tasksRouter.get(
  '/:id',
  validate(s.idRequest),
  h(async (req, res) => {
    const { params } = validated(req, s.idRequest);
    res.json(await tasks.getTaskForActor(actorOf(req), params.id));
  }),
);
tasksRouter.post(
  '/',
  validate(s.createRequest),
  h(async (req, res) => {
    const { body } = validated(req, s.createRequest);
    const actor = actorOf(req);
    const r = await tasks.createTask(body, actor);
    res
      .status(r.action === 'CREATED' ? 201 : 200)
      .json({ task: await tasks.viewTask(actor, r.task), action: r.action });
  }),
);
tasksRouter.patch(
  '/:id',
  validate(s.patchRequest),
  h(async (req, res) => {
    const { params, body } = validated(req, s.patchRequest);
    const actor = actorOf(req);
    res.json(await tasks.viewTask(actor, await tasks.patchTask(actor, params.id, body)));
  }),
);
tasksRouter.post(
  '/:id/complete',
  validate(s.completeRequest),
  h(async (req, res) => {
    const { params, body } = validated(req, s.completeRequest);
    const actor = actorOf(req);
    const r = await tasks.completeTask(actor, params.id, body);
    res.json({
      task: await tasks.viewTask(actor, r.task),
      nextTask: r.nextTask ? await tasks.viewTask(actor, r.nextTask) : null,
    });
  }),
);

// --- /api/v1/clients/:id/tasks (3.11.3) — `clientsRouter` dan oldin ulanadi ---
export const clientTasksRouter = Router();
clientTasksRouter.get(
  '/:id/tasks',
  authenticate,
  validate(s.idRequest),
  h(async (req, res) => {
    const { params } = validated(req, s.idRequest);
    res.json(await tasks.getClientTasks(actorOf(req), params.id));
  }),
);

// --- /api/v1/notifications (3.16.5) ---
export const notificationsRouter = Router();
notificationsRouter.use(authenticate);

notificationsRouter.get(
  '/',
  validate(s.notificationsRequest),
  h(async (req, res) => {
    const { query } = validated(req, s.notificationsRequest);
    res.json(await notifications.listNotifications(actorOf(req), query));
  }),
);
notificationsRouter.get(
  '/unread-count',
  h(async (req, res) => {
    res.json({ count: await notifications.unreadCount(actorOf(req).userId) });
  }),
);
notificationsRouter.post(
  '/read-all',
  h(async (req, res) => {
    await notifications.markAllRead(actorOf(req));
    res.status(204).end();
  }),
);
notificationsRouter.post(
  '/:id/read',
  validate(s.idRequest),
  h(async (req, res) => {
    const { params } = validated(req, s.idRequest);
    await notifications.markRead(actorOf(req), params.id);
    res.status(204).end();
  }),
);

// --- /api/v1/push (3.17.3) ---
export const pushRouter = Router();
pushRouter.use(authenticate);

pushRouter.get('/vapid-public-key', (_req, res) => {
  res.json(push.getVapidPublicKey());
});
pushRouter.post(
  '/subscriptions',
  validate(s.subscribeRequest),
  h(async (req, res) => {
    const { body } = validated(req, s.subscribeRequest);
    res.status(201).json(await push.subscribePush(actorOf(req), body, req.get('user-agent')));
  }),
);
pushRouter.delete(
  '/subscriptions',
  validate(s.unsubscribeRequest),
  h(async (req, res) => {
    const { body } = validated(req, s.unsubscribeRequest);
    await push.unsubscribePush(actorOf(req), body.endpoint);
    res.status(204).end();
  }),
);

// --- /api/v1/badges (3.19.1) ---
export const badgesRouter = Router();
badgesRouter.use(authenticate);
badgesRouter.get(
  '/',
  h(async (req, res) => {
    res.json(await getBadges(actorOf(req)));
  }),
);
