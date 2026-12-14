import { distributionPutBody } from '@azauto/shared';
import { Router, type RequestHandler } from 'express';
import { actorOf, authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validate, validated } from '../../middleware/validate.js';
import { getDistribution, saveDistribution } from './distribution.service.js';

const putRequest = { body: distributionPutBody };

const get: RequestHandler = async (req, res) => {
  res.json(await getDistribution(actorOf(req).segment));
};

const put: RequestHandler = async (req, res) => {
  const { body } = validated(req, putRequest);
  res.json(await saveDistribution(actorOf(req), body));
};

/** 1.9.4: `GET/PUT /distribution` (`settings.manage`), joriy segment. */
export const distributionRouter = Router();
distributionRouter.use(authenticate, requirePermission('settings.manage'));
distributionRouter.get('/', get);
distributionRouter.put('/', validate(putRequest), put);
