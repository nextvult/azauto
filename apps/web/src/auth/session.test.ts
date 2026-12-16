import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setSegmentProvider } from '@/api/client';
import { ApiError } from '@/api/errors';
import {
  API,
  apiError,
  broadcastFromOtherTab,
  createTestQueryClient,
  http,
  HttpResponse,
  makeAccessToken,
  makeUser,
  refreshUnauthorized,
  server,
  setOnline,
} from '@/test';
import { sessionStore } from '@/lib/storage';
import { getAccessToken, setSession, useAuthStore } from './authStore';
import {
  boot,
  changePassword,
  detectDeviceType,
  forceLogout,
  getLoginRedirect,
  login,
  logout,
  onSessionEnd,
  setNavigate,
  type SessionEndKind,
} from './session';

const navigate = vi.fn<(to: string, opts?: { replace?: boolean }) => void>();
const ended: SessionEndKind[] = [];
let offEnd: () => void = () => {};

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
  vi.restoreAllMocks();
});

function setTouchPoints(n: number) {
  Object.defineProperty(window.navigator, 'maxTouchPoints', { configurable: true, get: () => n });
}

function setUserAgent(ua: string) {
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(ua);
}

describe('T10: boot (F.4.4)', () => {
  it('T10: cookie bor → refresh → me → authenticated + user', async () => {
    const user = makeUser({ permissions: ['clients.export'] });
    server.use(http.get(`${API}/auth/me`, () => HttpResponse.json(user)));
    useAuthStore.setState({ status: 'booting' });
    await boot();
    const s = useAuthStore.getState();
    expect(s.status).toBe('authenticated');
    expect(s.user).toEqual(user);
    expect(s.permissions.has('clients.export')).toBe(true);
    expect(getAccessToken()).toEqual(expect.any(String));
  });

  it("T10: cookie yo'q → jim anonymous (xatosiz, ogohlantirishsiz, forceLogout yo'q)", async () => {
    server.use(
      refreshUnauthorized('AUTH_SESSION_REVOKED'),
      http.get(`${API}/auth/me`, () => {
        throw new Error("me so'ralmasligi kerak");
      }),
    );
    useAuthStore.setState({ status: 'booting' });
    await expect(boot()).resolves.toBeUndefined();
    expect(useAuthStore.getState()).toMatchObject({ status: 'anonymous', user: null });
    expect(navigate).not.toHaveBeenCalled(); // /login ga RequireAuth guard'i olib boradi
    expect(ended).toEqual([]);
  });

  it('boot ikki marta chaqirilsa (StrictMode) — bitta jarayon', async () => {
    let calls = 0;
    server.use(
      http.post(`${API}/auth/refresh`, () => {
        calls++;
        return HttpResponse.json({ accessToken: makeAccessToken(), expiresIn: 900 });
      }),
    );
    useAuthStore.setState({ status: 'booting' });
    await Promise.all([boot(), boot()]);
    expect(calls).toBe(1);
    expect(useAuthStore.getState().status).toBe('authenticated');
  });

  it("allaqachon authenticated bo'lsa hech narsa qilmaydi", async () => {
    setSession({ accessToken: makeAccessToken(), user: makeUser() });
    await boot();
    expect(useAuthStore.getState().status).toBe('authenticated');
  });

  it('tarmoq xatosi → chiqarilmaydi: booting qoladi va aloqa tiklangach qayta uriniladi', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let fail = true;
    let calls = 0;
    server.use(
      http.post(`${API}/auth/refresh`, () => {
        calls++;
        return fail
          ? HttpResponse.error()
          : HttpResponse.json({ accessToken: makeAccessToken(), expiresIn: 900 });
      }),
    );
    useAuthStore.setState({ status: 'booting' });
    const done = boot();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toBe(1);
    expect(useAuthStore.getState().status).toBe('booting');

    // 1-qayta urinish ~1 s dan keyin (darhol emas).
    for (let i = 0; i < 30 && calls < 2; i++) await vi.advanceTimersByTimeAsync(100);
    expect(calls).toBe(2);
    expect(useAuthStore.getState().status).toBe('booting');

    fail = false;
    setOnline(true); // `online` hodisasi kutishni darhol tugatadi
    await vi.advanceTimersByTimeAsync(0);
    await done;
    expect(calls).toBe(3);
    expect(useAuthStore.getState().status).toBe('authenticated');
  });

  it("me 5xx bo'lsa token saqlanadi, faqat me qayta so'raladi", async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let refreshCalls = 0;
    let meCalls = 0;
    const user = makeUser();
    server.use(
      http.post(`${API}/auth/refresh`, () => {
        refreshCalls++;
        return HttpResponse.json({ accessToken: makeAccessToken(), expiresIn: 900 });
      }),
      http.get(`${API}/auth/me`, () => {
        meCalls++;
        return meCalls === 1 ? apiError(500, 'INTERNAL') : HttpResponse.json(user);
      }),
    );
    useAuthStore.setState({ status: 'booting' });
    const done = boot();
    for (let i = 0; i < 30 && meCalls < 2; i++) await vi.advanceTimersByTimeAsync(100);
    await done;
    expect(refreshCalls).toBe(1);
    expect(meCalls).toBe(2);
    expect(useAuthStore.getState().user).toEqual(user);
  });

  it('boshqa xato (426) → anonymous', async () => {
    server.use(http.post(`${API}/auth/refresh`, () => apiError(426, 'CLIENT_OUTDATED')));
    useAuthStore.setState({ status: 'booting' });
    await boot();
    expect(useAuthStore.getState().status).toBe('anonymous');
  });

  it("me paytida sessiya yopilgan (REPLACED) → forceLogout, boot to'xtaydi", async () => {
    server.use(http.get(`${API}/auth/me`, () => apiError(401, 'AUTH_SESSION_REPLACED')));
    useAuthStore.setState({ status: 'booting' });
    await boot();
    expect(useAuthStore.getState().status).toBe('anonymous');
    expect(navigate).toHaveBeenCalledWith('/login?reason=replaced', { replace: true });
  });
});

describe('Login (F.4.8)', () => {
  it('T9: login normallashtiriladi ("  ALI   Vali " → "ali vali"), deviceType WEB, me bilan authenticated', async () => {
    const user = makeUser({ login: 'ali vali' });
    let sent: unknown = null;
    server.use(
      http.post(`${API}/auth/login`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({
          accessToken: makeAccessToken(),
          expiresIn: 900,
          user: {
            id: user.id,
            name: user.name,
            role: user.role,
            segment: user.segment,
            permissions: user.permissions,
            locale: user.locale,
          },
        });
      }),
      http.get(`${API}/auth/me`, () => HttpResponse.json(user)),
    );
    setUserAgent('Mozilla/5.0 (X11; Linux x86_64) Chrome/140');
    await login({ login: '  ALI   Vali ', password: 'parol123' });
    expect(sent).toEqual({ login: 'ali vali', password: 'parol123', deviceType: 'WEB' });
    expect(useAuthStore.getState()).toMatchObject({ status: 'authenticated', user });
    expect(getAccessToken()).toEqual(expect.any(String));
  });

  it('me olinmasa login javobi /auth/me shakliga keltiriladi', async () => {
    const user = makeUser({ login: 'ali' });
    server.use(
      http.post(`${API}/auth/login`, () =>
        HttpResponse.json({
          accessToken: makeAccessToken(),
          expiresIn: 900,
          user: {
            id: user.id,
            name: user.name,
            role: user.role,
            segment: user.segment,
            permissions: user.permissions,
            locale: user.locale,
          },
        }),
      ),
      http.get(`${API}/auth/me`, () => HttpResponse.error()),
    );
    await login({ login: 'ALI', password: 'x' });
    expect(useAuthStore.getState().user).toEqual({ ...user, extension: null, phone: null });
  });

  it("noto'g'ri parol → ApiError AUTH_INVALID_CREDENTIALS, sessiya yo'q", async () => {
    server.use(http.post(`${API}/auth/login`, () => apiError(401, 'AUTH_INVALID_CREDENTIALS')));
    await expect(login({ login: 'ali', password: 'x' })).rejects.toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
    });
    expect(getAccessToken()).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("bo'sh login → yuborilmaydi, VALIDATION_ERROR maydon xatosi bilan", async () => {
    let hits = 0;
    server.use(
      http.post(`${API}/auth/login`, () => {
        hits++;
        return HttpResponse.json({});
      }),
    );
    const err = (await login({ login: '   ', password: 'x' }).catch((e: unknown) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe('VALIDATION_ERROR');
    expect(err.details).toMatchObject({ fields: { login: expect.any(Array) as unknown } });
    expect(hits).toBe(0);
  });

  it('deviceType: mobil userAgent va iPadOS → MOBILE, desktop → WEB', () => {
    setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148');
    expect(detectDeviceType()).toBe('MOBILE');
    setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8)');
    expect(detectDeviceType()).toBe('MOBILE');
    setUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605');
    setTouchPoints(5);
    expect(detectDeviceType()).toBe('MOBILE');
    setTouchPoints(0);
    expect(detectDeviceType()).toBe('WEB');
  });

  it("deviceType: o'rnatilgan PWA (standalone) → MOBILE", () => {
    setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140');
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (q: string) => ({ matches: q.includes('standalone'), media: q }) as MediaQueryList,
    );
    expect(detectDeviceType()).toBe('MOBILE');
  });
});

describe('T8: logout (F.4.5)', () => {
  it("T8: POST /auth/logout yuboriladi, kesh tozalanadi, ikkinchi tabga 'logout', /login", async () => {
    setSession({ accessToken: makeAccessToken(), user: makeUser() });
    const qc = createTestQueryClient();
    qc.setQueryData(['auth', 'me'], { id: 1 });
    const off = onSessionEnd(() => qc.clear());
    let logoutCalls = 0;
    server.use(
      http.post(`${API}/auth/logout`, () => {
        logoutCalls++;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    // Ikkinchi tab: shu nomli boshqa kanal.
    const otherTab = new BroadcastChannel('auth');
    const received: unknown[] = [];
    otherTab.addEventListener('message', (e) => received.push(e.data));

    await logout();
    await Promise.resolve(); // xabar mikrotask bilan yetkaziladi

    expect(logoutCalls).toBe(1);
    expect(useAuthStore.getState().status).toBe('anonymous');
    expect(getAccessToken()).toBeNull();
    expect(qc.getQueryData(['auth', 'me'])).toBeUndefined();
    expect(ended).toEqual(['logout']);
    expect(received).toEqual([{ type: 'logout' }]);
    expect(navigate).toHaveBeenCalledWith('/login', { replace: true });
    off();
  });

  it("T8: server xatosi bo'lsa ham mahalliy tozalash davom etadi", async () => {
    setSession({ accessToken: makeAccessToken(), user: makeUser() });
    server.use(http.post(`${API}/auth/logout`, () => HttpResponse.error()));
    await logout();
    expect(useAuthStore.getState().status).toBe('anonymous');
    expect(ended).toEqual(['logout']);
    expect(navigate).toHaveBeenCalledWith('/login', { replace: true });
  });

  it("T8: boshqa tabdan 'logout' kelsa — mahalliy tozalash + /login, serverga so'rov va qayta broadcast yo'q", async () => {
    server.use(
      http.post(`${API}/auth/logout`, () => {
        throw new Error("ikkinchi tab serverga so'rov yubormaydi");
      }),
    );
    await login({ login: 'ali', password: 'x' }); // kanal ochiladi
    const spy = vi.spyOn(BroadcastChannel.prototype, 'postMessage');
    broadcastFromOtherTab('auth', { type: 'logout' });
    await vi.waitFor(() => expect(useAuthStore.getState().status).toBe('anonymous'));
    expect(getAccessToken()).toBeNull();
    expect(ended).toEqual(['logout']);
    expect(navigate).toHaveBeenCalledWith('/login', { replace: true });
    expect(spy).not.toHaveBeenCalled();
  });

  it("boshqa tabdan kelgan noma'lum xabar e'tiborsiz", async () => {
    await login({ login: 'ali', password: 'x' });
    broadcastFromOtherTab('auth', { type: 'token', token: 'x' });
    await Promise.resolve();
    await Promise.resolve();
    expect(useAuthStore.getState().status).toBe('authenticated');
  });

  it("sessiyasiz tabga 'logout' kelsa hech narsa qilmaydi", async () => {
    server.use(refreshUnauthorized());
    await boot();
    broadcastFromOtherTab('auth', { type: 'logout' });
    await Promise.resolve();
    await Promise.resolve();
    expect(ended).toEqual([]);
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('forceLogout (F.4.5)', () => {
  it("serverga so'rov yo'q; sababsiz kod → /login", () => {
    setSession({ accessToken: makeAccessToken(), user: makeUser() });
    forceLogout();
    expect(ended).toEqual(['force']);
    expect(navigate).toHaveBeenCalledWith('/login', { replace: true });
  });

  it('F-13: chiqishda yangi buyurtma qoralamasi o`chadi (orders moduli yuklanmagan bo`lsa ham)', () => {
    const user = makeUser();
    setSession({ accessToken: makeAccessToken(), user });
    sessionStore.setOrderDraft(user.id, { step: 2 });
    forceLogout();
    expect(sessionStore.getOrderDraft(user.id)).toBeNull();
  });

  it('takroriy chaqiruv jim (allaqachon chiqarilgan)', () => {
    setSession({ accessToken: makeAccessToken(), user: makeUser() });
    forceLogout('AUTH_SESSION_REVOKED');
    forceLogout('AUTH_SESSION_REVOKED');
    expect(ended).toEqual(['force']);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('onSessionEnd tinglovchisi yiqilsa ham qolganlari ishlaydi', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const off = onSessionEnd(() => {
      throw new Error('yiqildi');
    });
    const after = vi.fn();
    const off2 = onSessionEnd(after);
    setSession({ accessToken: makeAccessToken(), user: makeUser() });
    forceLogout('AUTH_SESSION_REPLACED');
    expect(after).toHaveBeenCalledWith('force');
    expect(log).toHaveBeenCalled();
    off();
    off2();
  });

  it('sabab RequireAuth uchun ham saqlanadi (getLoginRedirect); login/logout uni tozalaydi', async () => {
    setSession({ accessToken: makeAccessToken(), user: makeUser() });
    // Tinglovchi (`clearSession` dan keyingi render) chaqirilganda manzil allaqachon sababli bo'lsin.
    let seen: string | null = null;
    const off = onSessionEnd(() => {
      seen = getLoginRedirect();
    });
    forceLogout('AUTH_SESSION_REVOKED');
    off();
    expect(seen).toBe('/login?reason=revoked');
    expect(getLoginRedirect()).toBe('/login?reason=revoked');
    setSession({ accessToken: makeAccessToken(), user: makeUser() });
    await logout();
    expect(getLoginRedirect()).toBe('/login');
  });

  it("navigate berilmagan bo'lsa window.location ishlatiladi", () => {
    setNavigate(null as unknown as (to: string) => void);
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ assign } as unknown as Location);
    setSession({ accessToken: makeAccessToken(), user: makeUser() });
    forceLogout('AUTH_SESSION_REPLACED');
    expect(assign).toHaveBeenCalledWith('/login?reason=replaced');
  });
});

describe('Parol almashtirish (F.4.10)', () => {
  it("muvaffaqiyat: yangi accessToken xotiraga, user o'zgarmaydi", async () => {
    const old = makeAccessToken();
    const user = makeUser();
    setSession({ accessToken: old, user });
    const fresh = makeAccessToken();
    let sent: unknown = null;
    server.use(
      http.post(`${API}/auth/change-password`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ accessToken: fresh, expiresIn: 900 });
      }),
    );
    const input = {
      currentPassword: 'eski12345',
      newPassword: 'yangi12345',
      newPasswordConfirm: 'yangi12345',
    };
    await changePassword(input);
    expect(sent).toEqual(input);
    expect(getAccessToken()).toBe(fresh);
    expect(useAuthStore.getState()).toMatchObject({ status: 'authenticated', user });
  });

  it("server xatosi (AUTH_CURRENT_PASSWORD_WRONG) qaytariladi, token o'zgarmaydi", async () => {
    const old = makeAccessToken();
    setSession({ accessToken: old, user: makeUser() });
    server.use(
      http.post(`${API}/auth/change-password`, () => apiError(400, 'AUTH_CURRENT_PASSWORD_WRONG')),
    );
    await expect(
      changePassword({
        currentPassword: 'x',
        newPassword: 'yangi12345',
        newPasswordConfirm: 'yangi12345',
      }),
    ).rejects.toMatchObject({ code: 'AUTH_CURRENT_PASSWORD_WRONG' });
    expect(getAccessToken()).toBe(old);
  });

  it("bo'sh hozirgi parol — yuborilmaydi (VALIDATION_ERROR)", async () => {
    await expect(
      changePassword({ currentPassword: '', newPassword: 'a', newPasswordConfirm: 'a' }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});
