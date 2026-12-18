import busboy from 'busboy';
import { Router, type RequestHandler, type Response } from 'express';
import { createReadStream } from 'node:fs';
import { PassThrough } from 'node:stream';
import { dataExportBody, dataJobsQuery } from '@azauto/shared';
import { z } from 'zod';
import { AppError, validationError } from '../../lib/errors.js';
import { actorOf, authenticate } from '../../middleware/auth.js';
import { validate, validated } from '../../middleware/validate.js';
import { getSetting } from '../settings/settings.service.js';
import {
  applyImport,
  canImportAny,
  cancelJob,
  createExport,
  createImport,
  getJob,
  jobFile,
  listEntities,
  listJobs,
  templateCsv,
} from './data.service.js';

/** `/api/v1/data` (7.9.8). Ruxsat har ob'ektning handler'ida (servis tekshiradi). */

const h = (fn: RequestHandler): RequestHandler => fn;
const idRequest = { params: z.object({ id: z.uuid() }) };
const entityRequest = { params: z.object({ entity: z.string().min(1).max(50) }) };
const jobsRequest = { query: dataJobsQuery };
const exportRequest = { body: dataExportBody };

export const dataRouter = Router();
dataRouter.use(authenticate);

dataRouter.get(
  '/entities',
  h((req, res) => {
    res.json(listEntities(actorOf(req)));
  }),
);

dataRouter.get(
  '/entities/:entity/template.csv',
  validate(entityRequest),
  h((req, res) => {
    const { params } = validated(req, entityRequest);
    const csv = templateCsv(actorOf(req), params.entity);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${params.entity.toLowerCase()}-template.csv"`,
    );
    res.send(csv);
  }),
);

/**
 * `POST /data/imports` (multipart: `entity`, `options` JSON, `file`). Fayl diskka oqim bilan,
 * `data.maxImportMb` dan katta bo'lsa `413` (tana 1 MB limitidan istisno, A.6).
 */
dataRouter.post(
  '/imports',
  h(async (req, res) => {
    const actor = actorOf(req);
    if (!canImportAny(actor)) throw new AppError('FORBIDDEN');
    const maxBytes = (await getSetting('data.maxImportMb')) * 1024 * 1024;
    const declared = Number(req.headers['content-length'] ?? 0);
    if (declared > maxBytes + 64 * 1024) {
      req.resume();
      throw new AppError('DATA_FILE_TOO_LARGE');
    }
    const fields: Record<string, string> = {};
    const result = await new Promise<{ jobId: string }>((resolve, reject) => {
      let started = false;
      let bb: busboy.Busboy;
      try {
        bb = busboy({
          headers: req.headers,
          limits: { files: 1, fields: 5, fieldSize: 10_000, fileSize: maxBytes },
        });
      } catch {
        reject(validationError({ file: ['MULTIPART_INVALID'] }));
        return;
      }
      bb.on('field', (name, value) => {
        fields[name] = value;
      });
      bb.on('file', (name, stream) => {
        if (name !== 'file' || started) {
          stream.resume();
          return;
        }
        started = true;
        let tooLarge = false;
        stream.on('limit', () => {
          tooLarge = true;
        });
        if (!fields.entity) {
          stream.resume();
          reject(validationError({ entity: ['REQUIRED'] }));
          return;
        }
        let options: unknown;
        try {
          options = fields.options ? JSON.parse(fields.options) : {};
        } catch {
          stream.resume();
          reject(validationError({ options: ['INVALID_JSON'] }));
          return;
        }
        const pass = new PassThrough();
        stream.pipe(pass);
        createImport(actor, {
          entity: fields.entity,
          options,
          file: pass,
          tooLarge: () => tooLarge,
        }).then(resolve, (err: unknown) => {
          stream.resume();
          reject(err instanceof Error ? err : new Error(String(err)));
        });
      });
      bb.on('error', () => reject(validationError({ file: ['MULTIPART_INVALID'] })));
      bb.on('close', () => {
        if (!started) reject(validationError({ file: ['REQUIRED'] }));
      });
      req.pipe(bb);
    });
    res.status(202).json(result);
  }),
);

dataRouter.post(
  '/exports',
  validate(exportRequest),
  h(async (req, res) => {
    const { body } = validated(req, exportRequest);
    res.status(202).json(await createExport(actorOf(req), body));
  }),
);

dataRouter.get(
  '/jobs',
  validate(jobsRequest),
  h(async (req, res) => {
    const { query } = validated(req, jobsRequest);
    res.json(await listJobs(actorOf(req), query));
  }),
);

dataRouter.get(
  '/jobs/:id',
  validate(idRequest),
  h(async (req, res) => {
    const { params } = validated(req, idRequest);
    res.json(await getJob(actorOf(req), params.id));
  }),
);

dataRouter.post(
  '/jobs/:id/apply',
  validate(idRequest),
  h(async (req, res) => {
    const { params } = validated(req, idRequest);
    res.json(await applyImport(actorOf(req), params.id));
  }),
);

dataRouter.post(
  '/jobs/:id/cancel',
  validate(idRequest),
  h(async (req, res) => {
    const { params } = validated(req, idRequest);
    await cancelJob(actorOf(req), params.id);
    res.status(204).end();
  }),
);

function sendCsv(res: Response, f: { path: string; name: string; size: number }) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Length', String(f.size));
  res.setHeader('Content-Disposition', `attachment; filename="${f.name}"`);
  createReadStream(f.path).pipe(res);
}

dataRouter.get(
  '/jobs/:id/result',
  validate(idRequest),
  h(async (req, res) => {
    const { params } = validated(req, idRequest);
    sendCsv(res, await jobFile(actorOf(req), params.id, 'result'));
  }),
);

dataRouter.get(
  '/jobs/:id/errors',
  validate(idRequest),
  h(async (req, res) => {
    const { params } = validated(req, idRequest);
    sendCsv(res, await jobFile(actorOf(req), params.id, 'errors'));
  }),
);
