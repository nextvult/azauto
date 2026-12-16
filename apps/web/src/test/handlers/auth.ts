/** `/auth/*` standart handlerlari (F.15.0.2). Test `server.use(...)` bilan almashtiradi. */
import { changePasswordBody, loginBody } from '@azauto/shared';
import { http, HttpResponse } from 'msw';
import { API } from '../api';
import { loginResponse, meResponse, sessionsResponse, tokenResponse } from '../contracts';
import { apiError, makeAccessToken, makeSession, makeUser, type AuthUser } from '../factories';

function hasBearer(request: Request): boolean {
  return /^Bearer \S+/.test(request.headers.get('Authorization') ?? '');
}

/** Berilgan foydalanuvchi bilan auth handlerlari (cookie bor holat: refresh 200). */
export function createAuthHandlers(user: AuthUser = makeUser()) {
  return [
    http.post(`${API}/auth/login`, async ({ request }) => {
      const parsed = loginBody.safeParse(await request.json());
      if (!parsed.success) return apiError(400, 'VALIDATION_ERROR', { fields: {} });
      const { login: _l, extension: _e, phone: _p, ...short } = user;
      return HttpResponse.json(
        loginResponse.parse({
          accessToken: makeAccessToken({ sub: user.id }),
          expiresIn: 900,
          user: short,
        }),
      );
    }),
    http.post(`${API}/auth/refresh`, () =>
      HttpResponse.json(
        tokenResponse.parse({ accessToken: makeAccessToken({ sub: user.id }), expiresIn: 900 }),
      ),
    ),
    http.post(`${API}/auth/logout`, () => new HttpResponse(null, { status: 204 })),
    http.get(`${API}/auth/me`, ({ request }) =>
      hasBearer(request)
        ? HttpResponse.json(meResponse.parse(user))
        : apiError(401, 'AUTH_TOKEN_INVALID'),
    ),
    http.get(`${API}/auth/sessions`, ({ request }) =>
      hasBearer(request)
        ? HttpResponse.json(sessionsResponse.parse({ items: [makeSession({ current: true })] }))
        : apiError(401, 'AUTH_TOKEN_INVALID'),
    ),
    http.delete(`${API}/auth/sessions/:id`, () => new HttpResponse(null, { status: 204 })),
    http.post(`${API}/auth/change-password`, async ({ request }) => {
      const parsed = changePasswordBody.safeParse(await request.json());
      if (!parsed.success) return apiError(400, 'VALIDATION_ERROR', { fields: {} });
      if (parsed.data.newPassword !== parsed.data.newPasswordConfirm)
        return apiError(400, 'AUTH_PASSWORDS_MISMATCH');
      return HttpResponse.json(
        tokenResponse.parse({ accessToken: makeAccessToken({ sub: user.id }), expiresIn: 900 }),
      );
    }),
  ];
}

/**
 * Cookie yo'q (yangi brauzer) yoki sessiya yopilgan: backend `401 AUTH_SESSION_REVOKED` qaytaradi
 * (auth.service.ts `refresh`: cookie yo'q bo'lsa ham shu kod). Boot'da bu jim `anonymous` (F.4.4.5).
 */
export const refreshUnauthorized = (code = 'AUTH_SESSION_REVOKED') =>
  http.post(`${API}/auth/refresh`, () => apiError(401, code));

export const authHandlers = createAuthHandlers();
