import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, setSegmentProvider } from '@/api/client';
import { ApiError } from '@/api/errors';
import { networkActivity } from '@/api/networkActivity';
import {
  API,
  apiError,
  createTestQueryClient,
  http,
  HttpResponse,
  makeAccessToken,
  makeUser,
  server,
} from '@/test';
import { getAccessToken, setSession, useAuthStore } from './authStore';
import { ensureFreshToken, refreshAccessToken, tokenRemainingMs } from './refresh';
import { onSessionEnd, setNavigate, type SessionEndKind } from './session';

const navigate = vi.fn<(to: string, opts?: { replace?: boolean }) => void>();
const ended: SessionEndKind[] = [];
let offEnd: () => void = () => {};

function loginAs(token = makeAccessToken()) {
  setSession({ accessToken: token, user: makeUser() });
  return token;
}

/** Refresh handleri: chaqiruvlar sonini va yangi tokenni beradi. */
function refreshOk() {
  const state = { calls: 0, token: '' };
  server.use(
    http.post(`${API}/auth/refresh`, async () => {
      state.calls++;
      await new Promise((r) => setTimeout(r, 10)); // parallel 401'lar shu orada kelsin
      // Shu xodimning yangi tokeni (`sub` = joriy `user.id`, audit X-7 tekshiruvi).
      state.token = makeAccessToken({ sub: useAuthStore.getState().user?.id });
      return HttpResponse.json({ accessToken: state.token, expiresIn: 900 });
    }),
  );
  return state;
}

/** Eski token bilan 401 EXPIRED, yangisi bilan 200. */
function protectedRoute(path: string, validToken: () => string) {
  const seen: (string | null)[] = [];
  server.use(
    http.get(`${API}${path}`, ({ request }) => {
      const auth = request.headers.get('Authorization');
      seen.push(auth);
      return auth === `Bearer ${validToken()}`
        ? HttpResponse.json({ path })
        : apiError(401, 'AUTH_TOKEN_EXPIRED');
    }),
  );
  return seen;
}

beforeEach(() => {
  setSegmentProvider(() => undefined);
  setNavigate(navigate);
  navigate.mockReset();
  ended.length = 0;
  offEnd = onSessionEnd((k) => ended.push(k));
});

afterEach(() => {
  offEnd();
  vi.useRealTimers();
});

describe('F.4.3 401 va single-flight refresh', () => {
  it("T2: bir vaqtda 5 so'rov AUTH_TOKEN_EXPIRED → refresh BIR marta, 5 so'rov yangi token bilan qayta yuboriladi", async () => {
    const old = loginAs();
    const refresh = refreshOk();
    const seen = protectedRoute('/items', () => refresh.token);

    const results = await Promise.all(
      [1, 2, 3, 4, 5].map((i) => api.get<{ path: string }>('/items', { query: { i } })),
    );

    expect(refresh.calls).toBe(1);
    expect(results).toHaveLength(5);
    expect(results.every((r) => r.path === '/items')).toBe(true);
    expect(seen.filter((a) => a === `Bearer ${old}`)).toHaveLength(5);
    expect(seen.filter((a) => a === `Bearer ${refresh.token}`)).toHaveLength(5);
    expect(getAccessToken()).toBe(refresh.token);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("T2: AUTH_TOKEN_INVALID ham refresh qiladi (sahifa yangilangan, token yo'q)", async () => {
    useAuthStore.setState({ status: 'booting' });
    const refresh = refreshOk();
    protectedRoute('/items', () => refresh.token);
    server.use(
      http.get(`${API}/items`, ({ request }) =>
        request.headers.get('Authorization') === `Bearer ${refresh.token}`
          ? HttpResponse.json({ ok: 1 })
          : apiError(401, 'AUTH_TOKEN_INVALID'),
      ),
    );
    await expect(api.get('/items')).resolves.toEqual({ ok: 1 });
    expect(refresh.calls).toBe(1);
  });

  it('T2: refresh tugagandan keyin kelgan eski-token 401 qayta refresh qilmaydi', async () => {
    const old = loginAs();
    const refresh = refreshOk();
    // 1-so'rov refresh qiladi; 2-so'rov eski token bilan yuborilgan, javobi kechikib keladi.
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    server.use(
      http.get(`${API}/a`, ({ request }) =>
        request.headers.get('Authorization') === `Bearer ${refresh.token}`
          ? HttpResponse.json({ a: 1 })
          : apiError(401, 'AUTH_TOKEN_EXPIRED'),
      ),
      http.get(`${API}/b`, async ({ request }) => {
        if (request.headers.get('Authorization') === `Bearer ${old}`) {
          await gate;
          return apiError(401, 'AUTH_TOKEN_EXPIRED');
        }
        return HttpResponse.json({ b: 1 });
      }),
    );
    const b = api.get('/b');
    await api.get('/a');
    release();
    await expect(b).resolves.toEqual({ b: 1 });
    expect(refresh.calls).toBe(1);
  });

  it("T3: refresh 401 → hamma kutayotgan so'rov rad etiladi, forceLogout, kesh tozalanadi, /login", async () => {
    loginAs();
    const qc = createTestQueryClient();
    qc.setQueryData(['clients'], [1, 2, 3]);
    const off = onSessionEnd(() => qc.clear());
    let calls = 0;
    server.use(
      http.post(`${API}/auth/refresh`, () => {
        calls++;
        return apiError(401, 'AUTH_SESSION_REVOKED');
      }),
      http.get(`${API}/items`, () => apiError(401, 'AUTH_TOKEN_EXPIRED')),
    );

    const results = await Promise.allSettled([
      api.get('/items'),
      api.get('/items'),
      api.get('/items'),
    ]);

    expect(calls).toBe(1);
    for (const r of results) {
      expect(r.status).toBe('rejected');
      expect((r as PromiseRejectedResult).reason).toMatchObject({
        status: 401,
        code: 'AUTH_SESSION_REVOKED',
      });
    }
    expect(useAuthStore.getState()).toMatchObject({ status: 'anonymous', user: null });
    expect(getAccessToken()).toBeNull();
    expect(qc.getQueryData(['clients'])).toBeUndefined();
    expect(ended).toEqual(['force']); // parallel 401'lar bir marta chiqaradi
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/login?reason=revoked', { replace: true });
    off();
  });

  it("T4: qayta yuborilgan so'rov yana 401 → qayta refresh yo'q, forceLogout(AUTH_SESSION_REVOKED)", async () => {
    loginAs();
    const refresh = refreshOk();
    let hits = 0;
    server.use(
      http.get(`${API}/items`, () => {
        hits++;
        return apiError(401, 'AUTH_TOKEN_EXPIRED');
      }),
    );
    await expect(api.get('/items')).rejects.toMatchObject({
      status: 401,
      code: 'AUTH_TOKEN_EXPIRED',
    });
    expect(hits).toBe(2); // asl + bitta qayta yuborish
    expect(refresh.calls).toBe(1);
    expect(ended).toEqual(['force']);
    expect(navigate).toHaveBeenCalledWith('/login?reason=revoked', { replace: true });
  });

  it("T5: refresh tarmoq xatosi → chiqarilmaydi, NETWORK, «server bilan aloqa yo'q» holati", async () => {
    const token = loginAs();
    server.use(
      http.post(`${API}/auth/refresh`, () => HttpResponse.error()),
      http.get(`${API}/items`, () => apiError(401, 'AUTH_TOKEN_EXPIRED')),
    );
    await expect(api.get('/items')).rejects.toMatchObject({ status: 0, code: 'NETWORK' });
    expect(useAuthStore.getState().status).toBe('authenticated');
    expect(getAccessToken()).toBe(token);
    expect(ended).toEqual([]);
    expect(navigate).not.toHaveBeenCalled();
    expect(networkActivity.isServerUnreachable()).toBe(true);
  });

  it("T5: refresh 5xx → chiqarilmaydi, kutayotgan so'rov NETWORK bilan tugaydi", async () => {
    loginAs();
    server.use(
      http.post(`${API}/auth/refresh`, () => apiError(503, 'INTERNAL')),
      http.get(`${API}/items`, () => apiError(401, 'AUTH_TOKEN_EXPIRED')),
    );
    const err = await api.get('/items').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ code: 'NETWORK' });
    expect(useAuthStore.getState().status).toBe('authenticated');
    expect(navigate).not.toHaveBeenCalled();
  });

  it("refresh boshqa xatosi (426) o'zgarishsiz qaytadi, chiqarilmaydi", async () => {
    loginAs();
    server.use(
      http.post(`${API}/auth/refresh`, () => apiError(426, 'CLIENT_OUTDATED')),
      http.get(`${API}/items`, () => apiError(401, 'AUTH_TOKEN_EXPIRED')),
    );
    await expect(api.get('/items')).rejects.toMatchObject({ status: 426, code: 'CLIENT_OUTDATED' });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('X-7: refresh BOSHQA xodim tokenini qaytarsa — token saqlanmaydi, sessiya tugaydi, kesh tozalanadi', async () => {
    const old = loginAs();
    const qc = createTestQueryClient();
    qc.setQueryData(['clients'], [1, 2, 3]);
    const off = onSessionEnd(() => qc.clear());
    const otherToken = makeAccessToken({ sub: makeUser().id });
    server.use(
      http.post(`${API}/auth/refresh`, () =>
        HttpResponse.json({ accessToken: otherToken, expiresIn: 900 }),
      ),
      http.get(`${API}/items`, () => apiError(401, 'AUTH_TOKEN_EXPIRED')),
    );

    await expect(api.get('/items')).rejects.toMatchObject({
      status: 401,
      code: 'AUTH_SESSION_REPLACED',
    });
    expect(getAccessToken()).not.toBe(otherToken);
    expect(getAccessToken()).not.toBe(old);
    expect(useAuthStore.getState()).toMatchObject({ status: 'anonymous', user: null });
    expect(qc.getQueryData(['clients'])).toBeUndefined();
    expect(ended).toEqual(['force']);
    expect(navigate).toHaveBeenCalledWith('/login?reason=replaced', { replace: true });
    off();
  });

  it('T6: AUTH_SESSION_REPLACED → refresh urinilmaydi, /login?reason=replaced', async () => {
    loginAs();
    const refresh = refreshOk();
    server.use(http.get(`${API}/items`, () => apiError(401, 'AUTH_SESSION_REPLACED')));
    await expect(api.get('/items')).rejects.toMatchObject({ code: 'AUTH_SESSION_REPLACED' });
    expect(refresh.calls).toBe(0);
    expect(ended).toEqual(['force']);
    expect(useAuthStore.getState().status).toBe('anonymous');
    expect(navigate).toHaveBeenCalledWith('/login?reason=replaced', { replace: true });
  });

  it('T6: AUTH_SESSION_REVOKED → refresh urinilmaydi, /login?reason=revoked', async () => {
    loginAs();
    const refresh = refreshOk();
    server.use(http.get(`${API}/items`, () => apiError(401, 'AUTH_SESSION_REVOKED')));
    await expect(api.get('/items')).rejects.toMatchObject({ code: 'AUTH_SESSION_REVOKED' });
    expect(refresh.calls).toBe(0);
    expect(navigate).toHaveBeenCalledWith('/login?reason=revoked', { replace: true });
  });

  it('F.4.3.8: /auth/login 401 refresh sikliga kirmaydi', async () => {
    const refresh = refreshOk();
    server.use(http.post(`${API}/auth/login`, () => apiError(401, 'AUTH_INVALID_CREDENTIALS')));
    await expect(api.post('/auth/login', { body: {} })).rejects.toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
    });
    expect(refresh.calls).toBe(0);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("F.4.3.8: /auth/refresh ning o'zi 401 — siklsiz rad etadi", async () => {
    server.use(http.post(`${API}/auth/refresh`, () => apiError(401, 'AUTH_SESSION_REVOKED')));
    await expect(refreshAccessToken()).rejects.toMatchObject({ status: 401 });
    expect(navigate).not.toHaveBeenCalled();
  });

  it("boshqa 401 kodi (masalan AUTH_INVALID_CREDENTIALS boshqa yo'lda) shunchaki xato", async () => {
    loginAs();
    const refresh = refreshOk();
    server.use(http.post(`${API}/x`, () => apiError(401, 'AUTH_CURRENT_PASSWORD_WRONG')));
    await expect(api.post('/x')).rejects.toMatchObject({ code: 'AUTH_CURRENT_PASSWORD_WRONG' });
    expect(refresh.calls).toBe(0);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("refresh javobida token yo'q → INTERNAL", async () => {
    server.use(http.post(`${API}/auth/refresh`, () => HttpResponse.json({})));
    await expect(refreshAccessToken()).rejects.toMatchObject({ code: 'INTERNAL' });
  });
});

describe('F.4.3.9 ensureFreshToken', () => {
  it("exp ga 60 s dan ko'p qolgan — refresh yo'q", async () => {
    const refresh = refreshOk();
    loginAs(makeAccessToken({ expInSec: 120 }));
    await ensureFreshToken();
    expect(refresh.calls).toBe(0);
  });

  it("exp ga ≤ 60 s qolgan — keyingi so'rov oldidan refresh, so'rov yangi token bilan", async () => {
    const refresh = refreshOk();
    loginAs(makeAccessToken({ expInSec: 30 }));
    const seen: (string | null)[] = [];
    server.use(
      http.get(`${API}/items`, ({ request }) => {
        seen.push(request.headers.get('Authorization'));
        return HttpResponse.json({ ok: true });
      }),
    );
    await api.get('/items');
    expect(refresh.calls).toBe(1);
    expect(seen).toEqual([`Bearer ${refresh.token}`]);
  });

  it('parallel oldindan yangilash ham bitta refresh (single-flight)', async () => {
    const refresh = refreshOk();
    loginAs(makeAccessToken({ expInSec: 10 }));
    await Promise.all([ensureFreshToken(), ensureFreshToken(), ensureFreshToken()]);
    expect(refresh.calls).toBe(1);
  });

  it("token yo'q yoki exp o'qilmaydi — hech narsa qilmaydi", async () => {
    const refresh = refreshOk();
    await ensureFreshToken();
    loginAs('not-a-jwt');
    await ensureFreshToken();
    expect(refresh.calls).toBe(0);
  });

  it("oldindan yangilash tarmoq xatosi — so'rov joriy token bilan ketaveradi", async () => {
    const token = loginAs(makeAccessToken({ expInSec: 30 }));
    const seen: (string | null)[] = [];
    server.use(
      http.post(`${API}/auth/refresh`, () => HttpResponse.error()),
      http.get(`${API}/items`, ({ request }) => {
        seen.push(request.headers.get('Authorization'));
        return HttpResponse.json({ ok: true });
      }),
    );
    await expect(api.get('/items')).resolves.toEqual({ ok: true });
    expect(seen).toEqual([`Bearer ${token}`]);
  });

  describe('soat farqi (kompyuter soati server soatidan farq qiladi)', () => {
    const MIN = 60_000;
    /** `Date.now()` ni real vaqtdan `offset` ms ga suradi (server tokenni real vaqtda beradi). */
    function shiftClock(offset: number) {
      const real = Date.now.bind(Date);
      let extra = offset;
      vi.spyOn(Date, 'now').mockImplementation(() => real() + extra);
      return { advance: (ms: number) => (extra += ms) };
    }
    afterEach(() => vi.restoreAllMocks());

    it("soat 16 daqiqa OLDINDA — yangi token bilan refresh bo'roni yo'q", async () => {
      const refresh = refreshOk();
      const token = makeAccessToken(); // server: iat=hozir, exp=hozir+900
      shiftClock(16 * MIN);
      loginAs(token);
      for (let i = 0; i < 5; i++) await ensureFreshToken();
      expect(refresh.calls).toBe(0);
    });

    it('soat 16 daqiqa ORQADA — umr tugashiga 60 s qolganda baribir oldindan refresh', async () => {
      const refresh = refreshOk();
      const token = makeAccessToken();
      const clock = shiftClock(-16 * MIN);
      loginAs(token);
      clock.advance(10 * MIN);
      await ensureFreshToken();
      expect(refresh.calls).toBe(0);
      clock.advance(4.5 * MIN); // 14,5 daqiqa o'tdi
      await ensureFreshToken();
      expect(refresh.calls).toBe(1);
    });

    it("uyqudan keyin (mahalliy vaqt umrdan ko'p o'tdi) — BITTA refresh, keyin yangi token bilan tinch", async () => {
      const refresh = refreshOk();
      const clock = shiftClock(0);
      loginAs(makeAccessToken());
      clock.advance(16 * MIN);
      await ensureFreshToken();
      await ensureFreshToken();
      await ensureFreshToken();
      expect(refresh.calls).toBe(1);
    });

    it("tokenRemainingMs: iat bo'lmasa eski usul, soat orqaga ketsa manfiy o'tgan vaqt hisoblanmaydi", () => {
      const now = 1_000_000_000_000;
      const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '');
      const noIat = `x.${b64({ exp: now / 1000 + 120 })}.s`;
      expect(tokenRemainingMs(noIat, now, now)).toBe(120_000);
      const withIat = `x.${b64({ iat: 0, exp: 900 })}.s`;
      expect(tokenRemainingMs(withIat, now, now - 5 * MIN)).toBe(900_000);
      expect(tokenRemainingMs(withIat, now, now + 5 * MIN)).toBe(600_000);
    });
  });

  it("oldindan yangilash 401 → forceLogout, so'rov yuborilmaydi", async () => {
    loginAs(makeAccessToken({ expInSec: 30 }));
    let hits = 0;
    server.use(
      http.post(`${API}/auth/refresh`, () => apiError(401, 'AUTH_SESSION_REPLACED')),
      http.get(`${API}/items`, () => {
        hits++;
        return HttpResponse.json({});
      }),
    );
    await expect(api.get('/items')).rejects.toMatchObject({ code: 'AUTH_SESSION_REPLACED' });
    expect(hits).toBe(0);
    expect(navigate).toHaveBeenCalledWith('/login?reason=replaced', { replace: true });
  });
});
