import { describe, expect, it } from 'vitest';
import { prisma } from '../../lib/prisma.js';
import { api, bearer, createAndLogin, createUser } from '../../../test/helpers.js';
import { diffFields, purgeAudit, SECRET_MASK } from './audit.service.js';

describe('Audit jurnali (0.8)', () => {
  it('GET /audit: filtrlar va kursorli sahifalash; operator 403', async () => {
    const admin = await createAndLogin('ADMIN');
    const h = bearer(admin.accessToken);
    for (let i = 0; i < 3; i++) {
      await api()
        .post('/api/v1/users')
        .set(h)
        .send({ login: `aud${i}`, password: 'password-123', name: `A${i}`, role: 'OPERATOR' });
    }
    const all = await api().get('/api/v1/audit?action=user.create').set(h);
    expect(all.status).toBe(200);
    expect(all.body.items).toHaveLength(3);
    // Yangidan eskiga.
    expect(all.body.items[0].after.login).toBe('aud2');

    const p1 = await api().get('/api/v1/audit?action=user.create&limit=2').set(h);
    expect(p1.body.items).toHaveLength(2);
    const p2 = await api()
      .get(`/api/v1/audit?action=user.create&limit=2&cursor=${p1.body.nextCursor}`)
      .set(h);
    expect(p2.body.items).toHaveLength(1);
    expect(p2.body.nextCursor).toBeNull();

    const byActor = await api().get(`/api/v1/audit?actorId=${admin.userId}&entityType=User`).set(h);
    expect(byActor.body.items.length).toBeGreaterThanOrEqual(4); // 3 create + auth.login
    const future = await api()
      .get(`/api/v1/audit?from=${new Date(Date.now() + 60_000).toISOString()}`)
      .set(h);
    expect(future.body.items).toHaveLength(0);

    const bad = await api().get('/api/v1/audit?from=yesterday').set(h);
    expect(bad.status).toBe(400);

    const op = await createAndLogin('OPERATOR');
    expect((await api().get('/api/v1/audit').set(bearer(op.accessToken))).status).toBe(403);
  });

  it("diffFields: faqat o'zgargan maydonlar, maxfiylar niqoblanadi", () => {
    const d = diffFields(
      { name: 'A', role: 'OPERATOR', passwordHash: 'h1', at: new Date(0) },
      { name: 'B', role: 'OPERATOR', passwordHash: 'h2', at: new Date(0) },
    );
    expect(d.before).toEqual({ name: 'A', passwordHash: SECRET_MASK });
    expect(d.after).toEqual({ name: 'B', passwordHash: SECRET_MASK });
    expect(d.fields.sort()).toEqual(['name', 'passwordHash']);
  });

  it("audit asosiy amal bilan bitta tranzaksiyada: amal bekor bo'lsa audit ham yo'q", async () => {
    const admin = await createAndLogin('ADMIN');
    await createUser({ login: 'dupe' });
    const before = await prisma.auditLog.count({ where: { action: 'user.create' } });
    const res = await api()
      .post('/api/v1/users')
      .set(bearer(admin.accessToken))
      .send({ login: 'dupe', password: 'password-123', name: 'D', role: 'OPERATOR' });
    expect(res.status).toBe(409);
    expect(await prisma.auditLog.count({ where: { action: 'user.create' } })).toBe(before);
  });

  it("saqlash muddati o'tgan yozuvlar o'chiriladi", async () => {
    const old = new Date(Date.now() - 400 * 86_400_000);
    await prisma.auditLog.create({ data: { action: 'x', entityType: 'T', createdAt: old } });
    await prisma.auditLog.create({ data: { action: 'y', entityType: 'T' } });
    expect(await purgeAudit(365)).toBe(1);
    expect(await prisma.auditLog.count()).toBe(1);
  });
});
