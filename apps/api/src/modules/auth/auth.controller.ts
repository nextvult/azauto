import type { CookieOptions, Request, RequestHandler, Response } from 'express';
import { env } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';
import { actorOf, bearerToken } from '../../middleware/auth.js';
import { validated } from '../../middleware/validate.js';
import * as authService from './auth.service.js';
import { changePasswordRequest, loginRequest, sessionIdRequest } from './auth.schemas.js';
import { listOpenSessions } from './session.service.js';

/** Refresh cookie (0.6.1): `rt`, httpOnly, Secure, SameSite=Strict, Path=/api/v1/auth. */
export const REFRESH_COOKIE = 'rt';
const cookieBase: CookieOptions = {
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: 'strict',
  path: '/api/v1/auth',
};

function setRefreshCookie(res: Response, refresh: authService.IssuedRefresh) {
  res.cookie(REFRESH_COOKIE, refresh.token, { ...cookieBase, expires: refresh.expiresAt });
}

function clearRefreshCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE, cookieBase);
}

function clientInfo(req: Request): authService.ClientInfo {
  return { ip: req.ip ?? '', userAgent: req.get('user-agent') ?? null, requestId: req.requestId };
}

function refreshCookie(req: Request): string | undefined {
  const v = (req.cookies as Record<string, unknown> | undefined)?.[REFRESH_COOKIE];
  return typeof v === 'string' && v ? v : undefined;
}

export const login: RequestHandler = async (req, res) => {
  const { body } = validated(req, loginRequest);
  const result = await authService.login(body, clientInfo(req));
  setRefreshCookie(res, result.refresh);
  res.json(result.body);
};

export const refresh: RequestHandler = async (req, res) => {
  try {
    const result = await authService.refresh(refreshCookie(req), clientInfo(req));
    if (result.refresh) setRefreshCookie(res, result.refresh);
    res.json(result.body);
  } catch (err) {
    if (err instanceof AppError && err.status === 401) clearRefreshCookie(res);
    throw err;
  }
};

export const logout: RequestHandler = async (req, res) => {
  await authService.logout(bearerToken(req), refreshCookie(req), clientInfo(req));
  clearRefreshCookie(res);
  res.status(204).end();
};

export const me: RequestHandler = async (req, res) => {
  res.json(await authService.me(actorOf(req)));
};

export const changePassword: RequestHandler = async (req, res) => {
  const { body } = validated(req, changePasswordRequest);
  res.json(await authService.changePassword(actorOf(req), body));
};

export const listSessions: RequestHandler = async (req, res) => {
  const actor = actorOf(req);
  res.json(await listOpenSessions(actor.userId, actor.sessionId));
};

export const closeSession: RequestHandler = async (req, res) => {
  const { params } = validated(req, sessionIdRequest);
  await authService.closeOwnSession(actorOf(req), params.id);
  res.status(204).end();
};
