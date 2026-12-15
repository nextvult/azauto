import { Router, type RequestHandler } from 'express';
import { testChannelEnabled } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';
import { actorOf, authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validate, validated } from '../../middleware/validate.js';
import * as accounts from './accounts.service.js';
import * as s from './conversations.schemas.js';
import * as drafts from './drafts.service.js';
import * as history from './history.service.js';
import { getMessageAssistant, getTranscriber, setMessageTranscript } from './hooks.js';
import * as inbox from './inbox.service.js';
import * as interventions from './interventions.service.js';
import * as send from './send.service.js';
import * as templates from './templates.service.js';
import * as testChannel from './testChannel.service.js';

/** 2-modul API yo'llari (2.18). Ko'rish huquqi servisda (2.5.1), maxsus ruxsatlar shu yerda. */

/** Express 5 async xatolarni o'zi ushlaydi; `h` faqat tur uchun. */
const h = (fn: RequestHandler): RequestHandler => fn;

// --- /api/v1/conversations ---
export const conversationsRouter = Router();
conversationsRouter.use(authenticate);

conversationsRouter.get(
  '/',
  validate(s.listRequest),
  h(async (req, res) => {
    const { query } = validated(req, s.listRequest);
    res.json(await inbox.listConversations(actorOf(req), query));
  }),
);
conversationsRouter.get(
  '/counts',
  h(async (req, res) => {
    res.json(await inbox.countConversations(actorOf(req)));
  }),
);
conversationsRouter.get(
  '/:clientId',
  validate(s.clientRequest),
  h(async (req, res) => {
    const { params } = validated(req, s.clientRequest);
    res.json(await inbox.getConversation(actorOf(req), params.clientId));
  }),
);
conversationsRouter.get(
  '/:clientId/messages',
  validate(s.messagesRequest),
  h(async (req, res) => {
    const { params, query } = validated(req, s.messagesRequest);
    res.json(await history.listMessages(actorOf(req), params.clientId, query));
  }),
);
conversationsRouter.get(
  '/:clientId/messages/search',
  validate(s.searchRequest),
  h(async (req, res) => {
    const { params, query } = validated(req, s.searchRequest);
    res.json(await history.searchMessages(actorOf(req), params.clientId, query.q));
  }),
);
conversationsRouter.post(
  '/:clientId/messages',
  validate(s.sendRequest),
  h(async (req, res) => {
    const { params, body } = validated(req, s.sendRequest);
    const r = await send.sendMessage(actorOf(req), params.clientId, body);
    res.status(r.created ? 201 : 200).json({ messages: r.messages });
  }),
);
conversationsRouter.post(
  '/:clientId/read',
  validate(s.clientRequest),
  h(async (req, res) => {
    const { params } = validated(req, s.clientRequest);
    await inbox.markRead(actorOf(req), params.clientId);
    res.status(204).end();
  }),
);
conversationsRouter.post(
  '/:clientId/unread',
  validate(s.clientRequest),
  h(async (req, res) => {
    const { params } = validated(req, s.clientRequest);
    await inbox.markUnread(actorOf(req), params.clientId);
    res.status(204).end();
  }),
);
conversationsRouter.get(
  '/:clientId/draft',
  validate(s.clientRequest),
  h(async (req, res) => {
    const { params } = validated(req, s.clientRequest);
    const d = await drafts.getDraft(actorOf(req), params.clientId);
    if (!d) res.status(204).end();
    else res.json(d);
  }),
);
conversationsRouter.put(
  '/:clientId/draft',
  validate(s.draftPutRequest),
  h(async (req, res) => {
    const { params, body } = validated(req, s.draftPutRequest);
    const d = await drafts.putDraft(actorOf(req), params.clientId, body);
    if (!d) res.status(204).end();
    else res.json(d);
  }),
);
conversationsRouter.delete(
  '/:clientId/draft',
  validate(s.clientRequest),
  h(async (req, res) => {
    const { params } = validated(req, s.clientRequest);
    await drafts.deleteDraft(actorOf(req), params.clientId);
    res.status(204).end();
  }),
);
conversationsRouter.post(
  '/:clientId/ai/:action',
  requirePermission('ai.use'),
  validate(s.aiRequest),
  h(async (req, res) => {
    const { params, body } = validated(req, s.aiRequest);
    const actor = actorOf(req);
    await inbox.requireVisibleClient(actor, params.clientId);
    const a = getMessageAssistant();
    if (!a) throw new AppError('AI_NOT_CONNECTED');
    const i = { clientId: params.clientId, userId: actor.userId };
    if (params.action === 'suggest') {
      res.json(
        await a.suggestReply({
          ...i,
          ...(body.hint ? { hint: body.hint } : {}),
          ...(body.targetKey ? { targetKey: body.targetKey } : {}),
        }),
      );
    } else if (params.action === 'summarize') res.json(await a.summarize(i));
    else res.json(await a.extractClientData(i));
  }),
);

// --- /api/v1/messages ---
export const messagesRouter = Router();
messagesRouter.use(authenticate);

messagesRouter.post(
  '/:id/resend',
  validate(s.resendRequest),
  h(async (req, res) => {
    const { params, body } = validated(req, s.resendRequest);
    res.json(await send.resendMessage(actorOf(req), params.id, body));
  }),
);
messagesRouter.post(
  '/:id/forward',
  validate(s.forwardRequest),
  h(async (req, res) => {
    const { params, body } = validated(req, s.forwardRequest);
    const r = await send.forwardMessage(actorOf(req), params.id, body);
    res.status(r.created ? 201 : 200).json({ messages: r.messages });
  }),
);
messagesRouter.put(
  '/:id/star',
  validate(s.messageIdRequest),
  h(async (req, res) => {
    const { params } = validated(req, s.messageIdRequest);
    await history.setMessageStar(actorOf(req), params.id, true);
    res.status(204).end();
  }),
);
messagesRouter.delete(
  '/:id/star',
  validate(s.messageIdRequest),
  h(async (req, res) => {
    const { params } = validated(req, s.messageIdRequest);
    await history.setMessageStar(actorOf(req), params.id, false);
    res.status(204).end();
  }),
);
/** 2.15.4: yagona transkripsiya yo'li (qo'ng'iroq uchun ham — `CALL` xabari bo'yicha). */
messagesRouter.post(
  '/:id/transcribe',
  requirePermission('stt.transcribe'),
  validate(s.messageIdRequest),
  h(async (req, res) => {
    const { params } = validated(req, s.messageIdRequest);
    const actor = actorOf(req);
    const m = await history.requireVisibleMessage(actor, params.id);
    if (!['VOICE', 'AUDIO', 'CALL'].includes(m.type) || !m.fileId) {
      throw new AppError('MESSAGE_NOT_TRANSCRIBABLE');
    }
    const t = getTranscriber();
    if (!t) throw new AppError('TRANSCRIBER_NOT_CONNECTED');
    await setMessageTranscript(m.id, { status: 'PENDING' });
    await t.request({ messageId: m.id, userId: actor.userId, manual: true });
    res.status(202).json({ status: 'PENDING' });
  }),
);

// --- /api/v1/templates ---
export const templatesRouter = Router();
templatesRouter.use(authenticate);
templatesRouter.get(
  '/',
  h(async (req, res) => {
    res.json(await templates.listTemplates(actorOf(req)));
  }),
);
templatesRouter.post(
  '/',
  requirePermission('templates.manage'),
  validate(s.templateCreateRequest),
  h(async (req, res) => {
    const { body } = validated(req, s.templateCreateRequest);
    res.status(201).json(await templates.createTemplate(actorOf(req), body));
  }),
);
templatesRouter.put(
  '/order',
  requirePermission('templates.manage'),
  validate(s.templateOrderRequest),
  h(async (req, res) => {
    const { body } = validated(req, s.templateOrderRequest);
    await templates.orderTemplates(body.ids);
    res.status(204).end();
  }),
);
templatesRouter.patch(
  '/:id',
  requirePermission('templates.manage'),
  validate(s.templatePatchRequest),
  h(async (req, res) => {
    const { params, body } = validated(req, s.templatePatchRequest);
    res.json(await templates.updateTemplate(actorOf(req), params.id, body));
  }),
);
templatesRouter.delete(
  '/:id',
  requirePermission('templates.manage'),
  validate(s.templateIdRequest),
  h(async (req, res) => {
    const { params } = validated(req, s.templateIdRequest);
    await templates.deleteTemplate(params.id);
    res.status(204).end();
  }),
);
templatesRouter.post(
  '/:id/render',
  validate(s.templateRenderRequest),
  h(async (req, res) => {
    const { params, body } = validated(req, s.templateRenderRequest);
    res.json(await templates.renderTemplate(actorOf(req), params.id, body.clientId));
  }),
);

// --- /api/v1/interventions ---
export const interventionsRouter = Router();
interventionsRouter.use(authenticate);
interventionsRouter.get(
  '/',
  requirePermission('interventions.read'),
  validate(s.interventionsRequest),
  h(async (req, res) => {
    const { query } = validated(req, s.interventionsRequest);
    res.json(await interventions.listInterventions(actorOf(req), query));
  }),
);
interventionsRouter.post(
  '/:id/reason',
  validate(s.interventionReasonRequest),
  h(async (req, res) => {
    const { params, body } = validated(req, s.interventionReasonRequest);
    res.json(await interventions.giveInterventionReason(actorOf(req), params.id, body));
  }),
);

// --- /api/v1/channel-accounts ---
export const channelAccountsRouter = Router();
channelAccountsRouter.use(authenticate);
channelAccountsRouter.get(
  '/',
  requirePermission('settings.manage'),
  h(async (_req, res) => {
    res.json(await accounts.listChannelAccounts());
  }),
);
channelAccountsRouter.post(
  '/',
  requirePermission('settings.manage'),
  validate(s.accountCreateRequest),
  h(async (req, res) => {
    const { body } = validated(req, s.accountCreateRequest);
    res.status(201).json(await accounts.createChannelAccount(actorOf(req), body));
  }),
);
channelAccountsRouter.patch(
  '/:id',
  requirePermission('settings.manage'),
  validate(s.accountPatchRequest),
  h(async (req, res) => {
    const { params, body } = validated(req, s.accountPatchRequest);
    res.json(await accounts.updateChannelAccount(actorOf(req), params.id, body));
  }),
);
channelAccountsRouter.delete(
  '/:id',
  requirePermission('settings.manage'),
  validate(s.accountIdRequest),
  h(async (req, res) => {
    const { params } = validated(req, s.accountIdRequest);
    await accounts.deleteChannelAccount(actorOf(req), params.id);
    res.status(204).end();
  }),
);
channelAccountsRouter.get(
  '/:id/stickers',
  validate(s.accountIdRequest),
  h(async (req, res) => {
    const { params } = validated(req, s.accountIdRequest);
    res.json(await accounts.listStickers(params.id));
  }),
);

// --- /api/v1/test-channel (2.10.5): `channels.simulate` + `TEST_CHANNEL_ENABLED` ---
export const testChannelRouter = Router();
testChannelRouter.use((_req, _res, next) =>
  testChannelEnabled ? next() : next(new AppError('NOT_FOUND')),
);
testChannelRouter.use(authenticate, requirePermission('channels.simulate'));
testChannelRouter.post(
  '/inbound',
  validate(s.testInboundRequest),
  h(async (req, res) => {
    const { body } = validated(req, s.testInboundRequest);
    res.json(await testChannel.simulateInbound(body));
  }),
);
testChannelRouter.post(
  '/status',
  validate(s.testStatusRequest),
  h(async (req, res) => {
    const { body } = validated(req, s.testStatusRequest);
    await testChannel.simulateStatus(body);
    res.status(204).end();
  }),
);
testChannelRouter.post(
  '/read-up-to',
  validate(s.testReadUpToRequest),
  h(async (req, res) => {
    const { body } = validated(req, s.testReadUpToRequest);
    await testChannel.simulateReadUpTo(body);
    res.status(204).end();
  }),
);
testChannelRouter.post(
  '/edit',
  validate(s.testEditRequest),
  h(async (req, res) => {
    const { body } = validated(req, s.testEditRequest);
    await testChannel.simulateEdit(body);
    res.status(204).end();
  }),
);
testChannelRouter.post(
  '/delete',
  validate(s.testDeleteRequest),
  h(async (req, res) => {
    const { body } = validated(req, s.testDeleteRequest);
    await testChannel.simulateDelete(body);
    res.status(204).end();
  }),
);
testChannelRouter.get(
  '/outbox',
  validate(s.testOutboxRequest),
  h(async (req, res) => {
    const { query } = validated(req, s.testOutboxRequest);
    res.json(await testChannel.getOutbox(query.accountId));
  }),
);
