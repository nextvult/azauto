import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { clearSession, setSession } from '@/auth/authStore';
import {
  API,
  PUBLIC_API,
  apiError,
  http,
  HttpResponse,
  makeAccessToken,
  makeUser,
  server,
} from '@/test';
import { api, setLocaleProvider, setSegmentProvider } from './client';
import { ApiError } from './errors';
import { markClientOutdated, versionStore } from './version';

/** So'rov sarlavhalarini ushlab oluvchi handler. */
function captureGet(path: string, body: Record<string, unknown> = { ok: true }) {
  const seen: Request[] = [];
  server.use(
    http.get(`${API}${path}`, ({ request }) => {
      seen.push(request);
      return HttpResponse.json(body);
    }),
  );
  return seen;
}

function capturePost(path: string, body: Record<string, unknown> = { ok: true }) {
  const seen: Request[] = [];
  server.use(
    http.post(`${API}${path}`, ({ request }) => {
      seen.push(request);
      return HttpResponse.json(body);
    }),
  );
  return seen;
}

function login(token = makeAccessToken()) {
  setSession({ accessToken: token, user: makeUser() });
  return token;
}

beforeEach(() => {
  setSegmentProvider(() => undefined);
  setLocaleProvider(() => 'uz');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('T1: apiClient sarlavhalari', () => {
  it('T1: Authorization, Accept-Language, X-Client-Version, credentials va /api/v1 baza', async () => {
    const token = login();
    const seen = captureGet('/ping');
    await expect(api.get('/ping')).resolves.toEqual({ ok: true });
    const req = seen[0]!;
    expect(new URL(req.url).pathname).toBe('/api/v1/ping');
    expect(req.headers.get('Authorization')).toBe(`Bearer ${token}`);
    expect(req.headers.get('Accept-Language')).toBe('uz');
    expect(req.headers.get('X-Client-Version')).toBe(import.meta.env.VITE_APP_VERSION);
    expect(req.credentials).toBe('same-origin');
  });

  it("T1: token yo'q bo'lsa Authorization yuborilmaydi", async () => {
    clearSession();
    const seen = captureGet('/ping');
    await api.get('/ping');
    expect(seen[0]!.headers.has('Authorization')).toBe(false);
  });

  it('T1: X-Segment faqat provider segment qaytarsa (segment.switch); options.segment ustun', async () => {
    login();
    const seen = captureGet('/ping');
    await api.get('/ping');
    expect(seen[0]!.headers.has('X-Segment')).toBe(false); // operator: provider undefined

    setSegmentProvider(() => 'WHOLESALE'); // admin
    await api.get('/ping');
    expect(seen[1]!.headers.get('X-Segment')).toBe('WHOLESALE');

    await api.get('/ping', { segment: 'RETAIL' }); // F.9.5.6
    expect(seen[2]!.headers.get('X-Segment')).toBe('RETAIL');
  });

  it("T1: X-Request-Id xato obyektida, A.5.3 shakli ApiError'ga", async () => {
    login();
    server.use(
      http.get(`${API}/clients/x`, () =>
        apiError(404, 'CLIENT_NOT_FOUND', { id: 'x' }, { 'X-Request-Id': 'req-777' }),
      ),
    );
    const err = await api.get('/clients/x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      status: 404,
      code: 'CLIENT_NOT_FOUND',
      requestId: 'req-777',
      details: { id: 'x' },
    });
  });

  it("A.5.3 bo'lmagan 5xx javob → INTERNAL", async () => {
    server.use(http.get(`${API}/x`, () => new HttpResponse('Bad gateway', { status: 502 })));
    await expect(api.get('/x')).rejects.toMatchObject({ status: 502, code: 'INTERNAL' });
  });

  it("A.5.3 bo'lmagan 4xx javob → HTTP_<status>", async () => {
    server.use(http.get(`${API}/x`, () => new HttpResponse(null, { status: 418 })));
    await expect(api.get('/x')).rejects.toMatchObject({ status: 418, code: 'HTTP_418' });
  });

  it("500 INTERNAL: requestId details'dan ham olinadi", async () => {
    server.use(
      http.get(`${API}/x`, () =>
        HttpResponse.json(
          { error: { code: 'INTERNAL', message: 'Ichki xato', details: { requestId: 'r-9' } } },
          { status: 500 },
        ),
      ),
    );
    await expect(api.get('/x')).rejects.toMatchObject({ code: 'INTERNAL', requestId: 'r-9' });
  });
});

describe("So'rov tanasi va query", () => {
  it("query'dagi undefined tashlanadi, massiv takrorlanadi, sana ISO", async () => {
    const seen = captureGet('/clients');
    await api.get('/clients', {
      query: {
        q: 'ali',
        ownerId: undefined,
        tags: ['a', 'b'],
        from: new Date('2026-01-02T03:04:05.000Z'),
        limit: 20,
        old: false,
        empty: null,
        nested: { a: 1 },
      },
    });
    const url = new URL(seen[0]!.url);
    expect(url.searchParams.has('ownerId')).toBe(false);
    expect(url.searchParams.get('q')).toBe('ali');
    expect(url.searchParams.getAll('tags')).toEqual(['a', 'b']);
    expect(url.searchParams.get('from')).toBe('2026-01-02T03:04:05.000Z');
    expect(url.searchParams.get('limit')).toBe('20');
    expect(url.searchParams.get('old')).toBe('false');
    expect(url.searchParams.get('empty')).toBe('');
    expect(url.searchParams.get('nested')).toBe('{"a":1}');
  });

  it('POST/PATCH/PUT/DELETE: JSON tana, Idempotency-Key, 204 → undefined', async () => {
    login();
    const bodies: unknown[] = [];
    const keys: (string | null)[] = [];
    const handler = async ({ request }: { request: Request }) => {
      bodies.push(request.headers.get('Content-Type'));
      keys.push(request.headers.get('Idempotency-Key'));
      bodies.push(await request.json());
      return new HttpResponse(null, { status: 204 });
    };
    server.use(
      http.post(`${API}/orders`, handler),
      http.patch(`${API}/orders/1`, handler),
      http.put(`${API}/orders/1`, handler),
      http.delete(`${API}/orders/1`, () => new HttpResponse(null, { status: 204 })),
    );
    await expect(
      api.post('/orders', { body: { a: 1 }, idempotencyKey: 'key-1' }),
    ).resolves.toBeUndefined();
    await api.patch('/orders/1', { body: { b: 2 } });
    await api.put('/orders/1', { body: { c: 3 } });
    await expect(api.delete('/orders/1')).resolves.toBeUndefined();
    expect(bodies).toEqual([
      'application/json',
      { a: 1 },
      'application/json',
      { b: 2 },
      'application/json',
      { c: 3 },
    ]);
    expect(keys[0]).toBe('key-1');
    expect(keys[1]).toBeNull();
  });

  it("FormData tana o'zgarishsiz yuboriladi (Content-Type brauzerniki)", async () => {
    let contentType: string | null = null;
    server.use(
      http.post(`${API}/files`, ({ request }) => {
        contentType = request.headers.get('Content-Type');
        return HttpResponse.json({ id: 'f' });
      }),
    );
    const fd = new FormData();
    fd.append('name', 'x');
    await api.post('/files', { body: fd });
    expect(contentType).toMatch(/multipart\/form-data/);
  });

  it('matn javob (JSON emas) qaytariladi', async () => {
    server.use(http.get(`${API}/txt`, () => HttpResponse.text('salom')));
    await expect(api.get('/txt')).resolves.toBe('salom');
  });

  it('keepalive fetch ga uzatiladi (F.11.3)', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    capturePost('/clients/1/autosave');
    await api.post('/clients/1/autosave', { body: {}, keepalive: true });
    const init = spy.mock.calls[0]?.[1];
    expect(init?.keepalive).toBe(true);
    spy.mockRestore();
  });
});

describe('Zod schema (F.4.6)', () => {
  const schema = z.object({ id: z.string() });

  it('test rejimida parse: mos kelmasa yiqiladi', async () => {
    captureGet('/thing', { id: 1 });
    await expect(api.get('/thing', { schema })).rejects.toBeInstanceOf(z.ZodError);
  });

  it('mos javob parse natijasini qaytaradi', async () => {
    captureGet('/thing', { id: 'a', extra: true });
    await expect(api.get('/thing', { schema })).resolves.toEqual({ id: 'a' });
  });

  it('production: safeParse + log, ilova davom etadi', async () => {
    vi.stubEnv('PROD', true);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    captureGet('/thing', { id: 1 });
    await expect(api.get('/thing', { schema })).resolves.toEqual({ id: 1 });
    expect(log).toHaveBeenCalled();
    captureGet('/thing2', { id: 'b' });
    await expect(api.get('/thing2', { schema })).resolves.toEqual({ id: 'b' });
    log.mockRestore();
  });
});

describe('X-User-Action (F.4.1, 5.7.2)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('harakatsiz GET sarlavhasiz; pointerdown/keydown/touchstart dan keyin 60 s ichida GET=1', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const seen = captureGet('/ping');
    await api.get('/ping');
    expect(seen[0]!.headers.has('X-User-Action')).toBe(false);

    window.dispatchEvent(new Event('pointerdown'));
    await api.get('/ping');
    expect(seen[1]!.headers.get('X-User-Action')).toBe('1');

    vi.advanceTimersByTime(61_000);
    await api.get('/ping');
    expect(seen[2]!.headers.has('X-User-Action')).toBe(false); // fondagi qayta so'rov

    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));
    await api.get('/ping');
    expect(seen[3]!.headers.get('X-User-Action')).toBe('1');

    vi.advanceTimersByTime(61_000);
    window.dispatchEvent(new Event('touchstart'));
    await api.get('/ping');
    expect(seen[4]!.headers.get('X-User-Action')).toBe('1');
  });

  it("avtomatik POST (userAction:false) → 0; oddiy POST sarlavhasiz (harakat bo'lsa ham)", async () => {
    window.dispatchEvent(new Event('pointerdown'));
    const seen = capturePost('/messages/1/read');
    await api.post('/messages/1/read', { userAction: false });
    expect(seen[0]!.headers.get('X-User-Action')).toBe('0');
    await api.post('/messages/1/read');
    expect(seen[1]!.headers.has('X-User-Action')).toBe(false);
  });
});

describe('Tarmoq xatolari', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("javob yo'q → ApiError NETWORK (status 0)", async () => {
    server.use(http.get(`${API}/x`, () => HttpResponse.error()));
    await expect(api.get('/x')).rejects.toMatchObject({ status: 0, code: 'NETWORK' });
  });

  it('VITE_REQUEST_TIMEOUT_MS (standart 15 s) dan keyin → TIMEOUT', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    server.use(http.get(`${API}/slow`, () => new Promise<Response>(() => {})));
    const p = api.get('/slow').catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(14_999);
    await vi.advanceTimersByTimeAsync(1);
    const err = await p;
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 0, code: 'TIMEOUT' });
  });

  it('VITE_REQUEST_TIMEOUT_MS sozlamasi hisobga olinadi', async () => {
    vi.stubEnv('VITE_REQUEST_TIMEOUT_MS', '2000');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    server.use(http.get(`${API}/slow`, () => new Promise<Response>(() => {})));
    const p = api.get('/slow').catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(2_000);
    await expect(p).resolves.toMatchObject({ code: 'TIMEOUT' });
  });

  it('AbortSignal uzatiladi; foydalanuvchi bekor qilgani TIMEOUT/NETWORK emas', async () => {
    server.use(http.get(`${API}/slow`, () => new Promise<Response>(() => {})));
    const ctrl = new AbortController();
    const p = api.get('/slow', { signal: ctrl.signal }).catch((e: unknown) => e);
    ctrl.abort();
    const err = await p;
    expect(err).not.toBeInstanceOf(ApiError);
    expect((err as Error).name).toBe('AbortError');
  });

  it("allaqachon bekor qilingan signal — so'rov yuborilmaydi", async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    await expect(api.get('/never', { signal: ctrl.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});

describe('429 Retry-After (F.4.7)', () => {
  it('sarlavha soniyada → retryAfter', async () => {
    server.use(
      http.post(`${API}/auth/login`, () =>
        apiError(429, 'AUTH_TOO_MANY_ATTEMPTS', undefined, { 'Retry-After': '840' }),
      ),
    );
    await expect(api.post('/auth/login', { body: {} })).rejects.toMatchObject({
      status: 429,
      code: 'AUTH_TOO_MANY_ATTEMPTS',
      retryAfter: 840,
    });
  });

  it("sarlavha HTTP-sana ko'rinishida ham tushuniladi", async () => {
    const at = new Date(Date.now() + 120_000).toUTCString();
    server.use(
      http.get(`${API}/x`, () => apiError(429, 'RATE_LIMITED', undefined, { 'Retry-After': at })),
    );
    const err = (await api.get('/x').catch((e: unknown) => e)) as ApiError;
    expect(err.retryAfter).toBeGreaterThan(100);
    expect(err.retryAfter).toBeLessThanOrEqual(120);
  });

  it("sarlavha bo'lmasa details.retryAfter", async () => {
    server.use(http.get(`${API}/x`, () => apiError(429, 'RATE_LIMITED', { retryAfter: 30 })));
    await expect(api.get('/x')).rejects.toMatchObject({ retryAfter: 30 });
  });
});

describe('download va public (F.4.1, F.8.4)', () => {
  it('download: Authorization bilan, Blob qaytaradi', async () => {
    const token = login();
    let auth: string | null = null;
    server.use(
      http.get(`${API}/clients/export.csv`, ({ request }) => {
        auth = request.headers.get('Authorization');
        expect(new URL(request.url).searchParams.get('segment')).toBe('RETAIL');
        return new HttpResponse('a,b\n1,2', { headers: { 'Content-Type': 'text/csv' } });
      }),
    );
    const blob = await api.download('/clients/export.csv', { segment: 'RETAIL', q: undefined });
    expect(blob).toBeInstanceOf(Blob);
    expect(await blob.text()).toBe('a,b\n1,2');
    expect(auth).toBe(`Bearer ${token}`);
  });

  it("download xatosi ApiError bo'ladi", async () => {
    login();
    server.use(http.get(`${API}/clients/export.csv`, () => apiError(403, 'FORBIDDEN')));
    await expect(api.download('/clients/export.csv')).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it("publicGet/publicPost: /api/public, tokensiz, segmentsiz, 401 da refresh yo'q", async () => {
    login();
    setSegmentProvider(() => 'WHOLESALE');
    const seen: Request[] = [];
    server.use(
      http.get(`${PUBLIC_API}/forms/abc`, ({ request }) => {
        seen.push(request);
        return HttpResponse.json({ name: 'Forma' });
      }),
      http.post(`${PUBLIC_API}/forms/abc`, ({ request }) => {
        seen.push(request);
        return apiError(401, 'AUTH_TOKEN_EXPIRED');
      }),
      http.post(`${API}/auth/refresh`, () => {
        throw new Error("public so'rov refresh qilmasligi kerak");
      }),
    );
    await expect(api.publicGet('/forms/abc')).resolves.toEqual({ name: 'Forma' });
    await expect(api.publicPost('/forms/abc', { body: { phone: '+998' } })).rejects.toMatchObject({
      status: 401,
    });
    for (const req of seen) {
      expect(new URL(req.url).pathname).toBe('/api/public/forms/abc');
      expect(req.headers.has('Authorization')).toBe(false);
      expect(req.headers.has('X-Segment')).toBe(false);
      expect(req.headers.has('X-User-Action')).toBe(false);
    }
  });
});

describe('Versiya (F.13.4)', () => {
  it("426 CLIENT_OUTDATED → required va keyingi mutatsiyalar yuborilmaydi, GET o'tadi", async () => {
    login();
    server.use(http.patch(`${API}/clients/1`, () => apiError(426, 'CLIENT_OUTDATED')));
    await expect(api.patch('/clients/1', { body: {} })).rejects.toMatchObject({
      status: 426,
      code: 'CLIENT_OUTDATED',
    });
    expect(versionStore.get()).toBe('required');

    const posts = capturePost('/clients');
    await expect(api.post('/clients', { body: {} })).rejects.toMatchObject({
      status: 426,
      code: 'CLIENT_OUTDATED',
    });
    expect(posts).toHaveLength(0); // tarmoqqa chiqmadi
    captureGet('/clients');
    await expect(api.get('/clients')).resolves.toEqual({ ok: true });
  });

  it('required holatida ham chiqish va token yangilash yuboriladi (F.13.4 istisnosi)', async () => {
    login();
    markClientOutdated();
    expect(versionStore.get()).toBe('required');
    const logouts: Request[] = [];
    server.use(
      http.post(`${API}/auth/logout`, ({ request }) => {
        logouts.push(request);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await expect(api.post('/auth/logout')).resolves.toBeUndefined();
    expect(logouts).toHaveLength(1);
    const refreshes = capturePost('/auth/refresh', { accessToken: 'x' });
    await api.post('/auth/refresh');
    expect(refreshes).toHaveLength(1);
    // Boshqa yozuvchi so'rov hamon bloklanadi.
    const posts = capturePost('/clients');
    await expect(api.post('/clients', { body: {} })).rejects.toMatchObject({ status: 426 });
    expect(posts).toHaveLength(0);
  });

  it("javobdagi X-App-Version store'ga uzatiladi", async () => {
    server.use(
      http.get(`${API}/x`, () => HttpResponse.json({}, { headers: { 'X-App-Version': '99.0.0' } })),
    );
    await api.get('/x');
    expect(versionStore.get()).toBe('available');
  });
});
