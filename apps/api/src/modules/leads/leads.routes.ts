import cors from 'cors';
import express, { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { rateLimit } from '../../middleware/rateLimit.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validate } from '../../middleware/validate.js';
import * as c from './leads.controller.js';
import {
  createRequest,
  formRequest,
  idRequest,
  patchRequest,
  submitRequest,
} from './leads.schemas.js';

/** 1.11.2: admin API (`settings.manage`). */
export const leadSourcesRouter = Router();
leadSourcesRouter.use(authenticate, requirePermission('settings.manage'));
leadSourcesRouter.get('/', c.list);
leadSourcesRouter.post('/', validate(createRequest), c.create);
leadSourcesRouter.patch('/:id', validate(patchRequest), c.update);
leadSourcesRouter.delete('/:id', validate(idRequest), c.remove);

export const FORM_LIMIT = { max: 15, windowSeconds: 600 };

/**
 * 1.11.3: ochiq forma (login yo'q). Tashqi saytdan ham yuboriladi: CORS ochiq, cookie yo'q.
 * Bir IP'dan 10 daqiqada 15 tadan ortiq ariza → 429.
 */
export const publicFormsRouter = Router();
publicFormsRouter.use(cors({ origin: '*', credentials: false, methods: ['GET', 'POST'] }));
publicFormsRouter.use(express.json({ limit: '100kb' }));
publicFormsRouter.use(express.urlencoded({ extended: false, limit: '100kb', parameterLimit: 100 }));
publicFormsRouter.get('/:slug', validate(formRequest), c.getForm);
publicFormsRouter.post(
  '/:slug',
  rateLimit({ name: 'public-form', ...FORM_LIMIT }),
  validate(submitRequest),
  c.submitForm,
);
