import { afterEach, describe, expect, it, vi } from 'vitest';
import { prisma, queryStats } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import {
  api,
  bearer,
  createAndLogin,
  createUser,
  DEFAULT_PASSWORD,
  login,
  refreshCookieOf,
} from '../../../test/helpers.js';

const MIN = 60_000;
const DAY = 86_400_000;

afterEach(() => {
  vi.useRealTimers();
});

const failKeys = () => redis.keys('auth:fail:*');

/** Faqat `Date`ni soxtalashtiramiz: setTimeout va tarmoq odatdagidek ishlaydi. */
function freezeTime(at = new Date()) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(at);
  return at.getTime();
}

describe('POST /auth/login — kirish (0.6.3)', () => {
  it('" Ali  Valiyev " bilan yaratilgan xodim "ali valiyev" bilan kira oladi', async () => {
    const admin = await createAndLogin('ADMIN');
    const created = await api()
      .post('/api/v1/users')
      .set(bearer(admin.accessToken))
      .send({ login: ' Ali  Valiyev ', password: DEFAULT_PASSWORD, name: 'Ali', role: 'OPERATOR' });
    expect(created.status).toBe(201);
    expect(created.body.login).toBe('ali valiyev');

    const res = await api()
      .post('/api/v1/auth/login')
      .send({ login: 'ali valiyev', password: DEFAULT_PASSWORD, deviceType: 'WEB' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      expiresIn: 900,
      user: { name: 'Ali', role: 'OPERATOR', segment: 'RETAIL', locale: 'uz' },
    });
    expect(res.body.user.permissions).toContain('users.readBasic');
    expect(typeof res.body.accessToken).toBe('string');

    // Refresh cookie atributlari (0.6.1).
    const cookie = (res.headers['set-cookie'] as unknown as string[]).find((c) =>
      c.startsWith('rt='),
    )!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth/);

    // Kirishda ham normallashtiriladi.
    const again = await api()
      .post('/api/v1/auth/login')
      .send({ login: '  ALI   valiyev', password: DEFAULT_PASSWORD, deviceType: 'MOBILE' });
    expect(again.status).toBe(200);
  });

  it("noto'g'ri parol, yo'q login, faol emas, o'chirilgan, MASTER va COURIER — bir xil 401", async () => {
    const ok = await createUser({ login: 'okuser' });
    await createUser({ login: 'inactive', isActive: false });
    await createUser({ login: 'deleted', deletedAt: new Date() });
    await createUser({ login: 'master', role: 'MASTER' });
    await createUser({ login: 'courier', role: 'COURIER' });

    const attempts = [
      { login: ok.login, password: 'wrong-password' },
      { login: 'nobody', password: DEFAULT_PASSWORD },
      { login: 'inactive', password: DEFAULT_PASSWORD },
      { login: 'deleted', password: DEFAULT_PASSWORD },
      { login: 'master', password: DEFAULT_PASSWORD },
      { login: 'courier', password: DEFAULT_PASSWORD },
    ];
    const bodies = [];
    for (const a of attempts) {
      const res = await api()
        .post('/api/v1/auth/login')
        .send({ ...a, deviceType: 'WEB' });
      expect(res.status).toBe(401);
      bodies.push(res.body);
    }
    for (const b of bodies) expect(b).toEqual(bodies[0]);
    expect(bodies[0].error.code).toBe('AUTH_INVALID_CREDENTIALS');

    // auth.login_failed auditga faqat login matni bilan yoziladi.
    const failed = await prisma.auditLog.findMany({ where: { action: 'auth.login_failed' } });
    expect(failed).toHaveLength(6);
    expect(JSON.stringify(failed)).not.toContain(DEFAULT_PASSWORD);
    expect(JSON.stringify(failed)).not.toContain('wrong-password');
  });

  it("8 xato urinishdan keyin 9-urinish (to'g'ri parol bilan ham) 429 qaytaradi", async () => {
    const u = await createUser();
    for (let i = 1; i <= 8; i++) {
      const res = await api()
        .post('/api/v1/auth/login')
        .send({ login: u.login, password: 'wrong', deviceType: 'WEB' });
      expect(res.status).toBe(401);
    }
    const ninth = await api()
      .post('/api/v1/auth/login')
      .send({ login: u.login, password: DEFAULT_PASSWORD, deviceType: 'WEB' });
    expect(ninth.status).toBe(429);
    expect(ninth.body.error.code).toBe('AUTH_TOO_MANY_ATTEMPTS');
    const retryAfter = Number(ninth.headers['retry-after']);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(15 * 60);
  });

  it('muvaffaqiyatli kirish urinishlar hisobini tozalaydi', async () => {
    const u = await createUser();
    const fail = () =>
      api()
        .post('/api/v1/auth/login')
        .send({ login: u.login, password: 'wrong', deviceType: 'WEB' });
    for (let i = 0; i < 7; i++) expect((await fail()).status).toBe(401);
    await login(u.login);
    expect(await failKeys()).toHaveLength(0);
    for (let i = 0; i < 7; i++) expect((await fail()).status).toBe(401);
    // Hisob tozalangani uchun hali bloklanmagan.
    expect(
      (
        await api()
          .post('/api/v1/auth/login')
          .send({ login: u.login, password: DEFAULT_PASSWORD, deviceType: 'WEB' })
      ).status,
    ).toBe(200);
  });

  it('limit raqamlari security.loginRateLimit sozlamasidan olinadi', async () => {
    await prisma.setting.create({
      data: {
        key: 'security.loginRateLimit',
        value: { maxAttempts: 2, windowMinutes: 1 },
        version: 1,
      },
    });
    const u = await createUser();
    const send = (password: string) =>
      api().post('/api/v1/auth/login').send({ login: u.login, password, deviceType: 'WEB' });
    expect((await send('x')).status).toBe(401);
    expect((await send('x')).status).toBe(401);
    const blocked = await send(DEFAULT_PASSWORD);
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBeLessThanOrEqual(60);
  });

  it("operator WEB'dan ikkinchi marta kirsa, birinchisi AUTH_SESSION_REPLACED oladi; MOBILE tirik", async () => {
    const u = await createUser({ role: 'OPERATOR' });
    const web1 = await login(u.login, DEFAULT_PASSWORD, 'WEB');
    const mobile = await login(u.login, DEFAULT_PASSWORD, 'MOBILE');
    expect((await api().get('/api/v1/auth/me').set(bearer(web1.accessToken))).status).toBe(200);

    const web2 = await login(u.login, DEFAULT_PASSWORD, 'WEB');

    const old = await api().get('/api/v1/auth/me').set(bearer(web1.accessToken));
    expect(old.status).toBe(401);
    expect(old.body.error.code).toBe('AUTH_SESSION_REPLACED');
    // Eski refresh cookie ham ishlamaydi.
    const oldRefresh = await api().post('/api/v1/auth/refresh').set('Cookie', web1.cookie);
    expect(oldRefresh.status).toBe(401);

    expect((await api().get('/api/v1/auth/me').set(bearer(web2.accessToken))).status).toBe(200);
    expect((await api().get('/api/v1/auth/me').set(bearer(mobile.accessToken))).status).toBe(200);

    const s = await prisma.session.findMany({
      where: { userId: u.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(s.map((x) => x.revokeReason)).toEqual(['REPLACED', null, null]);
  });

  it("admin 3 ta WEB'dan kirsa, hammasi ishlaydi", async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const sessions = [await login(admin.login), await login(admin.login), await login(admin.login)];
    for (const s of sessions) {
      expect((await api().get('/api/v1/auth/me').set(bearer(s.accessToken))).status).toBe(200);
    }
  });

  it("noto'g'ri tana → 400 VALIDATION_ERROR (details.fields bilan)", async () => {
    const res = await api()
      .post('/api/v1/auth/login')
      .send({ login: 'x', password: 'y', deviceType: 'TV' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.fields).toHaveProperty('deviceType');
  });
});

describe('Tokenlar (0.6.1, 0.6.6, 0.6.8)', () => {
  it("token yo'q yoki buzilgan → 401 AUTH_TOKEN_INVALID", async () => {
    const none = await api().get('/api/v1/auth/me');
    expect(none.status).toBe(401);
    expect(none.body.error.code).toBe('AUTH_TOKEN_INVALID');
    const bad = await api().get('/api/v1/auth/me').set(bearer('abc.def.ghi'));
    expect(bad.body.error.code).toBe('AUTH_TOKEN_INVALID');
  });

  it('access token 15 daqiqadan keyin AUTH_TOKEN_EXPIRED; refresh yangisini beradi', async () => {
    const t0 = freezeTime();
    const s = await createAndLogin('OPERATOR');
    vi.setSystemTime(t0 + 14 * MIN);
    expect((await api().get('/api/v1/auth/me').set(bearer(s.accessToken))).status).toBe(200);

    vi.setSystemTime(t0 + 15 * MIN + 1000);
    const expired = await api().get('/api/v1/auth/me').set(bearer(s.accessToken));
    expect(expired.status).toBe(401);
    expect(expired.body.error.code).toBe('AUTH_TOKEN_EXPIRED');

    const r = await api().post('/api/v1/auth/refresh').set('Cookie', s.cookie);
    expect(r.status).toBe(200);
    expect(r.body.expiresIn).toBe(900);
    expect(refreshCookieOf(r)).toBeDefined();
    expect(refreshCookieOf(r)).not.toBe(s.cookie);
    expect((await api().get('/api/v1/auth/me').set(bearer(r.body.accessToken))).status).toBe(200);
  });

  it('refresh rotatsiyasi: eski token 10 soniya ichida ishlaydi, keyin sessiya yopiladi', async () => {
    const t0 = freezeTime();
    const s = await createAndLogin('OPERATOR');

    const first = await api().post('/api/v1/auth/refresh').set('Cookie', s.cookie);
    expect(first.status).toBe(200);
    const newCookie = refreshCookieOf(first)!;

    // Bir vaqtda ketgan ikkinchi so'rov (eski token, < 10 s): access beriladi, rotatsiya yo'q.
    vi.setSystemTime(t0 + 5000);
    const parallel = await api().post('/api/v1/auth/refresh').set('Cookie', s.cookie);
    expect(parallel.status).toBe(200);
    expect(parallel.body.accessToken).toBeTypeOf('string');
    expect(refreshCookieOf(parallel)).toBeUndefined();
    // Yangi token hali ham amalda.
    vi.setSystemTime(t0 + 6000);
    const rotated = await api().post('/api/v1/auth/refresh').set('Cookie', newCookie);
    expect(rotated.status).toBe(200);
    const newest = refreshCookieOf(rotated)!;

    // Ikkinchi rotatsiyadan 10 soniyadan ko'p o'tgach oldingi token keldi → o'g'irlik.
    vi.setSystemTime(t0 + 6000 + 10_001);
    const reuse = await api().post('/api/v1/auth/refresh').set('Cookie', newCookie);
    expect(reuse.status).toBe(401);
    expect(reuse.body.error.code).toBe('AUTH_SESSION_REVOKED');

    // Sessiya yopildi: eng yangi token ham, access token ham ishlamaydi.
    expect((await api().post('/api/v1/auth/refresh').set('Cookie', newest)).status).toBe(401);
    expect((await api().get('/api/v1/auth/me').set(bearer(rotated.body.accessToken))).status).toBe(
      401,
    );
    const session = await prisma.session.findFirstOrThrow({ where: { userId: s.userId } });
    expect(session.revokeReason).toBe('REUSE_DETECTED');
  });

  it('sessiya 14 kundan keyin yangilanmaydi (muddat uzaymaydi)', async () => {
    const t0 = freezeTime();
    const s = await createAndLogin('OPERATOR');
    // 13-kunda yangilash ishlaydi, lekin expiresAt o'zgarmaydi.
    vi.setSystemTime(t0 + 13 * DAY);
    const r = await api().post('/api/v1/auth/refresh').set('Cookie', s.cookie);
    expect(r.status).toBe(200);
    const session = await prisma.session.findFirstOrThrow({ where: { userId: s.userId } });
    expect(session.expiresAt.getTime()).toBe(t0 + 14 * DAY);

    vi.setSystemTime(t0 + 14 * DAY + 1000);
    const late = await api().post('/api/v1/auth/refresh').set('Cookie', refreshCookieOf(r)!);
    expect(late.status).toBe(401);
    expect(late.body.error.code).toBe('AUTH_SESSION_REVOKED');
    // Cookie o'chiriladi.
    const cleared = (late.headers['set-cookie'] as unknown as string[]).find((c) =>
      c.startsWith('rt='),
    );
    expect(cleared).toMatch(/^rt=;/);
  });

  it("logout'dan keyin o'sha refresh token ishlamaydi; logout har doim 204", async () => {
    const s = await createAndLogin('OPERATOR');
    const out = await api()
      .post('/api/v1/auth/logout')
      .set(bearer(s.accessToken))
      .set('Cookie', s.cookie);
    expect(out.status).toBe(204);
    expect((await api().post('/api/v1/auth/refresh').set('Cookie', s.cookie)).status).toBe(401);
    expect((await api().get('/api/v1/auth/me').set(bearer(s.accessToken))).status).toBe(401);
    // Takroriy logout va hech narsasiz logout ham 204.
    expect((await api().post('/api/v1/auth/logout').set(bearer(s.accessToken))).status).toBe(204);
    expect((await api().post('/api/v1/auth/logout')).status).toBe(204);
    expect(await prisma.auditLog.count({ where: { action: 'auth.logout' } })).toBe(1);
  });

  it('logout faqat cookie bilan ham sessiyani yopadi, boshqa qurilmaga tegmaydi', async () => {
    const u = await createUser();
    const web = await login(u.login, DEFAULT_PASSWORD, 'WEB');
    const mobile = await login(u.login, DEFAULT_PASSWORD, 'MOBILE');
    expect((await api().post('/api/v1/auth/logout').set('Cookie', web.cookie)).status).toBe(204);
    expect((await api().get('/api/v1/auth/me').set(bearer(web.accessToken))).status).toBe(401);
    expect((await api().get('/api/v1/auth/me').set(bearer(mobile.accessToken))).status).toBe(200);
  });

  it("cookie'siz refresh → 401", async () => {
    const res = await api().post('/api/v1/auth/refresh');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('AUTH_SESSION_REVOKED');
  });
});

describe('POST /auth/change-password (0.6.10)', () => {
  it('parol almashgach boshqa qurilmalar 401, joriy qurilma ishlashda davom etadi', async () => {
    const u = await createUser({ role: 'ADMIN' });
    const current = await login(u.login, DEFAULT_PASSWORD, 'WEB');
    const otherWeb = await login(u.login, DEFAULT_PASSWORD, 'WEB');
    const otherMobile = await login(u.login, DEFAULT_PASSWORD, 'MOBILE');

    const res = await api()
      .post('/api/v1/auth/change-password')
      .set(bearer(current.accessToken))
      .send({
        currentPassword: DEFAULT_PASSWORD,
        newPassword: 'new-password-1',
        newPasswordConfirm: 'new-password-1',
      });
    expect(res.status).toBe(200);
    expect(res.body.expiresIn).toBe(900);

    for (const other of [otherWeb, otherMobile]) {
      const r = await api().get('/api/v1/auth/me').set(bearer(other.accessToken));
      expect(r.status).toBe(401);
      expect(r.body.error.code).toBe('AUTH_SESSION_REVOKED');
      expect((await api().post('/api/v1/auth/refresh').set('Cookie', other.cookie)).status).toBe(
        401,
      );
    }
    // Joriy qurilma: yangi access token ishlaydi, eskisi (eski tokenVersion) yo'q.
    expect((await api().get('/api/v1/auth/me').set(bearer(res.body.accessToken))).status).toBe(200);
    expect((await api().get('/api/v1/auth/me').set(bearer(current.accessToken))).status).toBe(401);
    // Joriy refresh cookie ham ishlaydi.
    expect((await api().post('/api/v1/auth/refresh').set('Cookie', current.cookie)).status).toBe(
      200,
    );

    await login(u.login, 'new-password-1', 'MOBILE');
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: 'auth.password_changed' },
    });
    expect(JSON.stringify(audit)).not.toContain('argon2');
    expect(audit.after).toEqual({ passwordHash: "[o'zgardi]" });
  });

  it("takror mos kelmasa AUTH_PASSWORDS_MISMATCH, qisqa bo'lsa VALIDATION_ERROR, eski parol xato bo'lsa AUTH_CURRENT_PASSWORD_WRONG", async () => {
    const s = await createAndLogin('OPERATOR');
    const send = (body: object) =>
      api().post('/api/v1/auth/change-password').set(bearer(s.accessToken)).send(body);

    const mismatch = await send({
      currentPassword: DEFAULT_PASSWORD,
      newPassword: 'aaaaaaaa1',
      newPasswordConfirm: 'aaaaaaaa2',
    });
    expect(mismatch.status).toBe(400);
    expect(mismatch.body.error.code).toBe('AUTH_PASSWORDS_MISMATCH');

    const short = await send({
      currentPassword: DEFAULT_PASSWORD,
      newPassword: 'short',
      newPasswordConfirm: 'short',
    });
    expect(short.status).toBe(400);
    expect(short.body.error.code).toBe('VALIDATION_ERROR');
    expect(short.body.error.details.fields).toHaveProperty('newPassword');

    const wrong = await send({
      currentPassword: 'not-my-password',
      newPassword: 'aaaaaaaa1',
      newPasswordConfirm: 'aaaaaaaa1',
    });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe('AUTH_CURRENT_PASSWORD_WRONG');
    const keys = await failKeys();
    expect(keys).toHaveLength(1);
    expect(await redis.get(keys[0]!)).toBe('1');

    const noAuth = await api().post('/api/v1/auth/change-password').send({});
    expect(noAuth.status).toBe(401);
  });
});

describe('GET /auth/me va sessiyalar', () => {
  it("me: kerakli maydonlar, passwordHash yo'q", async () => {
    const s = await createAndLogin('ADMIN');
    const res = await api().get('/api/v1/auth/me').set(bearer(s.accessToken));
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(
      [
        'extension',
        'id',
        'locale',
        'login',
        'name',
        'permissions',
        'phone',
        'role',
        'segment',
      ].sort(),
    );
    expect(res.body.permissions).toContain('users.manage');
  });

  it("GET /auth/sessions — o'z ochiq sessiyalari; DELETE /auth/sessions/:id — faqat o'ziniki", async () => {
    const u = await createUser();
    const web = await login(u.login, DEFAULT_PASSWORD, 'WEB');
    const mobile = await login(u.login, DEFAULT_PASSWORD, 'MOBILE');
    const other = await createAndLogin('OPERATOR');

    const list = await api().get('/api/v1/auth/sessions').set(bearer(web.accessToken));
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(2);
    expect(list.body.items.filter((i: { current: boolean }) => i.current)).toHaveLength(1);
    expect(JSON.stringify(list.body)).not.toMatch(/TokenHash/);

    const mobileId = list.body.items.find(
      (i: { deviceType: string }) => i.deviceType === 'MOBILE',
    ).id;
    const otherSession = await prisma.session.findFirstOrThrow({ where: { userId: other.userId } });

    const foreign = await api()
      .delete(`/api/v1/auth/sessions/${otherSession.id}`)
      .set(bearer(web.accessToken));
    expect(foreign.status).toBe(404);
    const bad = await api().delete('/api/v1/auth/sessions/not-a-uuid').set(bearer(web.accessToken));
    expect(bad.status).toBe(400);

    const del = await api()
      .delete(`/api/v1/auth/sessions/${mobileId}`)
      .set(bearer(web.accessToken));
    expect(del.status).toBe(204);
    expect((await api().get('/api/v1/auth/me').set(bearer(mobile.accessToken))).status).toBe(401);
    expect((await api().get('/api/v1/auth/me').set(bearer(web.accessToken))).status).toBe(200);
    expect((await api().get('/api/v1/auth/me').set(bearer(other.accessToken))).status).toBe(200);
  });
});

describe('Tezlik (0.6.6)', () => {
  it("oddiy autentifikatsiyalangan GET'da sessiya tekshiruvi uchun bazaga murojaat yo'q", async () => {
    const s = await createAndLogin('OPERATOR');
    // Birinchi so'rov keshni to'ldiradi.
    expect((await api().get('/api/v1/settings/public').set(bearer(s.accessToken))).status).toBe(
      200,
    );
    const session = await prisma.session.findFirstOrThrow({ where: { userId: s.userId } });
    expect(await redis.exists(`sess:${session.id}`)).toBe(1);

    queryStats.count = 0;
    const res = await api().get('/api/v1/settings/public').set(bearer(s.accessToken));
    expect(res.status).toBe(200);
    expect(queryStats.count).toBe(0);
  });

  it("kesh TTL'i access token muddati + 1 daqiqa", async () => {
    const s = await createAndLogin('OPERATOR');
    await api().get('/api/v1/auth/me').set(bearer(s.accessToken));
    const session = await prisma.session.findFirstOrThrow({ where: { userId: s.userId } });
    const ttl = await redis.ttl(`sess:${session.id}`);
    expect(ttl).toBeGreaterThan(15 * 60);
    expect(ttl).toBeLessThanOrEqual(16 * 60);
    const cached = JSON.parse((await redis.get(`sess:${session.id}`))!);
    expect(cached).toMatchObject({
      userId: s.userId,
      tokenVersion: 0,
      role: 'OPERATOR',
      isActive: true,
      deviceType: 'WEB',
    });
  });
});
