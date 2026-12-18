import { createReadStream } from 'node:fs';
import { Router, type RequestHandler } from 'express';
import { printJobBody } from '@azauto/shared';
import { z } from 'zod';
import { actorOf, authenticate } from '../../middleware/auth.js';
import { validate, validated } from '../../middleware/validate.js';
import { createPrintJob, getPrintJob, listTypes, printFile } from './print.service.js';

/** `/api/v1/print` (7.10.2). Ruxsat hujjat turining o'zida (servis tekshiradi). */

const h = (fn: RequestHandler): RequestHandler => fn;
const idRequest = { params: z.object({ id: z.uuid() }) };
const createRequest = { body: printJobBody };

export const printRouter = Router();
printRouter.use(authenticate);

printRouter.get(
  '/types',
  h((req, res) => {
    res.json(listTypes(actorOf(req)));
  }),
);

printRouter.post(
  '/jobs',
  validate(createRequest),
  h(async (req, res) => {
    const { body } = validated(req, createRequest);
    res.status(202).json(await createPrintJob(actorOf(req), body));
  }),
);

printRouter.get(
  '/jobs/:id',
  validate(idRequest),
  h(async (req, res) => {
    const { params } = validated(req, idRequest);
    res.json(await getPrintJob(actorOf(req), params.id));
  }),
);

printRouter.get(
  '/jobs/:id/file',
  validate(idRequest),
  h(async (req, res) => {
    const { params } = validated(req, idRequest);
    const f = await printFile(actorOf(req), params.id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', String(f.size));
    res.setHeader('Content-Disposition', `inline; filename="${f.name}"`);
    res.setHeader('Cache-Control', 'no-store');
    createReadStream(f.path).pipe(res);
  }),
);
