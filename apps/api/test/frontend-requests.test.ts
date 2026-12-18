import {
  auditResponse,
  customFieldsResponse,
  loginResponse,
  meResponse,
  pipelineStagesResponse,
  publicSettingsResponse,
  sessionsResponse,
  tokenResponse,
  usersResponse,
} from '@azauto/shared';
import supertest from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { lead, seedCrm } from './crm.js';
import { api, bearer, createAndLogin } from './helpers.js';

beforeEach(seedCrm);

describe('Javob sxemalari (frontend №1): backend javobi shared sxemaga mos', () => {
  it('login, me, refresh, sessions, stages, custom-fields, settings/public, users, audit', async () => {
    const a = await createAndLogin('ADMIN');
    const h = bearer(a.accessToken);
    const login = loginResponse.parse(a.res.body);
    const me = meResponse.parse((await api().get('/api/v1/auth/me').set(h)).body);
    expect(login.user).toEqual(me); // №2: bir xil shakl

    const ref = await api().post('/api/v1/auth/refresh').set('Cookie', a.cookie);
    expect(ref.status).toBe(200);
    tokenResponse.parse(ref.body);

    const get = async (url: string): Promise<unknown> => {
      const r = await api().get(url).set(bearer(ref.body.accessToken));
      expect(r.status, url).toBe(200);
      return r.body as unknown;
    };
    sessionsResponse.parse(await get('/api/v1/auth/sessions'));
    pipelineStagesResponse.parse(await get('/api/v1/pipeline/stages'));
    customFieldsResponse.parse(await get('/api/v1/custom-fields'));
    publicSettingsResponse.parse(await get('/api/v1/settings/public'));
    usersResponse.parse(await get('/api/v1/users'));
    auditResponse.parse(await get('/api/v1/audit'));
  });
});

describe("Frontend so'rovlari: versiya, sozlamalar, mijoz", () => {
  it("№3/№5: MIN_CLIENT_VERSION sarlavhasi doim bor; refresh/logout 426 dan ozod; GET o'tadi", async () => {
    const app = createApp({ appVersion: '2.3.0', minClientVersion: '2.1.0' });
    const old = { 'X-Client-Version': '1.0.0' };
    const r = await supertest(app).post('/api/v1/auth/refresh').set(old);
    expect(r.status).toBe(401); // 426 emas
    expect((await supertest(app).post('/api/v1/auth/logout').set(old)).status).toBe(204);
    expect((await supertest(app).get('/api/v1/auth/me').set(old)).status).toBe(401); // GET o'tadi
    expect((await supertest(app).post('/api/v1/auth/login').set(old).send({})).status).toBe(426);
    const def = createApp({ appVersion: '2.3.0' });
    const h = await supertest(def).get('/api/v1/health');
    expect(h.headers['x-min-client-version']).toBe('2.3.0');
  });

  it('№12/№15/№47: audit.retentionDays >= 30, leads.unsortedEnabled public, logoUrl faqat http(s)', async () => {
    const a = await createAndLogin('ADMIN');
    const h = bearer(a.accessToken);
    const pub = await api().get('/api/v1/settings/public').set(h);
    expect(pub.body).toHaveProperty('leads.unsortedEnabled');
    const patch = (key: string, value: unknown) =>
      api()
        .patch('/api/v1/settings')
        .set(h)
        .send({ items: [{ key, value }] });
    expect((await patch('audit.retentionDays', 10)).status).toBe(400);
    expect((await patch('company.logoUrl', 'javascript:alert(1)')).status).toBe(400);
    expect((await patch('company.logoUrl', 'https://example.com/l.png')).status).toBe(200);
  });

  it('GET /clients/:id/vehicles; birlashtirilgan karta 404 details.mergedIntoId', async () => {
    const a = await createAndLogin('ADMIN');
    const h = bearer(a.accessToken);
    const id = (await lead()).client.id;
    const v = await api().post(`/api/v1/clients/${id}/vehicles`).set(h).send({ model: 'Nexia' });
    expect(v.status, JSON.stringify(v.body)).toBe(201);
    const list = await api().get(`/api/v1/clients/${id}/vehicles`).set(h);
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0].model).toBe('Nexia');
    // birlashtirilgan karta
    const other = (await lead()).client.id;
    const { prisma } = await import('../src/lib/prisma.js');
    await prisma.client.update({
      where: { id },
      data: { mergedIntoId: other, deletedAt: new Date() },
    });
    const gone = await api().get(`/api/v1/clients/${id}`).set(h);
    expect(gone.status).toBe(404);
    expect(gone.body.error.details.mergedIntoId).toBe(other);
  });
});
