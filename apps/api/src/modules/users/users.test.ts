import { describe, expect, it } from 'vitest';
import { prisma } from '../../lib/prisma.js';
import {
  api,
  bearer,
  containsKeyDeep,
  createAndLogin,
  createUser,
  DEFAULT_PASSWORD,
  login,
} from '../../../test/helpers.js';

const ZERO_UUID = '00000000-0000-7000-8000-000000000000';

async function patchUser(token: string, id: string, body: Record<string, unknown>) {
  const current = await prisma.user.findUniqueOrThrow({ where: { id } });
  return api()
    .patch(`/api/v1/users/${id}`)
    .set(bearer(token))
    .send({ version: current.version, ...body });
}

describe('Xodimlar — himoya qoidalari (0.5.5)', () => {
  it("admin xodim rolini o'zgartirsa, xodimning keyingi so'rovi (token amalda bo'lsa ham) 401", async () => {
    const admin = await createAndLogin('ADMIN');
    const op = await createAndLogin('OPERATOR');
    expect((await api().get('/api/v1/auth/me').set(bearer(op.accessToken))).status).toBe(200);

    const res = await patchUser(admin.accessToken, op.userId, { role: 'WHOLESALE_MANAGER' });
    expect(res.status).toBe(200);
    expect(res.body.role).toBe('WHOLESALE_MANAGER');

    const next = await api().get('/api/v1/auth/me').set(bearer(op.accessToken));
    expect(next.status).toBe(401);
    expect(next.body.error.code).toBe('AUTH_SESSION_REVOKED');
    expect((await api().post('/api/v1/auth/refresh').set('Cookie', op.cookie)).status).toBe(401);
    // Yangi kirish yangi rol bilan ishlaydi.
    const again = await login(op.user.login);
    expect(again.res.body.user.segment).toBe('WHOLESALE');
  });

  it("faolsizlantirish, login o'zgarishi va o'chirish ham sessiyalarni yopadi; qayta yoqilsa eski sessiya tiklanmaydi", async () => {
    const admin = await createAndLogin('ADMIN');
    const a = await createAndLogin('OPERATOR');
    const b = await createAndLogin('OPERATOR');
    const c = await createAndLogin('OPERATOR');

    expect((await patchUser(admin.accessToken, a.userId, { isActive: false })).status).toBe(200);
    expect((await api().get('/api/v1/auth/me').set(bearer(a.accessToken))).status).toBe(401);
    expect((await patchUser(admin.accessToken, a.userId, { isActive: true })).status).toBe(200);
    expect((await api().get('/api/v1/auth/me').set(bearer(a.accessToken))).status).toBe(401);
    expect((await api().post('/api/v1/auth/refresh').set('Cookie', a.cookie)).status).toBe(401);

    expect((await patchUser(admin.accessToken, b.userId, { login: 'renamed' })).status).toBe(200);
    expect((await api().get('/api/v1/auth/me').set(bearer(b.accessToken))).status).toBe(401);
    await login('renamed');

    expect(
      (await api().delete(`/api/v1/users/${c.userId}`).set(bearer(admin.accessToken))).status,
    ).toBe(204);
    expect((await api().get('/api/v1/auth/me').set(bearer(c.accessToken))).status).toBe(401);

    // Ism o'zgarishi sessiyani yopmaydi.
    const d = await createAndLogin('OPERATOR');
    expect((await patchUser(admin.accessToken, d.userId, { name: 'Yangi ism' })).status).toBe(200);
    expect((await api().get('/api/v1/auth/me').set(bearer(d.accessToken))).status).toBe(200);
  });

  it("o'zini o'chirish yoki rolini tushirish → 409 USER_SELF_PROTECTION", async () => {
    const admin = await createAndLogin('ADMIN');
    await createUser({ role: 'ADMIN' }); // oxirgi admin emas
    const del = await api().delete(`/api/v1/users/${admin.userId}`).set(bearer(admin.accessToken));
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe('USER_SELF_PROTECTION');

    const demote = await patchUser(admin.accessToken, admin.userId, { role: 'OPERATOR' });
    expect(demote.status).toBe(409);
    expect(demote.body.error.code).toBe('USER_SELF_PROTECTION');

    const deactivate = await patchUser(admin.accessToken, admin.userId, { isActive: false });
    expect(deactivate.body.error.code).toBe('USER_SELF_PROTECTION');

    // O'z ismini o'zgartirish mumkin.
    expect((await patchUser(admin.accessToken, admin.userId, { name: 'Bosh admin' })).status).toBe(
      200,
    );
  });

  it('oxirgi faol adminni faolsizlantirish → 409 USER_LAST_ADMIN', async () => {
    const admin = await createAndLogin('ADMIN');
    await createUser({ role: 'ADMIN', isActive: false }); // faol emas — hisobga kirmaydi
    const res = await patchUser(admin.accessToken, admin.userId, { isActive: false });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('USER_LAST_ADMIN');

    const demote = await patchUser(admin.accessToken, admin.userId, { role: 'OPERATOR' });
    expect(demote.body.error.code).toBe('USER_LAST_ADMIN');
    const del = await api().delete(`/api/v1/users/${admin.userId}`).set(bearer(admin.accessToken));
    expect(del.body.error.code).toBe('USER_LAST_ADMIN');

    const still = await prisma.user.findUniqueOrThrow({ where: { id: admin.userId } });
    expect(still).toMatchObject({ isActive: true, role: 'ADMIN', deletedAt: null });
  });

  it("o'chirilgan xodimning logini bilan yangi xodim yaratish mumkin; faol xodim logini band", async () => {
    const admin = await createAndLogin('ADMIN');
    const old = await createUser({ login: 'takenlogin', extension: '101' });
    const body = {
      login: 'TakenLogin',
      password: DEFAULT_PASSWORD,
      name: 'Yangi',
      role: 'OPERATOR',
      extension: '101',
    };

    const dup = await api().post('/api/v1/users').set(bearer(admin.accessToken)).send(body);
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('USER_LOGIN_TAKEN');

    const dupExt = await api()
      .post('/api/v1/users')
      .set(bearer(admin.accessToken))
      .send({ ...body, login: 'other' });
    expect(dupExt.status).toBe(409);
    expect(dupExt.body.error.code).toBe('USER_EXTENSION_TAKEN');

    expect(
      (await api().delete(`/api/v1/users/${old.id}`).set(bearer(admin.accessToken))).status,
    ).toBe(204);
    const created = await api().post('/api/v1/users').set(bearer(admin.accessToken)).send(body);
    expect(created.status).toBe(201);
    expect(created.body.login).toBe('takenlogin');
    expect(await prisma.user.count({ where: { login: 'takenlogin' } })).toBe(2);
  });

  it('eskirgan version bilan PATCH → 409 CONFLICT (A.5.4)', async () => {
    const admin = await createAndLogin('ADMIN');
    const u = await createUser();
    const first = await api()
      .patch(`/api/v1/users/${u.id}`)
      .set(bearer(admin.accessToken))
      .send({ version: 0, name: 'A' });
    expect(first.status).toBe(200);
    expect(first.body.version).toBe(1);
    const stale = await api()
      .patch(`/api/v1/users/${u.id}`)
      .set(bearer(admin.accessToken))
      .send({ version: 0, name: 'B' });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('CONFLICT');
  });

  it("WHOLESALE o'chiq bo'lsa WHOLESALE_MANAGER rolini berib bo'lmaydi (0.2.2)", async () => {
    await prisma.setting.create({
      data: { key: 'company.segments', value: ['RETAIL'], version: 1 },
    });
    const admin = await createAndLogin('ADMIN');
    const res = await api()
      .post('/api/v1/users')
      .set(bearer(admin.accessToken))
      .send({ login: 'whm', password: DEFAULT_PASSWORD, name: 'Optom', role: 'WHOLESALE_MANAGER' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('USER_ROLE_NOT_ALLOWED');
    const u = await createUser();
    const patch = await patchUser(admin.accessToken, u.id, { role: 'WHOLESALE_MANAGER' });
    expect(patch.body.error.code).toBe('USER_ROLE_NOT_ALLOWED');
  });
});

describe('Xodimlar — passwordHash va ruxsatlar', () => {
  it("passwordHash hech bir javobda yo'q", async () => {
    const admin = await createAndLogin('ADMIN');
    const created = await api().post('/api/v1/users').set(bearer(admin.accessToken)).send({
      login: 'newbie',
      password: DEFAULT_PASSWORD,
      name: 'Newbie',
      role: 'OPERATOR',
      phone: '+998901234567',
    });
    const id = created.body.id as string;
    const responses = [
      admin.res.body,
      created.body,
      (await api().get('/api/v1/users').set(bearer(admin.accessToken))).body,
      (await api().get(`/api/v1/users/${id}`).set(bearer(admin.accessToken))).body,
      (await patchUser(admin.accessToken, id, { name: 'X' })).body,
      (await api().get('/api/v1/auth/me').set(bearer(admin.accessToken))).body,
      (await api().get('/api/v1/audit').set(bearer(admin.accessToken))).body,
      (await api().get(`/api/v1/users/${id}/sessions`).set(bearer(admin.accessToken))).body,
    ];
    for (const body of responses) {
      expect(
        containsKeyDeep(body, 'passwordHash') && JSON.stringify(body).includes('$argon2'),
      ).toBe(false);
      expect(JSON.stringify(body)).not.toContain('$argon2');
    }
    for (const body of responses.slice(0, 6))
      expect(containsKeyDeep(body, 'passwordHash')).toBe(false);
  });

  it('operator GET /users qilsa, faqat id, name, role, isActive oladi', async () => {
    const op = await createAndLogin('OPERATOR');
    await createUser({ role: 'ADMIN' });
    const res = await api().get('/api/v1/users').set(bearer(op.accessToken));
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBe(2);
    for (const item of res.body.items) {
      expect(Object.keys(item).sort()).toEqual(['id', 'isActive', 'name', 'role']);
    }
    expect(res.body.nextCursor).toBeNull();
  });

  it("GET /users: filtr, qidiruv va kursorli sahifalash; o'chirilganlar ko'rinmaydi", async () => {
    const admin = await createAndLogin('ADMIN');
    for (let i = 0; i < 5; i++) await createUser({ name: `Sotuvchi ${i}` });
    await createUser({ name: 'Faolmas', isActive: false });
    await createUser({ name: "O'chgan", deletedAt: new Date() });

    const page1 = await api().get('/api/v1/users?limit=3').set(bearer(admin.accessToken));
    expect(page1.body.items).toHaveLength(3);
    expect(page1.body.nextCursor).toBeTruthy();
    // admin + 5 + faol emas = 7 (o'chirilgan kirmaydi).
    const page2 = await api()
      .get(`/api/v1/users?limit=4&cursor=${page1.body.nextCursor}`)
      .set(bearer(admin.accessToken));
    expect(page2.body.items).toHaveLength(4);
    expect(page2.body.nextCursor).toBeNull();
    const ids = [...page1.body.items, ...page2.body.items].map((u: { id: string }) => u.id);
    expect(new Set(ids).size).toBe(7);

    const q = await api().get('/api/v1/users?q=sotuv').set(bearer(admin.accessToken));
    expect(q.body.items).toHaveLength(5);
    const inactive = await api().get('/api/v1/users?isActive=false').set(bearer(admin.accessToken));
    expect(inactive.body.items.map((u: { name: string }) => u.name)).toEqual(['Faolmas']);
    const admins = await api().get('/api/v1/users?role=ADMIN').set(bearer(admin.accessToken));
    expect(admins.body.items).toHaveLength(1);

    const bad = await api().get('/api/v1/users?limit=500').set(bearer(admin.accessToken));
    expect(bad.status).toBe(400);
    expect(bad.body.error.details.fields).toHaveProperty(['query.limit']);
  });

  it('admin parol bersa xodim sessiyalari yopiladi va yangi parol ishlaydi', async () => {
    const admin = await createAndLogin('ADMIN');
    const op = await createAndLogin('OPERATOR');
    const res = await api()
      .post(`/api/v1/users/${op.userId}/password`)
      .set(bearer(admin.accessToken))
      .send({ password: 'reset-password-1' });
    expect(res.status).toBe(204);
    expect((await api().get('/api/v1/auth/me').set(bearer(op.accessToken))).status).toBe(401);
    await login(op.user.login, 'reset-password-1');
    const short = await api()
      .post(`/api/v1/users/${op.userId}/password`)
      .set(bearer(admin.accessToken))
      .send({ password: 'short' });
    expect(short.status).toBe(400);
  });

  it('GET/DELETE /users/:id/sessions (sessions.manage)', async () => {
    const admin = await createAndLogin('ADMIN');
    const u = await createUser();
    const web = await login(u.login, DEFAULT_PASSWORD, 'WEB');
    await login(u.login, DEFAULT_PASSWORD, 'MOBILE');

    const list = await api().get(`/api/v1/users/${u.id}/sessions`).set(bearer(admin.accessToken));
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(2);

    const del = await api().delete(`/api/v1/users/${u.id}/sessions`).set(bearer(admin.accessToken));
    expect(del.status).toBe(204);
    expect((await api().get('/api/v1/auth/me').set(bearer(web.accessToken))).status).toBe(401);
    const after = await api().get(`/api/v1/users/${u.id}/sessions`).set(bearer(admin.accessToken));
    expect(after.body.items).toHaveLength(0);
    expect(
      (await api().get(`/api/v1/users/${ZERO_UUID}/sessions`).set(bearer(admin.accessToken)))
        .status,
    ).toBe(404);
  });

  it("xodim yaratish, tahrirlash va o'chirish auditga yoziladi, ichida parol yo'q", async () => {
    const admin = await createAndLogin('ADMIN');
    const created = await api()
      .post('/api/v1/users')
      .set(bearer(admin.accessToken))
      .send({ login: 'audited', password: 'secret-password-9', name: 'Audit', role: 'OPERATOR' });
    const id = created.body.id as string;
    await patchUser(admin.accessToken, id, { name: 'Audit 2', phone: '+998901112233' });
    await api()
      .post(`/api/v1/users/${id}/password`)
      .set(bearer(admin.accessToken))
      .send({ password: 'secret-password-8' });
    await api().delete(`/api/v1/users/${id}`).set(bearer(admin.accessToken));

    const logs = await prisma.auditLog.findMany({
      where: { entityType: 'User', entityId: id },
      orderBy: { createdAt: 'asc' },
    });
    const actions = logs.map((l) => l.action);
    expect(actions).toEqual(
      expect.arrayContaining(['user.create', 'user.update', 'user.password_reset', 'user.delete']),
    );
    const update = logs.find((l) => l.action === 'user.update')!;
    // Faqat o'zgargan maydonlar.
    expect(update.before).toEqual({ name: 'Audit', phone: null });
    expect(update.after).toEqual({ name: 'Audit 2', phone: '+998901112233' });
    expect(update.actorId).toBe(admin.userId);
    expect(update.requestId).toBeTruthy();
    const reset = logs.find((l) => l.action === 'user.password_reset')!;
    expect(reset.after).toEqual({ passwordHash: "[o'zgardi]" });
    const all = JSON.stringify(logs);
    expect(all).not.toContain('secret-password');
    expect(all).not.toContain('$argon2');
  });
});

describe('Xodimlar API — ruxsat va validatsiya matritsasi (A.4.11)', () => {
  it("operator uchun boshqaruv yo'llari 403", async () => {
    const op = await createAndLogin('OPERATOR');
    const target = await createUser();
    const h = bearer(op.accessToken);
    const checks = [
      api().get(`/api/v1/users/${target.id}`).set(h),
      api()
        .post('/api/v1/users')
        .set(h)
        .send({ login: 'abc', password: DEFAULT_PASSWORD, name: 'A', role: 'OPERATOR' }),
      api().patch(`/api/v1/users/${target.id}`).set(h).send({ version: 0, name: 'X' }),
      api().post(`/api/v1/users/${target.id}/password`).set(h).send({ password: DEFAULT_PASSWORD }),
      api().delete(`/api/v1/users/${target.id}`).set(h),
      api().get(`/api/v1/users/${target.id}/sessions`).set(h),
      api().delete(`/api/v1/users/${target.id}/sessions`).set(h),
    ];
    for (const res of await Promise.all(checks)) {
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }
    // MASTER/COURIER ruxsatlari bo'sh: ro'yxat ham 403 (ular CRM'ga kira olmaydi, lekin token bo'lsa ham).
  });

  it("noto'g'ri ma'lumot → 400 VALIDATION_ERROR; yo'q xodim → 404", async () => {
    const admin = await createAndLogin('ADMIN');
    const h = bearer(admin.accessToken);
    const cases = [
      api()
        .post('/api/v1/users')
        .set(h)
        .send({ login: 'ab', password: DEFAULT_PASSWORD, name: 'A', role: 'OPERATOR' }),
      api()
        .post('/api/v1/users')
        .set(h)
        .send({ login: 'valid', password: '1234567', name: 'A', role: 'OPERATOR' }),
      api()
        .post('/api/v1/users')
        .set(h)
        .send({ login: 'valid', password: DEFAULT_PASSWORD, name: '   ', role: 'OPERATOR' }),
      api()
        .post('/api/v1/users')
        .set(h)
        .send({ login: 'valid', password: DEFAULT_PASSWORD, name: 'A', role: 'BOSS' }),
      api().post('/api/v1/users').set(h).send({
        login: 'valid',
        password: DEFAULT_PASSWORD,
        name: 'A',
        role: 'OPERATOR',
        phone: '90 123',
      }),
      api()
        .post('/api/v1/users')
        .set(h)
        .send({ login: 'bad*chars', password: DEFAULT_PASSWORD, name: 'A', role: 'OPERATOR' }),
      api().patch(`/api/v1/users/${admin.userId}`).set(h).send({ name: 'no version' }),
      api().patch(`/api/v1/users/${admin.userId}`).set(h).send({ version: 0, passwordHash: 'x' }),
      api().get('/api/v1/users/not-a-uuid').set(h),
    ];
    for (const res of await Promise.all(cases)) {
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details.fields).toBeTypeOf('object');
    }
    expect((await api().get(`/api/v1/users/${ZERO_UUID}`).set(h)).status).toBe(404);
    expect(
      (await api().patch(`/api/v1/users/${ZERO_UUID}`).set(h).send({ version: 0, name: 'x' }))
        .status,
    ).toBe(404);
    expect((await api().delete(`/api/v1/users/${ZERO_UUID}`).set(h)).status).toBe(404);
  });

  it("tokensiz so'rov → 401", async () => {
    expect((await api().get('/api/v1/users')).status).toBe(401);
  });
});
