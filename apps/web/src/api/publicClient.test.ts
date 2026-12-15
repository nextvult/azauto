import { afterEach, describe, expect, it, vi } from 'vitest';
import { PUBLIC_API, apiError, http, HttpResponse, server } from '@/test';
import { ApiError } from './errors';
import { publicGet, publicPost, setPublicLocaleSource } from './publicClient';

afterEach(() => {
  vi.useRealTimers();
  setPublicLocaleSource(() => document.documentElement.lang || 'uz');
});

describe('publicClient (F.8.4, F.14.1)', () => {
  it('GET/POST: /api/public, faqat Accept/Accept-Language/Content-Type, auth sarlavhalari yo‘q', async () => {
    const seen: Request[] = [];
    server.use(
      http.get(`${PUBLIC_API}/forms/abc`, ({ request }) => {
        seen.push(request);
        return HttpResponse.json({ name: 'Forma' });
      }),
      http.post(`${PUBLIC_API}/forms/abc`, ({ request }) => {
        seen.push(request);
        return HttpResponse.json({ ok: true });
      }),
    );
    setPublicLocaleSource(() => 'ru');
    await expect(publicGet('/forms/abc', { query: { a: 1, b: undefined } })).resolves.toEqual({
      name: 'Forma',
    });
    await expect(publicPost('/forms/abc', { body: { phone: '+998' } })).resolves.toEqual({
      ok: true,
    });
    expect(new URL(seen[0]!.url).search).toBe('?a=1');
    for (const req of seen) {
      expect(new URL(req.url).pathname).toBe('/api/public/forms/abc');
      expect(req.headers.get('Accept-Language')).toBe('ru');
      for (const h of ['Authorization', 'X-Segment', 'X-Client-Version', 'X-User-Action']) {
        expect(req.headers.has(h)).toBe(false);
      }
    }
    expect(seen[1]!.headers.get('Content-Type')).toBe('application/json');
  });

  it('xato javob ApiError: code, status, requestId, Retry-After (429)', async () => {
    server.use(
      http.post(`${PUBLIC_API}/forms/abc`, () =>
        HttpResponse.json(
          { error: { code: 'RATE_LIMITED', message: 'x', details: {} } },
          { status: 429, headers: { 'Retry-After': '90', 'X-Request-Id': 'req-1' } },
        ),
      ),
      http.get(`${PUBLIC_API}/forms/none`, () => apiError(404, 'FORM_NOT_FOUND')),
    );
    const err = await publicPost('/forms/abc', { body: {} }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      status: 429,
      code: 'RATE_LIMITED',
      retryAfter: 90,
      requestId: 'req-1',
    });
    await expect(publicGet('/forms/none')).rejects.toMatchObject({
      status: 404,
      code: 'FORM_NOT_FOUND',
    });
  });

  it('tarmoq xatosi — NETWORK; bekor qilingan so‘rov — TIMEOUT/NETWORK emas', async () => {
    server.use(http.get(`${PUBLIC_API}/forms/down`, () => HttpResponse.error()));
    await expect(publicGet('/forms/down')).rejects.toMatchObject({ status: 0, code: 'NETWORK' });

    server.use(http.get(`${PUBLIC_API}/forms/slow`, () => HttpResponse.json({})));
    const ctrl = new AbortController();
    ctrl.abort();
    await expect(publicGet('/forms/slow', { signal: ctrl.signal })).rejects.not.toBeInstanceOf(
      ApiError,
    );
  });

  it('javob osilib qolsa — TIMEOUT (VITE_REQUEST_TIMEOUT_MS)', async () => {
    vi.stubEnv('VITE_REQUEST_TIMEOUT_MS', '50');
    try {
      server.use(
        http.get(`${PUBLIC_API}/forms/hang`, async () => {
          await new Promise((r) => setTimeout(r, 400));
          return HttpResponse.json({});
        }),
      );
      await expect(publicGet('/forms/hang')).rejects.toMatchObject({
        status: 0,
        code: 'TIMEOUT',
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
