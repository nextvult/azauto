import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validate } from '../../middleware/validate.js';
import * as c from './settings.controller.js';
import { patchSettingsRequest, resetSettingRequest } from './settings.schemas.js';

export const settingsRouter = Router();
settingsRouter.use(authenticate);

settingsRouter.get('/', requirePermission('settings.read'), c.list);
settingsRouter.get('/public', requirePermission('settings.readPublic'), c.listPublic);
settingsRouter.patch(
  '/',
  requirePermission('settings.manage'),
  validate(patchSettingsRequest),
  c.patch,
);
settingsRouter.delete(
  '/:key',
  requirePermission('settings.manage'),
  validate(resetSettingRequest),
  c.reset,
);
