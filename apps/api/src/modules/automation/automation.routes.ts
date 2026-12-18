import {
  autoMessageCreateBody,
  autoMessagePatchBody,
  automationFiringsQuery,
  automationRuleParams,
  automationRulePatchBody,
  automationRunsQuery,
  automationStatsQuery,
  followUpChainsQuery,
  taskIdParams,
} from '@azauto/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { actorOf, authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validate, validated } from '../../middleware/validate.js';
import {
  clientAutomation,
  followUpChains,
  getRuleDetail,
  listFirings,
  listRulesPanel,
  listRuns,
  patchRule,
  previewRulePanel,
  ruleStats,
  runRuleManually,
} from './automation.service.js';
import {
  createAutoMessage,
  deleteAutoMessage,
  listAutoMessages,
  patchAutoMessage,
} from './automessages.service.js';
import { getReminderSmsStatus, sendReminderSms } from './reminder.service.js';

/** 6.8 API yo'llari. */

const h = (fn: RequestHandler): RequestHandler => fn;
const idParams = z.object({ id: z.uuid() });

const R = {
  key: { params: automationRuleParams },
  patch: { params: automationRuleParams, body: automationRulePatchBody },
  stats: { params: automationRuleParams, query: automationStatsQuery },
  runs: { query: automationRunsQuery },
  firings: { query: automationFiringsQuery },
  amCreate: { body: autoMessageCreateBody },
  amPatch: { params: idParams, body: autoMessagePatchBody },
  amId: { params: idParams },
  chains: { query: followUpChainsQuery },
  task: { params: taskIdParams },
  client: { params: idParams },
};

export const automationRouter = Router();
automationRouter.use(authenticate);

automationRouter.get(
  '/rules',
  requirePermission('automation.read'),
  h(async (_req, res) => {
    res.json(await listRulesPanel());
  }),
);

automationRouter.get(
  '/rules/:key',
  requirePermission('automation.read'),
  validate(R.key),
  h(async (req, res) => {
    const { params } = validated(req, R.key);
    res.json(await getRuleDetail(params.key));
  }),
);

automationRouter.patch(
  '/rules/:key',
  requirePermission('automation.manage'),
  validate(R.patch),
  h(async (req, res) => {
    const { params, body } = validated(req, R.patch);
    res.json(await patchRule(actorOf(req), params.key, body));
  }),
);

automationRouter.post(
  '/rules/:key/run',
  requirePermission('automation.manage'),
  validate(R.key),
  h(async (req, res) => {
    const { params } = validated(req, R.key);
    res.status(202).json(await runRuleManually(actorOf(req), params.key));
  }),
);

automationRouter.post(
  '/rules/:key/preview',
  requirePermission('automation.manage'),
  validate(R.key),
  h(async (req, res) => {
    const { params } = validated(req, R.key);
    res.json(await previewRulePanel(params.key));
  }),
);

automationRouter.get(
  '/rules/:key/stats',
  requirePermission('automation.read'),
  validate(R.stats),
  h(async (req, res) => {
    const { params, query } = validated(req, R.stats);
    res.json(await ruleStats(params.key, query.date));
  }),
);

automationRouter.get(
  '/runs',
  requirePermission('automation.read'),
  validate(R.runs),
  h(async (req, res) => {
    const { query } = validated(req, R.runs);
    res.json(await listRuns(query));
  }),
);

automationRouter.get(
  '/firings',
  requirePermission('automation.read'),
  validate(R.firings),
  h(async (req, res) => {
    const { query } = validated(req, R.firings);
    res.json(await listFirings(query));
  }),
);

// --- Bosqich avtoxabarlari (6.6.14) ---

automationRouter.get(
  '/auto-messages',
  requirePermission('automation.manage'),
  h(async (req, res) => {
    res.json(await listAutoMessages(actorOf(req)));
  }),
);

automationRouter.post(
  '/auto-messages',
  requirePermission('automation.manage'),
  validate(R.amCreate),
  h(async (req, res) => {
    const { body } = validated(req, R.amCreate);
    res.status(201).json(await createAutoMessage(actorOf(req), body));
  }),
);

automationRouter.patch(
  '/auto-messages/:id',
  requirePermission('automation.manage'),
  validate(R.amPatch),
  h(async (req, res) => {
    const { params, body } = validated(req, R.amPatch);
    res.json(await patchAutoMessage(actorOf(req), params.id, body));
  }),
);

automationRouter.delete(
  '/auto-messages/:id',
  requirePermission('automation.manage'),
  validate(R.amId),
  h(async (req, res) => {
    const { params } = validated(req, R.amId);
    await deleteAutoMessage(actorOf(req), params.id);
    res.status(204).end();
  }),
);

// --- Frontend uchun (F.8.2): zanjir qadami va eslatma SMS ---

automationRouter.get(
  '/follow-up-chains',
  validate(R.chains),
  h(async (req, res) => {
    const { query } = validated(req, R.chains);
    res.json(await followUpChains(actorOf(req), query.dealIds));
  }),
);

automationRouter.get(
  '/reminder-sms/:taskId',
  requirePermission('automation.reminderSms'),
  validate(R.task),
  h(async (req, res) => {
    const { params } = validated(req, R.task);
    res.json(await getReminderSmsStatus(actorOf(req), params.taskId));
  }),
);

automationRouter.post(
  '/reminder-sms/:taskId',
  requirePermission('automation.reminderSms'),
  validate(R.task),
  h(async (req, res) => {
    const { params } = validated(req, R.task);
    res.status(201).json(await sendReminderSms(actorOf(req), params.taskId));
  }),
);

/** `GET /api/v1/clients/:id/automation` (`automation.read`). */
export const clientAutomationRouter = Router();
clientAutomationRouter.use(authenticate);

clientAutomationRouter.get(
  '/:id/automation',
  requirePermission('automation.read'),
  validate(R.client),
  h(async (req, res) => {
    const { params } = validated(req, R.client);
    res.json(await clientAutomation(actorOf(req), params.id));
  }),
);
