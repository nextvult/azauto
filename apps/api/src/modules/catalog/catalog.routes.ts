import {
  catalogAiTextBody,
  catalogCardBody,
  catalogCardPatchBody,
  catalogClientTextBody,
  catalogCodeTypesPutBody,
  catalogOeLinkBody,
  catalogOeListQuery,
  catalogRowsQuery,
  catalogSearchQuery,
  catalogSuggestQuery,
  CATALOG_LIMITS,
} from '@azauto/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { actorOf, authenticate } from '../../middleware/auth.js';
import { requirePermission as P } from '../../middleware/requirePermission.js';
import { validate, validated } from '../../middleware/validate.js';
import { validationError } from '../../lib/errors.js';
import { aiExtract } from './ai.service.js';
import * as cards from './cards.service.js';
import { listCodeTypes, putCodeTypes } from './codeTypes.service.js';
import { attachDrawings, getImportJob, startImport } from './import.service.js';
import { storeImage } from './images.service.js';
import * as misc from './misc.service.js';
import { readFiles, readFileToDisk } from './multipart.js';
import * as search from './search.service.js';
import { getStats } from './stats.service.js';

/** Kross-katalog API (8.9). Ruxsat validatsiyadan oldin (403 → 400). */

const h = (fn: RequestHandler): RequestHandler => fn;
const id = z.object({ id: z.uuid() });
const jobId = z.object({ jobId: z.uuid() });

export const catalogRouter = Router();
catalogRouter.use(authenticate);

catalogRouter.get(
  '/code-types',
  P('catalog.read'),
  h(async (_req, res) => {
    res.json({ items: await listCodeTypes() });
  }),
);
catalogRouter.put(
  '/code-types',
  P('settings.manage'),
  validate({ body: catalogCodeTypesPutBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: catalogCodeTypesPutBody });
    res.json({ items: await putCodeTypes(actorOf(req), body) });
  }),
);

catalogRouter.get(
  '/search',
  P('catalog.read'),
  validate({ query: catalogSearchQuery }),
  h(async (req, res) => {
    const { query } = validated(req, { query: catalogSearchQuery });
    res.json(await search.search(actorOf(req), query.q));
  }),
);
catalogRouter.get(
  '/rows',
  P('catalog.read'),
  validate({ query: catalogRowsQuery }),
  h(async (req, res) => {
    const { query } = validated(req, { query: catalogRowsQuery });
    res.json(await search.rows(actorOf(req), query));
  }),
);
catalogRouter.get(
  '/oe',
  P('catalog.read'),
  validate({ query: catalogOeListQuery }),
  h(async (req, res) => {
    const { query } = validated(req, { query: catalogOeListQuery });
    res.json(await search.oeList(query));
  }),
);
catalogRouter.get(
  '/stats',
  P('catalog.read'),
  h(async (_req, res) => {
    res.json(await getStats());
  }),
);
catalogRouter.get(
  '/brands',
  P('catalog.read'),
  validate({ query: catalogSuggestQuery }),
  h(async (req, res) => {
    const { query } = validated(req, { query: catalogSuggestQuery });
    res.json({ items: await misc.brandSuggestions(query.q) });
  }),
);
catalogRouter.get(
  '/vehicle-suggestions',
  P('catalog.read'),
  validate({ query: catalogSuggestQuery }),
  h(async (req, res) => {
    const { query } = validated(req, { query: catalogSuggestQuery });
    res.json({ items: await misc.vehicleSuggestions(query.q) });
  }),
);
catalogRouter.get(
  '/positions',
  P('catalog.read'),
  h(async (_req, res) => {
    res.json({ items: await misc.positions() });
  }),
);
catalogRouter.post(
  '/client-text',
  P('catalog.read'),
  validate({ body: catalogClientTextBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: catalogClientTextBody });
    res.json(await misc.clientText(actorOf(req), body));
  }),
);

// --- Kartochkalar (8.9.5) ---
catalogRouter.post(
  '/cards',
  P('catalog.write'),
  validate({ body: catalogCardBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: catalogCardBody });
    res.status(201).json(await cards.createCard(actorOf(req), body));
  }),
);
catalogRouter.get(
  '/cards/:id',
  P('catalog.read'),
  validate({ params: id }),
  h(async (req, res) => {
    const { params } = validated(req, { params: id });
    res.json(await cards.getCard(actorOf(req), params.id));
  }),
);
catalogRouter.patch(
  '/cards/:id',
  P('catalog.write'),
  validate({ params: id, body: catalogCardPatchBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: id, body: catalogCardPatchBody });
    res.json(await cards.patchCard(actorOf(req), params.id, body));
  }),
);
catalogRouter.delete(
  '/cards/:id',
  P('catalog.delete'),
  validate({ params: id }),
  h(async (req, res) => {
    const { params } = validated(req, { params: id });
    await cards.deleteCard(actorOf(req), params.id);
    res.status(204).end();
  }),
);

// --- OE bog'lanishlari (8.9.6) ---
catalogRouter.post(
  '/oe-links',
  P('catalog.write'),
  validate({ body: catalogOeLinkBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: catalogOeLinkBody });
    res.status(201).json(await cards.createOeLink(actorOf(req), body));
  }),
);
catalogRouter.delete(
  '/oe-links/:id',
  P('catalog.delete'),
  validate({ params: id }),
  h(async (req, res) => {
    const { params } = validated(req, { params: id });
    await cards.deleteOeLink(actorOf(req), params.id);
    res.status(204).end();
  }),
);

// --- Zavod katalogi (8.9.4) ---
catalogRouter.post(
  '/factory/import',
  P('catalog.import'),
  h(async (req, res) => {
    const f = await readFileToDisk(req, { maxBytes: CATALOG_LIMITS.importBytes });
    res.status(202).json(
      await startImport(actorOf(req), {
        path: f.path,
        filename: f.filename,
        mode: f.fields.mode,
      }),
    );
  }),
);
catalogRouter.get(
  '/factory/import/:jobId',
  P('catalog.import'),
  validate({ params: jobId }),
  h(async (req, res) => {
    const { params } = validated(req, { params: jobId });
    res.json(await getImportJob(params.jobId));
  }),
);
catalogRouter.post(
  '/factory/drawings',
  P('catalog.import'),
  h(async (req, res) => {
    const { files } = await readFiles(req, {
      maxFiles: CATALOG_LIMITS.drawingsPerRequest,
      maxBytes: CATALOG_LIMITS.imageBytes,
    });
    if (!files.length) throw validationError({ file: ['REQUIRED'] });
    res.json(await attachDrawings(actorOf(req), files));
  }),
);
catalogRouter.get(
  '/factory/:id',
  P('catalog.read'),
  validate({ params: id }),
  h(async (req, res) => {
    const { params } = validated(req, { params: id });
    res.json(await cards.getFactoryRow(actorOf(req), params.id));
  }),
);

// --- Rasmlar va AI (8.9.11, 8.9.12) ---
catalogRouter.post(
  '/images',
  P('catalog.write'),
  h(async (req, res) => {
    const { files } = await readFiles(req, { maxFiles: 1, maxBytes: CATALOG_LIMITS.imageBytes });
    const f = files[0];
    if (!f) throw validationError({ file: ['REQUIRED'] });
    const actor = actorOf(req);
    res
      .status(201)
      .json(await storeImage(f.buffer, { name: f.filename, actor, userId: actor.userId }));
  }),
);
catalogRouter.post(
  '/ai-extract',
  P('catalog.ai'),
  h(async (req, res) => {
    const actor = actorOf(req);
    if (req.is('multipart/form-data')) {
      const { files } = await readFiles(req, { maxFiles: 1, maxBytes: CATALOG_LIMITS.imageBytes });
      const f = files[0];
      if (!f) throw validationError({ file: ['REQUIRED'] });
      res.json(await aiExtract(actor, { image: { mime: f.mime, data: f.buffer } }));
      return;
    }
    const parsed = catalogAiTextBody.safeParse(req.body);
    if (!parsed.success) throw validationError({ text: ['REQUIRED'] });
    res.json(await aiExtract(actor, { text: parsed.data.text }));
  }),
);
