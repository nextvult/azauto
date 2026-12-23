import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { i18n } from '@/i18n';
import {
  API,
  apiError,
  createMockSocket,
  makeAccessToken,
  makeCompanySettings,
  makeUser,
  server,
  http,
  TestI18n,
} from '@/test';

// MSW'ning o'zini tekshirish uchun to'g'ridan-to'g'ri so'rov (ilova kodi `@/api/client` ishlatadi).
// `fetch` chaqiruv paytida olinadi: MSW `server.listen` da global fetch'ni almashtiradi.
// eslint-disable-next-line no-restricted-globals -- faqat shu infratuzilma testi
const rawFetch = (input: URL, init?: RequestInit) => fetch(input, init);

// Test utilitalarining o'zi (F.15.0.3): boshqa agentlar shularga tayanadi.
describe('test infratuzilmasi', () => {
  it('MSW standart handlerlari javob beradi va sxemadan o’tadi', async () => {
    const url = new URL(`${API}/auth/me`, window.location.origin);
    const unauth = await rawFetch(url);
    expect(unauth.status).toBe(401);
    const ok = await rawFetch(url, {
      headers: { Authorization: `Bearer ${makeAccessToken()}` },
    });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toHaveProperty('permissions');
  });

  it('apiError A.5.3 shaklida, X-Request-Id bilan', async () => {
    server.use(http.get(`${API}/x`, () => apiError(409, 'CONFLICT', { a: 1 })));
    const res = await rawFetch(new URL(`${API}/x`, window.location.origin));
    expect(res.status).toBe(409);
    expect(res.headers.get('X-Request-Id')).toMatch(/^req-/);
    expect(await res.json()).toMatchObject({ error: { code: 'CONFLICT', details: { a: 1 } } });
  });

  it('makeAccessToken: payload.exp o’qiladi', () => {
    const t = makeAccessToken({ expInSec: 30 });
    const payload = JSON.parse(atob(t.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as {
      exp: number;
    };
    expect(payload.exp - Math.floor(Date.now() / 1000)).toBeLessThanOrEqual(30);
  });

  it('makeUser: ruxsatlar va rol', () => {
    expect(makeUser({ permissions: ['clients.export'] }).permissions).toEqual(['clients.export']);
    expect(makeUser({ role: 'ADMIN' }).permissions).toContain('segment.switch');
    expect(makeCompanySettings()['company.name']).toBe('Test kompaniya');
  });

  it('mockSocket: serverEmit, emitted, connect_error', () => {
    const s = createMockSocket();
    const got: unknown[] = [];
    s.on('settings.updated', (p) => got.push(p));
    s.on('connect_error', (e) => got.push((e as Error).message));
    s.connect();
    s.serverEmit('settings.updated', { keys: ['company.name'] });
    s.emit('segment.set', { segment: 'WHOLESALE' });
    s.simulateConnectError('AUTH_TOKEN_EXPIRED');
    expect(got).toEqual([{ keys: ['company.name'] }, 'AUTH_TOKEN_EXPIRED']);
    expect(s.emitted).toEqual([['segment.set', { segment: 'WHOLESALE' }]]);
  });

  it('i18n: uz sinxron, namespace kalitlari', () => {
    render(<TestI18n>{i18n.t('common:save')}</TestI18n>);
    expect(screen.getByText('Saqlash')).toBeInTheDocument();
    expect(i18n.t('errors:NETWORK')).toMatch(/aloqa/);
  });
});
