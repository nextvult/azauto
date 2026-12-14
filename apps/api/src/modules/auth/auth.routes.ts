import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as c from './auth.controller.js';
import { changePasswordRequest, loginRequest, sessionIdRequest } from './auth.schemas.js';

export const authRouter = Router();

authRouter.post('/login', validate(loginRequest), c.login);
authRouter.post('/refresh', c.refresh);
authRouter.post('/logout', c.logout);
authRouter.get('/me', authenticate, c.me);
authRouter.post(
  '/change-password',
  authenticate,
  validate(changePasswordRequest),
  c.changePassword,
);
authRouter.get('/sessions', authenticate, c.listSessions);
authRouter.delete('/sessions/:id', authenticate, validate(sessionIdRequest), c.closeSession);
