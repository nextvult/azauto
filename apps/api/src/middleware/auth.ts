import type { Request, RequestHandler } from 'express';
import { AppError } from '../lib/errors.js';
import { authenticateAccessToken } from '../modules/auth/session.service.js';

export function bearerToken(req: Request): string | undefined {
  const h = req.get('authorization');
  if (!h) return undefined;
  const [scheme, token] = h.split(' ');
  return scheme?.toLowerCase() === 'bearer' && token ? token : undefined;
}

/** 0.6.6: `Authorization: Bearer` → `req.ctx`. Oddiy holatda faqat bitta Redis o'qish. */
export const authenticate: RequestHandler = async (req, _res, next) => {
  const token = bearerToken(req);
  if (!token) return next(new AppError('AUTH_TOKEN_INVALID'));
  req.ctx = await authenticateAccessToken(token, req.get('x-segment') ?? undefined, {
    ip: req.ip ?? '',
    requestId: req.requestId,
  });
  next();
};

export function actorOf(req: Request) {
  if (!req.ctx) throw new Error('authenticate middleware ulanmagan');
  return req.ctx;
}
