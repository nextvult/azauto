import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validate } from '../../middleware/validate.js';
import * as c from './audit.controller.js';
import { listAuditRequest } from './audit.schemas.js';

export const auditRouter = Router();
auditRouter.get(
  '/',
  authenticate,
  requirePermission('audit.read'),
  validate(listAuditRequest),
  c.list,
);
