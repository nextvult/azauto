import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validate } from '../../middleware/validate.js';
import * as c from './pipeline.controller.js';
import { putStagesRequest } from './pipeline.schemas.js';

export const pipelineRouter = Router();
pipelineRouter.use(authenticate);

pipelineRouter.get('/stages', c.list);
pipelineRouter.put(
  '/stages',
  requirePermission('settings.manage'),
  validate(putStagesRequest),
  c.put,
);
