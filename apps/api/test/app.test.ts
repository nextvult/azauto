import supertest from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { purgeOldSessions } from '../src/modules/auth/session.service.js';
import { api, bearer, createAndLogin, createUser } from './helpers.js';

describe('GET /api/v1/health', () => {
  it('200 { status, db, redis } — tokensiz', async () => {
    const res = await api().get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', db: 'ok', redis: 'ok' });
  });
});

describe('Umumiy HTTP qoidalari', () => {
  it('har javobda X-Request-Id (kelganini qaytaradi) va X-App-Version', async () => {
    const res = await api().get('/api/v1/health').set('X-Request-Id', 'trace-123');
    expect(res.headers['x-request-id']).toBe('trace-123');
    expect(res.headers['x-app-version']).toBe('1.0.0');
    const gen = await api().get('/api/v1/nope');
    expect(gen.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(gen.status).toBe(404);
    expect(gen.body.error.code).toBe('NOT_FOUND');
  });

  it("helmet sarlavhalari, x-powered-by yo'q, CORS faqat WEB_ORIGIN", async () => {
    const res = await api().get('/api/v1/health').set('Origin', 'http://localhost:5173');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    const evil = await api().get('/api/v1/health').set('Origin', 'https://evil.example');
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
  });

  it("so'rov tanasi 1 MB dan oshsa rad etiladi", async () => {
    const res = await api()
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ login: 'a'.repeat(1_100_000), password: 'x', deviceType: 'WEB' }));
    expect(res.status).toBe(413);
  });
});

describe('Frontend versiyasi: X-App-Version / 426 (F.16.7)', () => {
  const app = createApp({ appVersion: '2.3.0', minClientVersion: '2.1.0' });

  it("eski mijoz → 426 CLIENT_OUTDATED; yangi yoki sarlavhasiz → o'tadi", async () => {
    const old = await supertest(app)
      .post('/api/v1/auth/login')
      .set('X-Client-Version', '2.0.9')
      .send({});
    expect(old.status).toBe(426);
    expect(old.body.error.code).toBe('CLIENT_OUTDATED');
    expect(old.headers['x-app-version']).toBe('2.3.0');
    expect(old.headers['x-min-client-version']).toBe('2.1.0');

    const fresh = await supertest(app)
      .post('/api/v1/auth/login')
      .set('X-Client-Version', '2.1.0')
      .send({});
    expect(fresh.status).toBe(400); // versiya o'tdi, keyin validatsiya
    const none = await supertest(app).post('/api/v1/auth/login').send({});
    expect(none.status).toBe(400);
  });

  it('health 426 tekshiruvidan ozod', async () => {
    const res = await supertest(app).get('/api/v1/health').set('X-Client-Version', '0.0.1');
    expect(res.status).toBe(200);
    expect(res.headers['x-app-version']).toBe('2.3.0');
  });
});

describe('Ruxsatsiz rollar', () => {
  it("MASTER tokeni bo'lsa ham (masalan, kelajakdagi bot) CRM yo'llari 403", async () => {
    // MASTER CRM'ga kira olmaydi; tokenni to'g'ridan-to'g'ri sessiya bilan yasaymiz.
    const { signAccessToken } = await import('../src/lib/jwt.js');
    const m = await createUser({ role: 'MASTER' });
    const s = await prisma.session.create({
      data: {
        userId: m.id,
        deviceType: 'MOBILE',
        refreshTokenHash: 'x',
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    const token = await signAccessToken({ sub: m.id, sid: s.id, role: 'MASTER', tv: 0 });
    for (const path of ['/api/v1/users', '/api/v1/settings/public', '/api/v1/audit']) {
      expect((await api().get(path).set(bearer(token))).status).toBe(403);
    }
  });
});

describe('Worker: eski sessiyalarni tozalash (0.6.12)', () => {
  it("muddati yoki yopilganiga 30 kundan oshgan sessiyalar o'chiriladi", async () => {
    const u = await createAndLogin('OPERATOR');
    const old = new Date(Date.now() - 31 * 86_400_000);
    await prisma.session.create({
      data: { userId: u.userId, deviceType: 'MOBILE', refreshTokenHash: 'a', expiresAt: old },
    });
    await prisma.session.create({
      data: {
        userId: u.userId,
        deviceType: 'MOBILE',
        refreshTokenHash: 'b',
        expiresAt: new Date(Date.now() + 86_400_000),
        revokedAt: old,
        revokeReason: 'LOGOUT',
      },
    });
    expect(await purgeOldSessions()).toBe(2);
    expect(await prisma.session.count()).toBe(1);
  });
});
