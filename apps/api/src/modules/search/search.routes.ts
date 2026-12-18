import { Router, type RequestHandler } from 'express';
import { searchQuery } from '@azauto/shared';
import { actorOf, authenticate } from '../../middleware/auth.js';
import { rateLimit } from '../../middleware/rateLimit.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validate, validated } from '../../middleware/validate.js';
import { globalSearch } from './search.service.js';

/** `GET /api/v1/search?q=` (7.6.1): bitta xodimga 30 so'rov / 10 soniya. */

const h = (fn: RequestHandler): RequestHandler => fn;
const request = { query: searchQuery };

export const searchRouter = Router();
searchRouter.use(authenticate);

searchRouter.get(
  '/',
  requirePermission('search.global'),
  rateLimit({ name: 'search', max: 30, windowSeconds: 10, key: (req) => actorOf(req).userId }),
  validate(request),
  h(async (req, res) => {
    const { query } = validated(req, request);
    res.json(await globalSearch(actorOf(req), query.q));
  }),
);
