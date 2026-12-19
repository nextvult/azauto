import express from 'express';
import supertest from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { errorHandler } from '../middleware/errorHandler.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { decrypt, encrypt, randomToken, sha256 } from './crypto.js';
import { csvCell } from './csv.js';
import { AppError } from './errors.js';
import { Prisma } from './prisma.js';
import { ACCESS_TOKEN_TTL_SECONDS, signAccessToken, verifyAccessToken } from './jwt.js';
import {
  addDays,
  isWithinWorkHours,
  localDate,
  localTime,
  startOfLocalDay,
  tzOffsetMinutes,
  zonedParts,
  zonedTimeToUtc,
} from './time.js';
import { compareVersions } from './version.js';

const TZ = 'Asia/Tashkent';

describe('crypto (AES-256-GCM)', () => {
  it('shifrlaydi va ochadi; har safar boshqa natija', () => {
    const a = encrypt('bot-token-123');
    const b = encrypt('bot-token-123');
    expect(a).not.toBe(b);
    expect(a.startsWith('v1.')).toBe(true);
    expect(decrypt(a)).toBe('bot-token-123');
    expect(decrypt(encrypt('ўзбек ✓'))).toBe('ўзбек ✓');
  });

  it("o'zgartirilgan shifr yoki noto'g'ri AAD rad etiladi", () => {
    const enc = encrypt('secret', 'channel:1');
    expect(decrypt(enc, 'channel:1')).toBe('secret');
    expect(() => decrypt(enc, 'channel:2')).toThrow();
    const parts = enc.split('.');
    parts[3] = Buffer.from('tampered').toString('base64url');
    expect(() => decrypt(parts.join('.'), 'channel:1')).toThrow();
    expect(() => decrypt('garbage')).toThrow();
  });

  it('randomToken 32 bayt base64url, sha256 hex', () => {
    expect(randomToken()).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('jwt', () => {
  it('imzolaydi va tekshiradi; buzilgan token AUTH_TOKEN_INVALID', async () => {
    const t = await signAccessToken({ sub: 'u1', sid: 's1', role: 'ADMIN', tv: 3 });
    expect(await verifyAccessToken(t)).toEqual({ sub: 'u1', sid: 's1', role: 'ADMIN', tv: 3 });
    expect(ACCESS_TOKEN_TTL_SECONDS).toBe(900);
    const tampered = t.slice(0, -2) + (t.endsWith('A') ? 'BB' : 'AA');
    await expect(verifyAccessToken(tampered)).rejects.toMatchObject({ code: 'AUTH_TOKEN_INVALID' });
  });
});

describe('time (kompaniya vaqt zonasi)', () => {
  const instant = new Date('2026-12-14T20:30:00Z'); // Toshkentda 15-dekabr 01:30

  it('mahalliy sana va vaqt', () => {
    expect(tzOffsetMinutes(instant, TZ)).toBe(300);
    expect(localDate(instant, TZ)).toBe('2026-12-15');
    expect(localTime(instant, TZ)).toBe('01:30');
    expect(zonedParts(instant, TZ)).toMatchObject({
      year: 2026,
      month: 12,
      day: 15,
      hour: 1,
      weekday: 2,
    });
  });

  it('mahalliy vaqt → UTC va kun boshi', () => {
    expect(zonedTimeToUtc('2026-12-15', '19:30', TZ).toISOString()).toBe(
      '2026-12-15T14:30:00.000Z',
    );
    expect(startOfLocalDay(instant, TZ).toISOString()).toBe('2026-12-14T19:00:00.000Z');
    // DST'li zona: Nyu-York yozda -4, qishda -5.
    expect(zonedTimeToUtc('2026-07-01', '12:00', 'America/New_York').toISOString()).toBe(
      '2026-07-01T16:00:00.000Z',
    );
    expect(zonedTimeToUtc('2026-01-01', '12:00', 'America/New_York').toISOString()).toBe(
      '2026-01-01T17:00:00.000Z',
    );
  });

  it("ish vaqti va kun qo'shish", () => {
    const hours = { start: '09:00', end: '20:00' };
    expect(isWithinWorkHours(new Date('2026-12-15T04:00:00Z'), TZ, hours)).toBe(true); // 09:00
    expect(isWithinWorkHours(new Date('2026-12-15T15:00:00Z'), TZ, hours)).toBe(false); // 20:00
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });
});

describe('version', () => {
  it('semver solishtirish', () => {
    expect(compareVersions('1.2.0', '1.10.0')).toBe(-1);
    expect(compareVersions('2.0.0', '1.99.99')).toBe(1);
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
    expect(compareVersions('1.0.0-rc.1', '1.0.0')).toBe(-1);
  });
});

describe('errorHandler (A.5.3)', () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.requestId = 'req-1';
    next();
  });
  app.get('/app', () => {
    throw new AppError('RATE_LIMITED', {
      headers: { 'Retry-After': '5' },
      details: { retryAfter: 5 },
    });
  });
  app.get('/zod', () => {
    z.object({ a: z.string() }).parse({ a: 1 });
  });
  app.get('/boom', () => {
    throw new Error('ichki: parol=hunter2');
  });
  app.post('/json', (_req, res) => {
    res.json({});
  });
  app.get('/p2002', () => {
    throw new Prisma.PrismaClientKnownRequestError('Unique constraint failed on "User_login_key"', {
      code: 'P2002',
      clientVersion: 'test',
      meta: { target: ['login'] },
    });
  });
  app.get('/p2034', () => {
    throw new Prisma.PrismaClientKnownRequestError('write conflict or a deadlock', {
      code: 'P2034',
      clientVersion: 'test',
    });
  });
  app.use(errorHandler);

  it('AppError: kod, xabar, tafsilot va sarlavha', async () => {
    const res = await supertest(app).get('/app');
    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBe('5');
    expect(res.body).toEqual({
      error: { code: 'RATE_LIMITED', message: expect.any(String), details: { retryAfter: 5 } },
    });
  });

  it('ZodError → 400 VALIDATION_ERROR details.fields', async () => {
    const res = await supertest(app).get('/zod');
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields).toHaveProperty('a');
  });

  it("kutilmagan xato → 500, ichki tafsilot yo'q, faqat requestId", async () => {
    const res = await supertest(app).get('/boom');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: { code: 'INTERNAL', message: expect.any(String), details: { requestId: 'req-1' } },
    });
    expect(JSON.stringify(res.body)).not.toContain('hunter2');
  });

  it("tutilmagan P2002 / P2034 → 409 CONFLICT (500 emas), SQL tafsiloti yo'q", async () => {
    for (const path of ['/p2002', '/p2034']) {
      const res = await supertest(app).get(path);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('CONFLICT');
      expect(JSON.stringify(res.body)).not.toMatch(/User_login_key|deadlock/);
    }
  });

  it('buzilgan JSON → 400', async () => {
    const res = await supertest(app)
      .post('/json')
      .set('Content-Type', 'application/json')
      .send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe("csvCell — formula in'ektsiyasi (7.9.2)", () => {
  it("ishora + raqamdan keyin formula bo'lsa ham `'` qo'yiladi; son va telefon buzilmaydi", () => {
    expect(csvCell("-1+cmd|' /C calc'!A0")).toMatch(/^"?'/);
    expect(csvCell('+1+HYPERLINK("http://evil","x")')).toMatch(/^"?'/);
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('@x')).toBe("'@x");
    expect(csvCell('-x')).toBe("'-x");
    expect(csvCell('+998901234567')).toBe('+998901234567');
    expect(csvCell('+998 (90) 123-45-67')).toBe('+998 (90) 123-45-67');
    expect(csvCell('-12.50')).toBe('-12.50');
    // Bir nechta telefon `;` bilan (1-modul eksporti).
    expect(csvCell('+998901112233;+998901112244')).toBe('"+998901112233;+998901112244"');
  });
});

describe('rateLimit middleware', () => {
  it('limitdan oshsa 429 RATE_LIMITED + Retry-After', async () => {
    const app = express();
    app.get('/x', rateLimit({ name: 'test', max: 2, windowSeconds: 60 }), (_req, res) => {
      res.json({ ok: true });
    });
    app.use(errorHandler);
    expect((await supertest(app).get('/x')).status).toBe(200);
    expect((await supertest(app).get('/x')).status).toBe(200);
    const third = await supertest(app).get('/x');
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe('RATE_LIMITED');
    expect(Number(third.headers['retry-after'])).toBeGreaterThan(0);
  });
});
