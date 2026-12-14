import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requireAnyPermission, requirePermission } from '../../middleware/requirePermission.js';
import { validate } from '../../middleware/validate.js';
import * as c from './users.controller.js';
import {
  createUserRequest,
  listUsersRequest,
  setPasswordRequest,
  updateUserRequest,
  userIdRequest,
} from './users.schemas.js';

export const usersRouter = Router();
usersRouter.use(authenticate);

usersRouter.get(
  '/',
  requireAnyPermission('users.read', 'users.readBasic'),
  validate(listUsersRequest),
  c.list,
);
usersRouter.get('/:id', requirePermission('users.read'), validate(userIdRequest), c.get);
usersRouter.post('/', requirePermission('users.manage'), validate(createUserRequest), c.create);
usersRouter.patch('/:id', requirePermission('users.manage'), validate(updateUserRequest), c.update);
usersRouter.post(
  '/:id/password',
  requirePermission('users.manage'),
  validate(setPasswordRequest),
  c.setPassword,
);
usersRouter.delete('/:id', requirePermission('users.manage'), validate(userIdRequest), c.remove);
usersRouter.get(
  '/:id/sessions',
  requirePermission('sessions.manage'),
  validate(userIdRequest),
  c.listSessions,
);
usersRouter.delete(
  '/:id/sessions',
  requirePermission('sessions.manage'),
  validate(userIdRequest),
  c.revokeSessions,
);
