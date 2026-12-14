import type { RequestHandler } from 'express';
import { actorOf } from '../../middleware/auth.js';
import { validated } from '../../middleware/validate.js';
import { putStagesRequest } from './pipeline.schemas.js';
import * as pipeline from './pipeline.service.js';

export const list: RequestHandler = async (req, res) => {
  res.json({ items: await pipeline.listStages(actorOf(req).segment) });
};

export const put: RequestHandler = async (req, res) => {
  const { body } = validated(req, putStagesRequest);
  res.json({ items: await pipeline.saveStages(actorOf(req), body) });
};
