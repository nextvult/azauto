import { SETTINGS_REGISTRY } from '@azauto/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../../lib/prisma.js';
import { api, bearer, createAndLogin, waitFor } from '../../../test/helpers.js';
import { getSetting, SettingsStore } from './settings.service.js';

afterEach(() => vi.useRealTimers());

describe('Sozlamalar API (0.7.4)', () => {
  it("GET /settings: hamma kalitlar standart qiymat va metama'lumot bilan", async () => {
    const admin = await createAndLogin('ADMIN');
    const res = await api().get('/api/v1/settings').set(bearer(admin.accessToken));
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(Object.keys(SETTINGS_REGISTRY).length);
    const name = res.body.items.find((i: { key: string }) => i.key === 'company.name');
    expect(name).toMatchObject({
      key: 'company.name',
      scope: 'GLOBAL',
      scopeType: 'GLOBAL',
      section: 'company',
      public: true,
      value: 'CRM',
      isDefault: true,
      version: 0,
    });
  });

  it("GET /settings/public: faqat public kalitlar; operator ham o'qiy oladi", async () => {
    const op = await createAndLogin('OPERATOR');
    const res = await api().get('/api/v1/settings/public').set(bearer(op.accessToken));
    expect(res.status).toBe(200);
    expect(res.body['company.name']).toBe('CRM');
    expect(res.body['company.timezone']).toBe('Asia/Tashkent');
    expect(res.body).not.toHaveProperty('security.loginRateLimit');
    expect((await api().get('/api/v1/settings').set(bearer(op.accessToken))).status).toBe(403);
  });

  it('operator PATCH /settings qilsa 403', async () => {
    const op = await createAndLogin('OPERATOR');
    const res = await api()
      .patch('/api/v1/settings')
      .set(bearer(op.accessToken))
      .send({ items: [{ key: 'company.name', value: 'Hack' }] });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    const del = await api().delete('/api/v1/settings/company.name').set(bearer(op.accessToken));
    expect(del.status).toBe(403);
  });

  it('PATCH: saqlaydi, versiyani oshiradi, auditga yozadi; DELETE standartga qaytaradi', async () => {
    const admin = await createAndLogin('ADMIN');
    const h = bearer(admin.accessToken);
    const res = await api()
      .patch('/api/v1/settings')
      .set(h)
      .send({
        items: [
          { key: 'company.name', value: '  AzAuto  ', version: 0 },
          { key: 'company.workHours', scope: 'GLOBAL', value: { start: '08:30', end: '19:00' } },
        ],
      });
    expect(res.status).toBe(200);
    expect(res.body.items[0]).toMatchObject({
      key: 'company.name',
      value: 'AzAuto',
      version: 1,
      isDefault: false,
    });
    expect(await getSetting('company.name')).toBe('AzAuto');
    expect(await getSetting('company.workHours')).toEqual({ start: '08:30', end: '19:00' });

    const stale = await api()
      .patch('/api/v1/settings')
      .set(h)
      .send({ items: [{ key: 'company.name', value: 'X', version: 0 }] });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('CONFLICT');

    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: 'setting.update', entityId: 'company.name|GLOBAL' },
    });
    expect(audit.before).toEqual({ value: 'CRM' });
    expect(audit.after).toEqual({ value: 'AzAuto' });

    const del = await api().delete('/api/v1/settings/company.name').set(h);
    expect(del.status).toBe(204);
    expect(await getSetting('company.name')).toBe('CRM');
    expect(await prisma.auditLog.count({ where: { action: 'setting.reset' } })).toBe(1);
    // Takroriy DELETE ham 204.
    expect((await api().delete('/api/v1/settings/company.name').set(h)).status).toBe(204);
  });

  it("noto'g'ri sxemali sozlama 400; bir paketda bittasi xato bo'lsa hech biri saqlanmaydi", async () => {
    const admin = await createAndLogin('ADMIN');
    const h = bearer(admin.accessToken);
    const bad = await api()
      .patch('/api/v1/settings')
      .set(h)
      .send({
        items: [
          { key: 'company.name', value: 'Yaxshi nom' },
          { key: 'company.workHours', value: { start: '20:00', end: '09:00' } },
        ],
      });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(bad.body.error.details.fields)[0]).toMatch(/^items\.1\.value/);
    expect(await prisma.setting.count()).toBe(0);

    const invalidValues = [
      { key: 'company.timezone', value: 'Mars/Olympus' },
      { key: 'company.segments', value: [] },
      { key: 'company.currency', value: { base: 'UZS', secondary: 'USD', fallbackRate: '-1' } },
      { key: 'security.loginRateLimit', value: { maxAttempts: 0, windowMinutes: 15 } },
      { key: 'security.sessionDays', value: 91 },
      { key: 'company.logoUrl', value: 'not a url' },
      { key: 'company.name', scope: 'RETAIL', value: 'Segmentli' },
    ];
    for (const item of invalidValues) {
      const r = await api()
        .patch('/api/v1/settings')
        .set(h)
        .send({ items: [item] });
      expect(r.status, item.key).toBe(400);
      expect(r.body.error.code).toBe('VALIDATION_ERROR');
    }

    // Tranzaksiya ichidagi xato (versiya ziddiyati) ham hammasini bekor qiladi.
    await api()
      .patch('/api/v1/settings')
      .set(h)
      .send({ items: [{ key: 'security.sessionDays', value: 10 }] });
    const conflict = await api()
      .patch('/api/v1/settings')
      .set(h)
      .send({
        items: [
          { key: 'company.name', value: 'Saqlanmasin' },
          { key: 'security.sessionDays', value: 12, version: 0 },
        ],
      });
    expect(conflict.status).toBe(409);
    expect(await getSetting('company.name')).toBe('CRM');
    expect(await getSetting('security.sessionDays')).toBe(10);
  });

  it("registrda yo'q kalit → 400 SETTING_UNKNOWN; noto'g'ri tana → 400", async () => {
    const admin = await createAndLogin('ADMIN');
    const h = bearer(admin.accessToken);
    const res = await api()
      .patch('/api/v1/settings')
      .set(h)
      .send({ items: [{ key: 'company.unknown', value: 1 }] });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('SETTING_UNKNOWN');
    expect((await api().delete('/api/v1/settings/nope.nope').set(h)).body.error.code).toBe(
      'SETTING_UNKNOWN',
    );
    const empty = await api().patch('/api/v1/settings').set(h).send({ items: [] });
    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('Sozlamalar keshi (0.7.2)', () => {
  it("sozlama o'zgargach, boshqa API nusxasi 30 soniya ichida yangi qiymatni o'qiydi (pub/sub)", async () => {
    const other = new SettingsStore(); // boshqa nusxaning xotira keshi
    await other.subscribe();
    try {
      expect(await other.get('company.name')).toBe('CRM'); // keshga tushdi
      const admin = await createAndLogin('ADMIN');
      await api()
        .patch('/api/v1/settings')
        .set(bearer(admin.accessToken))
        .send({ items: [{ key: 'company.name', value: 'Yangi' }] });
      const start = Date.now();
      await waitFor(async () => (await other.get('company.name')) === 'Yangi', 5000);
      expect(Date.now() - start).toBeLessThan(30_000);
    } finally {
      await other.unsubscribe();
    }
  });

  it('pub/sub xabari kelmasa ham xotira keshi 30 soniyadan keyin yangilanadi', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t0 = Date.now();
    const isolated = new SettingsStore(); // obunasiz
    expect(await isolated.get('company.name')).toBe('CRM');
    const admin = await createAndLogin('ADMIN');
    await api()
      .patch('/api/v1/settings')
      .set(bearer(admin.accessToken))
      .send({ items: [{ key: 'company.name', value: 'Kechikkan' }] });
    expect(await isolated.get('company.name')).toBe('CRM');
    vi.setSystemTime(t0 + 30_001);
    expect(await isolated.get('company.name')).toBe('Kechikkan');
  });

  it('registr sxemasiga mos kelmaydigan eski qiymat → standart qiymat', async () => {
    await prisma.setting.create({
      data: { key: 'security.sessionDays', value: 'abc', version: 1 },
    });
    expect(await getSetting('security.sessionDays')).toBe(14);
  });
});

describe('Segment (0.2.1, 0.4)', () => {
  it('operator X-Segment: WHOLESALE yuborsa ham segmenti RETAIL', async () => {
    const op = await createAndLogin('OPERATOR');
    const res = await api()
      .get('/api/v1/auth/me')
      .set(bearer(op.accessToken))
      .set('X-Segment', 'WHOLESALE');
    expect(res.body.segment).toBe('RETAIL');
    const whm = await createAndLogin('WHOLESALE_MANAGER');
    const r2 = await api()
      .get('/api/v1/auth/me')
      .set(bearer(whm.accessToken))
      .set('X-Segment', 'RETAIL');
    expect(r2.body.segment).toBe('WHOLESALE');
  });

  it("admin X-Segment bilan almashtiradi (standart RETAIL); WHOLESALE o'chiq bo'lsa almashtirgich ishlamaydi", async () => {
    const admin = await createAndLogin('ADMIN');
    const h = bearer(admin.accessToken);
    expect((await api().get('/api/v1/auth/me').set(h)).body.segment).toBe('RETAIL');
    expect(
      (await api().get('/api/v1/auth/me').set(h).set('X-Segment', 'WHOLESALE')).body.segment,
    ).toBe('WHOLESALE');
    expect(
      (await api().get('/api/v1/auth/me').set(h).set('X-Segment', 'garbage')).body.segment,
    ).toBe('RETAIL');

    await api()
      .patch('/api/v1/settings')
      .set(h)
      .send({ items: [{ key: 'company.segments', value: ['RETAIL'] }] });
    expect(
      (await api().get('/api/v1/auth/me').set(h).set('X-Segment', 'WHOLESALE')).body.segment,
    ).toBe('RETAIL');
  });
});
