import { SEGMENTS } from '@azauto/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { actorOf } from '../../../middleware/auth.js';
import { requirePermission } from '../../../middleware/requirePermission.js';
import { validate, validated } from '../../../middleware/validate.js';
import { loadSecrets, toView } from '../core/integrations.service.js';
import { connectMetaApp, getMetaApp, webhookUrl } from './app.service.js';
import {
  connectManual,
  connectSelected,
  connectWhatsapp,
  oauthCallback,
  registerWhatsapp,
  subscribeWhatsapp,
} from './connect.service.js';
import { FIELD_TARGETS, leadFormsView, patchLeadForm } from './leadads.service.js';

/** `/api/v1/integrations/meta/*`, `/whatsapp*` (9.23; hammasi `integrations.manage`). */

export const metaAdminRouter = Router();
const h = (fn: RequestHandler): RequestHandler => fn;
const manage = requirePermission('integrations.manage');
const token = z.string().trim().min(10).max(1000);
const metaId = z
  .string()
  .trim()
  .regex(/^\d{3,30}$/);

const s = {
  app: {
    body: z
      .object({
        appId: metaId,
        appSecret: z
          .string()
          .trim()
          .regex(/^[0-9a-f]{32}$/i),
        loginConfigId: z.string().trim().max(50).nullish(),
      })
      .strict(),
  },
  manual: {
    body: z
      .object({
        kind: z.enum(['INSTAGRAM_ACCOUNT', 'FACEBOOK_PAGE']),
        accessToken: token,
        segment: z.enum(SEGMENTS).default('RETAIL'),
        humanAgentEnabled: z.boolean().optional(),
        externalId: metaId.optional(),
        name: z.string().trim().min(1).max(100).optional(),
      })
      .strict(),
  },
  oauth: {
    body: z
      .object({ code: z.string().trim().min(5).max(2000), redirectUri: z.url().max(500) })
      .strict(),
  },
  connect: {
    body: z
      .object({
        sessionKey: z.string().min(10).max(100),
        pageIds: z.array(metaId).max(50).default([]),
        instagramIds: z.array(metaId).max(50).default([]),
        segment: z.enum(SEGMENTS).default('RETAIL'),
        humanAgentEnabled: z.boolean().optional(),
      })
      .strict(),
  },
  whatsapp: {
    body: z
      .object({
        phoneNumberId: metaId,
        wabaId: metaId,
        systemUserToken: token,
        pin: z
          .string()
          .regex(/^\d{6}$/)
          .optional(),
        segment: z.enum(SEGMENTS).default('RETAIL'),
        displayPhone: z.string().trim().max(30).optional(),
      })
      .strict(),
  },
  waId: { params: z.object({ id: z.uuid() }) },
  waRegister: {
    params: z.object({ id: z.uuid() }),
    body: z
      .object({
        pin: z
          .string()
          .regex(/^\d{6}$/)
          .optional(),
      })
      .strict(),
  },
  formPatch: {
    params: z.object({ formId: z.string().regex(/^\d{3,30}$/) }),
    body: z
      .object({
        fieldMap: z
          .record(z.string().min(1).max(200), z.enum(FIELD_TARGETS as [string, ...string[]]))
          .optional(),
        leadSourceId: z.uuid().optional(),
      })
      .strict(),
  },
};

metaAdminRouter.get(
  '/meta/app',
  manage,
  h(async (_req, res) => {
    const row = await getMetaApp();
    if (!row) {
      res.json({ integration: null });
      return;
    }
    res.json({
      integration: toView(row),
      webhookUrl: webhookUrl(row.id),
      verifyToken: (await loadSecrets(row.id)).verifyToken ?? null,
    });
  }),
);

metaAdminRouter.post(
  '/meta/app',
  manage,
  validate(s.app),
  h(async (req, res) => {
    const { body } = validated(req, s.app);
    res.status(201).json(await connectMetaApp(body, actorOf(req)));
  }),
);

metaAdminRouter.post(
  '/meta/manual',
  manage,
  validate(s.manual),
  h(async (req, res) => {
    const { body } = validated(req, s.manual);
    res.status(201).json(await connectManual(body, actorOf(req)));
  }),
);

metaAdminRouter.post(
  '/meta/oauth/callback',
  manage,
  validate(s.oauth),
  h(async (req, res) => {
    const { body } = validated(req, s.oauth);
    res.json(await oauthCallback(body));
  }),
);

metaAdminRouter.post(
  '/meta/connect',
  manage,
  validate(s.connect),
  h(async (req, res) => {
    const { body } = validated(req, s.connect);
    res.status(201).json(await connectSelected(body, actorOf(req)));
  }),
);

metaAdminRouter.get(
  '/meta/lead-forms',
  manage,
  h(async (_req, res) => {
    res.json({ items: await leadFormsView() });
  }),
);

metaAdminRouter.patch(
  '/meta/lead-forms/:formId',
  manage,
  validate(s.formPatch),
  h(async (req, res) => {
    const { params, body } = validated(req, s.formPatch);
    res.json(
      await patchLeadForm(params.formId, {
        fieldMap: body.fieldMap as Record<string, (typeof FIELD_TARGETS)[number]> | undefined,
        leadSourceId: body.leadSourceId,
      }),
    );
  }),
);

metaAdminRouter.post(
  '/whatsapp',
  manage,
  validate(s.whatsapp),
  h(async (req, res) => {
    const { body } = validated(req, s.whatsapp);
    res.status(201).json(await connectWhatsapp(body, actorOf(req)));
  }),
);

metaAdminRouter.post(
  '/whatsapp/:id/register',
  manage,
  validate(s.waRegister),
  h(async (req, res) => {
    const { params, body } = validated(req, s.waRegister);
    res.json(await registerWhatsapp(params.id, body));
  }),
);

metaAdminRouter.post(
  '/whatsapp/:id/subscribe',
  manage,
  validate(s.waId),
  h(async (req, res) => {
    const { params } = validated(req, s.waId);
    res.json(await subscribeWhatsapp(params.id));
  }),
);
