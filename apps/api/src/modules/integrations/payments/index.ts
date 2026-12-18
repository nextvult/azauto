import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { actorOf } from '../../../middleware/auth.js';
import { requirePermission } from '../../../middleware/requirePermission.js';
import { validate, validated } from '../../../middleware/validate.js';
import { registerPaymentProvider } from '../../sales/invoices.service.js';
import { registerIntegrationJob } from '../core/registry.js';
import {
  clickAdapter,
  connectClick,
  handleClick,
  recentPayments,
  reverseClickPayment,
} from './click.js';
import { connectPayme, expirePaymeTransactions, handlePaymeRpc, paymeAdapter } from './payme.js';

/** 9-modul to'lovlar (9.17): Payme va Click. */

const h = (fn: RequestHandler): RequestHandler => fn;

// --- Webhook'lar (`/api/hooks/payme`, `/api/hooks/click`): har doim HTTP 200 ---

export const paymeHooksRouter = Router();
paymeHooksRouter.post(
  '/:id',
  h(async (req, res) => {
    const out = await handlePaymeRpc({
      integrationId: String(req.params.id),
      authorization: req.headers.authorization,
      body: req.body as unknown,
      invalidJson: !!(req as { rawBodyInvalidJson?: boolean }).rawBodyInvalidJson,
    });
    res.status(200).json(out);
  }),
);

export const clickHooksRouter = Router();
for (const action of ['prepare', 'complete'] as const) {
  clickHooksRouter.post(
    `/:id/${action}`,
    h(async (req, res) => {
      res.status(200).json(await handleClick(String(req.params.id), action, req.body as unknown));
    }),
  );
}

// --- Admin (`/api/v1/integrations`, hammasi `integrations.manage`) ---

const s = (max = 200) => z.string().trim().min(1).max(max);

const paymeReq = {
  body: z
    .object({
      merchantId: s(100),
      key: s(),
      testKey: s().optional(),
      testMode: z.boolean().default(false),
    })
    .strict(),
};
const clickReq = {
  body: z
    .object({
      serviceId: z
        .string()
        .trim()
        .regex(/^\d{1,20}$/),
      merchantId: z
        .string()
        .trim()
        .regex(/^\d{1,20}$/),
      merchantUserId: z
        .string()
        .trim()
        .regex(/^\d{1,20}$/),
      secretKey: s(),
      returnUrl: z.url().max(500).optional(),
    })
    .strict(),
};
const recentReq = {
  query: z.object({ limit: z.coerce.number().int().min(1).max(100).default(15) }).strict(),
};
const reversalReq = { params: z.object({ clickTransId: s(50) }) };

export const paymentsAdminRouter = Router();
const manage = requirePermission('integrations.manage');

paymentsAdminRouter.post(
  '/payme',
  manage,
  validate(paymeReq),
  h(async (req, res) => {
    const { body } = validated(req, paymeReq);
    res.status(201).json(await connectPayme(body, actorOf(req)));
  }),
);

paymentsAdminRouter.post(
  '/click',
  manage,
  validate(clickReq),
  h(async (req, res) => {
    const { body } = validated(req, clickReq);
    res.status(201).json(await connectClick(body, actorOf(req)));
  }),
);

paymentsAdminRouter.get(
  '/payments/recent',
  manage,
  validate(recentReq),
  h(async (req, res) => {
    const { query } = validated(req, recentReq);
    res.json(await recentPayments(query.limit));
  }),
);

paymentsAdminRouter.post(
  '/click/payments/:clickTransId/reversal',
  manage,
  validate(reversalReq),
  h(async (req, res) => {
    const { params } = validated(req, reversalReq);
    res.json(await reverseClickPayment(params.clickTransId, actorOf(req)));
  }),
);

export const PAYME_EXPIRE_JOB = 'payme.expire';

export function registerPayments(): void {
  registerPaymentProvider(paymeAdapter);
  registerPaymentProvider(clickAdapter);
  registerIntegrationJob({
    name: PAYME_EXPIRE_JOB,
    everyMs: 3_600_000,
    handler: async () => ({ cancelled: await expirePaymeTransactions() }),
  });
}
