import type { Permission } from '@azauto/shared';
import type { RequestHandler } from 'express';
import { AppError } from '../lib/errors.js';

/** 0.3.3: hamma kalit bo'lishi shart (AND). Aks holda 403 FORBIDDEN. */
export function requirePermission(...keys: Permission[]): RequestHandler {
  return (req, _res, next) => {
    const perms = req.ctx?.permissions;
    if (!perms || !keys.every((k) => perms.has(k))) {
      return next(new AppError('FORBIDDEN', { details: { required: keys } }));
    }
    next();
  };
}

/** Kamida bittasi (OR). Masalan `GET /users`: `users.read` yoki `users.readBasic`. */
export function requireAnyPermission(...keys: Permission[]): RequestHandler {
  return (req, _res, next) => {
    const perms = req.ctx?.permissions;
    if (!perms || !keys.some((k) => perms.has(k))) {
      return next(new AppError('FORBIDDEN', { details: { anyOf: keys } }));
    }
    next();
  };
}
